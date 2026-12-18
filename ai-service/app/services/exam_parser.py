"""
AI Question Paper PDF Analyzer.

Extracts exam metadata, numbered questions, mark allocations, optional model
answers, and NLP-derived rubric concepts from an uploaded question paper PDF
(supporting both selectable-text PDFs via pypdf and scanned image PDFs via
OpenCV + Tesseract OCR).
"""
from __future__ import annotations

import io
import re
from datetime import datetime
from typing import Optional

import pypdf
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfVectorizer

from app.models.schemas import (
    ParsedExamQuestion,
    ParsedExamResponse,
    ParsedRubricConcept,
)
from app.services import ocr as ocr_service
from app.services import preprocessing


class ExamPdfParseError(ValueError):
    """Raised when an uploaded PDF cannot be parsed into exam questions."""


_QUESTION_HEADER_PATTERNS = [
    re.compile(r"^\s*(?:Q(?:uestion)?\.?\s*[-:]?\s*)(\d{1,2})\s*[\.\):\-]\s*(.+)$", re.IGNORECASE),
    re.compile(r"^\s*(\d{1,2})\s*[\.\)]\s+(.+)$"),
]

_ANSWER_MARKER_RE = re.compile(
    r"(?im)^\s*(?:model\s+answer|reference\s+answer|answer\s+key|solution|answer|ans)\s*[:\-]\s*(.*)$"
)

_ANSWER_SECTION_RE = re.compile(
    r"(?im)^\s*(?:answers?|answer\s+key|model\s+answers?|solutions?)\s*[:\-]?\s*$"
)

_MARKS_PATTERNS = [
    re.compile(r"[\[\(]\s*(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?|m)\s*[\]\)]", re.IGNORECASE),
    re.compile(r"[-–—]\s*(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?|m)\b", re.IGNORECASE),
    re.compile(r"\bmarks?\s*[:\-]\s*(\d+(?:\.\d+)?)\b", re.IGNORECASE),
    re.compile(r"\[\s*(\d+(?:\.\d+)?)\s*\]\s*$"),
]

_GENERIC_EXAM_WORDS = frozenset({
    "explain", "describe", "compare", "contrast", "discuss", "define", "list",
    "write", "state", "what", "why", "how", "briefly", "detail", "detailed",
    "short", "note", "notes", "marks", "mark", "question", "questions",
    "answer", "answers", "example", "examples", "role", "roles", "using",
    "used", "use", "uses", "works", "work", "include", "including", "terms",
    "modern", "application", "applications", "system", "systems", "between",
    "following", "like", "make", "makes", "based", "allow", "allows", "well",
    "ideal", "handle", "handles", "depend", "depends", "rely", "relies",
    "provide", "provides", "new", "common", "avoiding", "rather",
})

_STOP_WORDS = ENGLISH_STOP_WORDS | _GENERIC_EXAM_WORDS


