"""
Phase 5: configurable question segmentation.

Splits OCR'd full-page text into per-question answer blocks by detecting
question-number markers. Supports the common handwritten patterns:
  "1." / "1)"          -> numeric
  "Q1" / "Q.1" / "Q-1" -> Q-prefixed
  "Question 1"         -> full word
Patterns are tried in order and the first one that yields >= 2 matches
(i.e. looks like it's actually the paper's numbering scheme) is used.
"""
from __future__ import annotations
import re
from app.models.schemas import SegmentedAnswer, SegmentationResult
from app.services.ocr import OcrResult

PATTERNS = [
    ("numeric_dot", re.compile(r"(?m)^\s*(\d{1,2})[\.\)]\s+")),
    ("q_prefixed", re.compile(r"(?mi)^\s*Q[\.\-]?\s*(\d{1,2})\b\s*")),
    ("question_word", re.compile(r"(?mi)^\s*Question\s+(\d{1,2})\b\s*")),
]


def _average_confidence_for_span(words, start_char: int, end_char: int, full_text: str) -> float:
    """Approximates OCR confidence for a text span by averaging the
    confidence of words whose text appears within that span of the
    reconstructed transcript."""
    if not words:
        return 0.0
    span_text = full_text[start_char:end_char]
    relevant = [w.confidence for w in words if w.text and w.text in span_text]
    if not relevant:
        return sum(w.confidence for w in words) / len(words)
    return sum(relevant) / len(relevant)


def segment_answers(
    ocr_result: OcrResult, expected_questions: list[int] | None = None
) -> SegmentationResult:
    """Split OCR transcript into per-question answer blocks using common markers."""
    text = (ocr_result.text or "").strip()
    if not text:
        return SegmentationResult(answers=[], pattern="empty")

    chosen_pattern_name: str | None = None
    chosen_matches: list[re.Match[str]] = []

    for pattern_name, regex in PATTERNS:
        matches = list(regex.finditer(text))
        if len(matches) >= 2:
            chosen_pattern_name = pattern_name
            chosen_matches = matches
            break

    if not chosen_matches:
        for pattern_name, regex in PATTERNS:
            matches = list(regex.finditer(text))
            if len(matches) == 1:
                chosen_pattern_name = pattern_name
                chosen_matches = matches
                break

    if not chosen_matches or chosen_pattern_name is None:
        q_num = expected_questions[0] if expected_questions else 1
        return SegmentationResult(
            answers=[
                SegmentedAnswer(
                    questionNumber=q_num,
                    studentAnswer=text,
                    ocrConfidence=round(float(ocr_result.confidence), 2),
                )
            ],
            pattern="unsegmented_fallback",
        )

    answers: list[SegmentedAnswer] = []
    for idx, match in enumerate(chosen_matches):
        q_num = int(match.group(1))
        start = match.end()
        end = chosen_matches[idx + 1].start() if idx + 1 < len(chosen_matches) else len(text)
        block = text[start:end].strip()
        if ocr_result.words:
            conf = _average_confidence_for_span(ocr_result.words, start, end, text)
        else:
            conf = float(ocr_result.confidence)
        answers.append(
            SegmentedAnswer(
                questionNumber=q_num,
                studentAnswer=block,
                ocrConfidence=round(conf, 2),
            )
        )

    return SegmentationResult(answers=answers, pattern=chosen_pattern_name)
