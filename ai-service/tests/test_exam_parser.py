import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from app.services.exam_parser import ExamPdfParseError, parse_exam_pdf


def test_parse_sample_full_stack_pdf():
    sample_pdf = Path(__file__).resolve().parents[2] / "sample-data" / "full-stack-development-sample-paper.pdf"
    assert sample_pdf.is_file(), f"Sample PDF missing at {sample_pdf}"

    parsed = parse_exam_pdf(sample_pdf.read_bytes(), sample_pdf.name)

    assert parsed.title == "Full Stack Development - Mid-Term Question Paper"
    assert parsed.subject == "Full Stack Development"
    assert parsed.totalMarks == 50.0
    assert parsed.sourceType == "pdf_text"
    assert len(parsed.questions) == 5
    assert [q.questionNumber for q in parsed.questions] == [1, 2, 3, 4, 5]
    for q in parsed.questions:
        assert q.maxMarks == 10.0
        assert len(q.referenceAnswer) > 40
        assert len(q.concepts) >= 3
        assert q.minRequiredConcepts >= 1


def test_parse_rejects_non_pdf_bytes():
    with pytest.raises(ExamPdfParseError):
        parse_exam_pdf(b"not a pdf file", "broken.txt")