def _extract_pdf_text(raw_bytes: bytes) -> tuple[str, str, list[str]]:
    """Return (extracted_text, source_type, warnings) from PDF bytes."""
    if not raw_bytes or raw_bytes.lstrip()[:5] != b"%PDF-":
        raise ExamPdfParseError("Uploaded file is not a valid PDF document.")

    warnings: list[str] = []
    try:
        reader = pypdf.PdfReader(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise ExamPdfParseError(f"Could not read PDF file: {exc}") from exc

    page_texts: list[str] = []
    for page in reader.pages:
        txt = page.extract_text() or ""
        if txt.strip():
            page_texts.append(txt)

    combined = "\n".join(page_texts).strip()
    if len(re.sub(r"\s+", "", combined)) >= 30:
        return combined, "pdf_text", warnings

    # Scanned/image-only PDF fallback via OpenCV + Tesseract OCR
    try:
        img = preprocessing._convert_pdf_bytes_to_image(raw_bytes)
        variants, _ = preprocessing.build_preprocessing_variants(img)
        ocr_res = ocr_service.run_ocr_best_of(variants)
    except Exception as exc:
        raise ExamPdfParseError(f"Unable to extract text or OCR from PDF: {exc}") from exc

    if not ocr_res.text.strip():
        raise ExamPdfParseError("No readable text could be extracted from the uploaded PDF.")

    if ocr_res.needsReview:
        warnings.append(
            f"PDF was processed via OCR (confidence {ocr_res.confidence:.1f}%); please review extracted questions."
        )
    return ocr_res.text.strip(), "pdf_ocr", warnings


def _clean_filename_title(filename: Optional[str]) -> str:
    if not filename:
        return "AI Generated Exam"
    stem = re.sub(r"\.[^.]+$", "", filename)
    stem = re.sub(r"[_-]+", " ", stem).strip()
    return stem.title() if stem else "AI Generated Exam"


def _parse_date_candidate(raw: str) -> Optional[str]:
    raw = raw.strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%B %d, %Y", "%b %d, %Y"):
        try:
            return datetime.strptime(raw, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _extract_metadata(header_lines: list[str], full_text: str, filename: Optional[str]) -> tuple[str, str, Optional[str], Optional[float]]:
    title = ""
    subject = ""
    exam_date: Optional[str] = None
    declared_total_marks: Optional[float] = None

    for line in header_lines:
        clean = line.strip()
        if not clean:
            continue
        if m := re.match(r"^(?:exam\s*)?title\s*[:\-]\s*(.+)$", clean, re.IGNORECASE):
            title = m.group(1).strip()
            continue
        if m := re.match(r"^exam\s*[:\-]\s*(.+)$", clean, re.IGNORECASE):
            title = m.group(1).strip()
            continue
        if m := re.match(r"^(?:subject|course)\s*[:\-]\s*(.+)$", clean, re.IGNORECASE):
            subject = m.group(1).strip()
            continue
        if m := re.match(r"^(?:exam\s*)?date\s*[:\-]\s*(.+)$", clean, re.IGNORECASE):
            parsed = _parse_date_candidate(m.group(1))
            if parsed:
                exam_date = parsed
            continue
        if m := re.match(r"^total\s*marks\s*[:\-]\s*(\d+(?:\.\d+)?)", clean, re.IGNORECASE):
            declared_total_marks = float(m.group(1))
            continue

        # Treat first prominent header line as title if none explicitly labeled
        if not title and not re.match(r"^(?:instructions?|time|duration|note|max(?:imum)?\s*marks)\b", clean, re.IGNORECASE):
            title = clean

    if not title:
        title = _clean_filename_title(filename)

    if not subject:
        # Infer subject from title prefix before dash/midterm/exam keywords
        cleaned = re.split(r"\s*[—–\-|:]\s*|\b(?:mid[\s\-]?term|final|end[\s\-]?sem|quiz|exam(?:ination)?|assessment|question\s+paper)\b", title, maxsplit=1, flags=re.IGNORECASE)[0].strip()
        if cleaned and len(cleaned) >= 2:
            subject = cleaned
        else:
            subject = _infer_subject_from_text(full_text)

    return title[:200], subject[:150], exam_date, declared_total_marks


def _infer_subject_from_text(text: str) -> str:
    lower = text.lower()
    domain_hints = [
        ("Full Stack Development", ("rest", "react", "jwt", "docker", "mongodb", "postgresql", "graphql", "full stack")),
        ("Artificial Intelligence", ("neural", "machine learning", "search", "heuristic", "nlp", "classification")),
        ("Computer Vision", ("opencv", "convolution", "segmentation", "image", "edge detection")),
        ("Database Management Systems", ("sql", "normalization", "acid", "transaction", "relational", "b-tree")),
        ("Operating Systems", ("process", "thread", "deadlock", "scheduling", "paging", "semaphore")),
        ("Computer Networks", ("tcp", "http", "dns", "routing", "osi", "subnet")),
    ]
    best_subject = "General"
    best_hits = 0
    for candidate, keywords in domain_hints:
        hits = sum(1 for kw in keywords if kw in lower)
        if hits > best_hits:
            best_hits = hits
            best_subject = candidate
    return best_subject


def _extract_marks_and_clean_question(text: str) -> tuple[str, Optional[float]]:
    marks: Optional[float] = None
    cleaned = text
    for pat in _MARKS_PATTERNS:
        m = pat.search(cleaned)
        if m:
            try:
                val = float(m.group(1))
                if 0 < val <= 1000:
                    marks = val
                    cleaned = (cleaned[:m.start()] + cleaned[m.end():]).strip()
                    break
            except ValueError:
                continue
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip(" \t\r\n-")
    return cleaned, marks


def _match_question_start(line: str) -> Optional[tuple[int, str]]:
    for pat in _QUESTION_HEADER_PATTERNS:
        m = pat.match(line)
        if m:
            q_num = int(m.group(1))
            if 1 <= q_num <= 99:
                return q_num, m.group(2).strip()
    return None


def _split_questions_and_answers(lines: list[str]) -> tuple[list[str], list[dict], dict[int, str]]:
    """Split lines into header lines, raw question blocks, and optional bottom answer key."""
    header_lines: list[str] = []
    raw_blocks: list[dict] = []
    answer_key: dict[int, str] = {}

    current_block: Optional[dict] = None
    in_answer_section = False
    current_key_q: Optional[int] = None
    current_key_lines: list[str] = []

    for line in lines:
        stripped = line.strip()
        if not stripped:
            if in_answer_section and current_key_q is not None:
                current_key_lines.append("")
            elif current_block is not None:
                current_block["lines"].append("")
            continue

        if _ANSWER_SECTION_RE.match(stripped) and raw_blocks:
            in_answer_section = True
            current_key_q = None
            current_key_lines = []
            continue

        if in_answer_section:
            q_match = _match_question_start(stripped)
            if q_match:
                if current_key_q is not None:
                    answer_key[current_key_q] = "\n".join(current_key_lines).strip()
                current_key_q, rest = q_match
                ans_m = _ANSWER_MARKER_RE.match(rest)
                current_key_lines = [ans_m.group(1).strip() if ans_m else rest]
            elif current_key_q is not None:
                current_key_lines.append(stripped)
            continue

        q_match = _match_question_start(stripped)
        if q_match:
            q_num, rest = q_match
            # Avoid misclassifying sub-numbered list inside an Answer block if a question with same number already exists
            existing_nums = {b["questionNumber"] for b in raw_blocks}
            if current_block is not None and q_num in existing_nums:
                current_block["lines"].append(stripped)
                continue

            if current_block is not None:
                raw_blocks.append(current_block)
            current_block = {"questionNumber": q_num, "firstLine": rest, "lines": []}
        else:
            if current_block is None:
                header_lines.append(stripped)
            else:
                current_block["lines"].append(stripped)

    if current_block is not None:
        raw_blocks.append(current_block)
    if in_answer_section and current_key_q is not None:
        answer_key[current_key_q] = "\n".join(current_key_lines).strip()

    return header_lines, raw_blocks, answer_key


def _extract_concepts(question_text: str, reference_answer: str, max_concepts: int = 7) -> list[ParsedRubricConcept]:
    """Use TF-IDF + technical phrase/acronym extraction to derive weighted rubric concepts."""
    source_text = reference_answer if len(reference_answer.split()) >= 8 else f"{question_text} {reference_answer}"
    q_lower = question_text.lower()

    scores: dict[str, float] = {}
    tech_counts: dict[str, int] = {}

    # 1. Preserve high-signal technical acronyms and camelCase/slash/hyphen terms (e.g. REST, JWT, CI/CD, useState, HttpOnly)
    for token in re.findall(r"\b[A-Za-z][A-Za-z0-9/+\-#]{1,30}\b", source_text):
        clean_tok = token.strip(".,;:()[]{}\"'")
        low = clean_tok.lower()
        if not clean_tok or low in _STOP_WORDS or len(clean_tok) < 2:
            continue
        is_technical = (
            clean_tok.isupper()
            or "/" in clean_tok
            or any(ch.isupper() for ch in clean_tok[1:])
            or any(ch.isdigit() for ch in clean_tok)
        )
        if is_technical:
            tech_counts[clean_tok] = tech_counts.get(clean_tok, 0) + 1

    for clean_tok, count in tech_counts.items():
        in_question = clean_tok.lower() in q_lower
        scores[clean_tok] = 1.4 + min(count, 3) * 0.35 + (0.6 if in_question else 0.0)

    # 2. Extract TF-IDF 1-gram and 2-gram candidates
    try:
        vectorizer = TfidfVectorizer(
            stop_words=list(_STOP_WORDS),
            ngram_range=(1, 2),
            token_pattern=r"(?u)\b[A-Za-z][A-Za-z0-9\-]{2,}\b",
            max_features=40,
        )
        matrix = vectorizer.fit_transform([source_text])
        names = vectorizer.get_feature_names_out()
        weights = matrix.toarray()[0]
        for term, val in zip(names, weights):
            if term in _STOP_WORDS:
                continue
            parts = term.split()
            if any(p in _STOP_WORDS for p in parts):
                continue
            boost = 1.35 if len(parts) == 2 else 1.0
            in_question = term.lower() in q_lower
            score = float(val) * 3.0 * boost + (0.45 if in_question else 0.0)
            scores[term] = max(scores.get(term, 0.0), score)
    except ValueError:
        pass

    # Fallback if text is very short
    if not scores:
        for word in re.findall(r"\b[A-Za-z]{3,}\b", source_text):
            low = word.lower()
            if low not in _STOP_WORDS:
                scores[low] = scores.get(low, 0.0) + 1.0

    # Rank and deduplicate case-insensitively / remove substrings of higher-ranked multi-word concepts
    ranked = sorted(scores.items(), key=lambda kv: (-kv[1], -len(kv[0].split()), kv[0]))
    chosen: list[str] = []
    seen_lower: set[str] = set()
    for term, _ in ranked:
        low = term.lower()
        if low in seen_lower:
            continue
        # Skip single-word duplicate if an already selected 2-word phrase or acronym already covers it
        if len(low.split()) == 1 and any(low == existing or f" {low} " in f" {existing} " for existing in seen_lower):
            continue
        seen_lower.add(low)
        chosen.append(term)
        if len(chosen) >= max_concepts:
            break

    if not chosen:
        chosen = ["core concept"]

    concepts: list[ParsedRubricConcept] = []
    for idx, term in enumerate(chosen):
        is_core = idx < 2
        concepts.append(
            ParsedRubricConcept(
                concept=term,
                weight=1.5 if is_core else 1.0,
                required=is_core,
                negative=False,
            )
        )
    return concepts


def _synthesize_reference_answer(question_text: str) -> str:
    cleaned = question_text.rstrip("?.! ")
    return (
        f"A complete answer should clearly address: {cleaned}. "
        f"It should define key concepts, explain how they work in practice, "
        f"and provide relevant technical reasoning or examples."
    )


def parse_exam_pdf(raw_bytes: bytes, filename: Optional[str] = None) -> ParsedExamResponse:
    """Analyze a question paper PDF and return a structured exam + rubric blueprint."""
    full_text, source_type, warnings = _extract_pdf_text(raw_bytes)
    lines = full_text.splitlines()
    header_lines, raw_blocks, answer_key = _split_questions_and_answers(lines)

    if not raw_blocks:
        raise ExamPdfParseError(
            "Could not detect numbered questions (e.g. '1.', 'Q1.', 'Question 1:') in the uploaded PDF."
        )

    title, subject, exam_date, declared_total = _extract_metadata(header_lines, full_text, filename)

    parsed_questions: list[ParsedExamQuestion] = []
    missing_answers_count = 0
    seen_q_numbers: set[int] = set()

    for idx, block in enumerate(raw_blocks, start=1):
        q_num = block["questionNumber"]
        if q_num in seen_q_numbers:
            q_num = max(seen_q_numbers) + 1
        seen_q_numbers.add(q_num)

        all_block_lines = [block["firstLine"]] + block["lines"]

        q_lines: list[str] = []
        a_lines: list[str] = []
        in_answer = False

        for blk_line in all_block_lines:
            if not in_answer:
                ans_m = _ANSWER_MARKER_RE.match(blk_line)
                if ans_m:
                    in_answer = True
                    if ans_m.group(1).strip():
                        a_lines.append(ans_m.group(1).strip())
                    continue
                q_lines.append(blk_line)
            else:
                a_lines.append(blk_line)

        q_raw = " ".join(part.strip() for part in q_lines if part.strip()).strip()
        q_raw = re.sub(r"-\s+([a-z])", r"-\1", q_raw)
        q_text, q_marks = _extract_marks_and_clean_question(q_raw)
        if not q_text:
            q_text = f"Question {q_num}"

        a_raw = " ".join(part.strip() for part in a_lines if part.strip()).strip()
        a_raw = re.sub(r"-\s+([a-z])", r"-\1", a_raw)
        if not a_raw and block["questionNumber"] in answer_key:
            a_raw = answer_key[block["questionNumber"]]

        # Also check if marks appeared inside answer header line or question text wasn't parsed
        if q_marks is None:
            if declared_total and declared_total > 0 and len(raw_blocks) > 0:
                q_marks = round(declared_total / len(raw_blocks), 1)
            else:
                q_marks = 10.0

        if not a_raw:
            missing_answers_count += 1
            reference_answer = _synthesize_reference_answer(q_text)
        else:
            reference_answer = a_raw

        concepts = _extract_concepts(q_text, reference_answer)
        min_req = min(len(concepts), max(1, len(concepts) // 2))

        parsed_questions.append(
            ParsedExamQuestion(
                questionNumber=q_num,
                text=q_text,
                maxMarks=float(q_marks),
                referenceAnswer=reference_answer,
                minRequiredConcepts=min_req,
                concepts=concepts,
            )
        )

    if missing_answers_count > 0:
        warnings.append(
            f"{missing_answers_count} question(s) did not contain an explicit model answer in the PDF; "
            "baseline rubrics were generated from the question text."
        )

    total_marks = round(sum(q.maxMarks for q in parsed_questions), 2)

    return ParsedExamResponse(
        title=title,
        subject=subject,
        examDate=exam_date,
        totalMarks=total_marks,
        sourceType=source_type,
        questions=parsed_questions,
        warnings=warnings,
    )
