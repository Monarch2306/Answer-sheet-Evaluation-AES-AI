import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import cv2
import numpy as np

from app.models.schemas import EvaluateAnswerRequest, Rubric, RubricConcept
from app.services.evaluation import evaluate_answer
from app.services import nlp, preprocessing, segmentation
from app.services.ocr import OcrResult


def make_rubric(**overrides):
    base = dict(
        questionNumber=1,
        maxMarks=10,
        referenceAnswer="Photosynthesis uses sunlight chlorophyll water and carbon dioxide to produce glucose and oxygen.",
        concepts=[
            RubricConcept(concept="sunlight", weight=1.5, required=True),
            RubricConcept(concept="chlorophyll", weight=1.5, required=True),
            RubricConcept(concept="carbon dioxide", weight=1.5, required=True),
            RubricConcept(concept="water", weight=1.0, required=True),
            RubricConcept(concept="glucose", weight=1.5, required=True),
            RubricConcept(concept="oxygen", weight=1.5, required=True),
        ],
        minRequiredConcepts=4,
    )
    base.update(overrides)
    return Rubric(**base)


def test_blank_answer_gets_zero_marks():
    req = EvaluateAnswerRequest(studentAnswer="", ocrConfidence=90, rubric=make_rubric())
    result = evaluate_answer(req)
    assert result.marksAwarded == 0.0
    assert result.conceptCoverage == 0.0


def test_full_correct_answer_gets_high_marks():
    req = EvaluateAnswerRequest(
        studentAnswer=(
            "Plants use sunlight and chlorophyll to absorb water and carbon "
            "dioxide, producing glucose and releasing oxygen."
        ),
        ocrConfidence=96,
        rubric=make_rubric(),
    )
    result = evaluate_answer(req)
    assert result.marksAwarded >= 7.0
    assert result.marksAwarded <= 10.0
    assert set(result.matchedConcepts) >= {"sunlight", "chlorophyll", "water", "glucose", "oxygen"}


def test_marks_never_exceed_max_marks():
    req = EvaluateAnswerRequest(
        studentAnswer="sunlight chlorophyll carbon dioxide water glucose oxygen " * 5,
        ocrConfidence=99,
        rubric=make_rubric(maxMarks=5),
    )
    result = evaluate_answer(req)
    assert result.marksAwarded <= 5.0


def test_marks_never_negative_by_default():
    req = EvaluateAnswerRequest(
        studentAnswer="completely unrelated nonsense about football scores",
        ocrConfidence=90,
        rubric=make_rubric(),
    )
    result = evaluate_answer(req)
    assert result.marksAwarded >= 0.0


def test_contradiction_reduces_score():
    concept_answer = "Photosynthesis requires sunlight chlorophyll water and carbon dioxide to make glucose and oxygen."
    contradicted_answer = "Photosynthesis does not require sunlight at all; chlorophyll water carbon dioxide glucose oxygen."

    r1 = evaluate_answer(EvaluateAnswerRequest(studentAnswer=concept_answer, ocrConfidence=95, rubric=make_rubric()))
    r2 = evaluate_answer(EvaluateAnswerRequest(studentAnswer=contradicted_answer, ocrConfidence=95, rubric=make_rubric()))
    assert r2.hybridScore <= r1.hybridScore


def test_low_ocr_confidence_forces_review():
    req = EvaluateAnswerRequest(
        studentAnswer="sunlight chlorophyll water carbon dioxide glucose oxygen",
        ocrConfidence=20,
        rubric=make_rubric(),
    )
    result = evaluate_answer(req)
    assert result.status == "NEEDS_REVIEW"
    assert result.confidenceLevel in ("LOW", "MEDIUM")


def test_short_answer_lowers_confidence():
    req = EvaluateAnswerRequest(studentAnswer="sunlight water", ocrConfidence=95, rubric=make_rubric(maxMarks=10))
    result = evaluate_answer(req)
    assert result.overallConfidence < 1.0


def test_min_required_concepts_caps_score_when_unmet():
    req = EvaluateAnswerRequest(
        studentAnswer="sunlight is needed for plants",
        ocrConfidence=95,
        rubric=make_rubric(minRequiredConcepts=4),
    )
    result = evaluate_answer(req)
    assert result.marksAwarded < 5.0  # only 1/6 concepts present, should be heavily capped


def test_rounding_never_exceeds_bounds_for_many_values():
    for i in range(0, 101, 7):
        text = "sunlight chlorophyll " * (i // 10 + 1)
        req = EvaluateAnswerRequest(studentAnswer=text, ocrConfidence=90, rubric=make_rubric(maxMarks=10))
        result = evaluate_answer(req)
        assert 0.0 <= result.marksAwarded <= 10.0


# ---- Preprocessing / segmentation ----

def test_image_validation_rejects_empty_bytes():
    try:
        preprocessing.validate_image(b"")
        assert False, "should have raised"
    except preprocessing.ImageValidationError:
        pass


def test_image_validation_rejects_garbage_bytes():
    try:
        preprocessing.validate_image(b"not an image" * 10)
        assert False, "should have raised"
    except preprocessing.ImageValidationError:
        pass


def test_image_quality_returns_real_metrics_for_decoded_image():
    image = np.full((800, 600, 3), 230, dtype=np.uint8)
    cv2.rectangle(image, (80, 80), (520, 720), (20, 20, 20), 5)
    encoded, raw = cv2.imencode(".png", image)
    assert encoded

    decoded = preprocessing.validate_image(raw.tobytes())
    quality = preprocessing.analyze_image_quality(decoded)

    assert quality["resolutionWidth"] == 600
    assert quality["resolutionHeight"] == 800
    assert 0 <= quality["qualityScore"] <= 100
    assert 0 <= quality["blurScore"] <= 100
    assert isinstance(quality["warnings"], list)


def test_image_quality_warns_for_low_contrast_image():
    image = np.full((400, 400, 3), 128, dtype=np.uint8)
    encoded, raw = cv2.imencode(".png", image)
    assert encoded

    quality = preprocessing.analyze_image_quality(preprocessing.validate_image(raw.tobytes()))

    assert quality["contrastScore"] < 35
    assert any("contrast" in warning.lower() for warning in quality["warnings"])


def test_segmentation_handles_numeric_pattern():
    ocr = OcrResult(
        text="1. First answer text here.\n2. Second answer text here.",
        confidence=90, lines=[], words=[], bestPreprocessing="x", needsReview=False,
    )
    result = segmentation.segment_answers(ocr)
    assert len(result.answers) == 2
    assert result.answers[0].questionNumber == 1
    assert result.answers[1].questionNumber == 2


def test_segmentation_fallback_when_no_markers():
    ocr = OcrResult(
        text="just some free text with no question markers",
        confidence=90, lines=[], words=[], bestPreprocessing="x", needsReview=False,
    )
    result = segmentation.segment_answers(ocr, expected_questions=[1])
    assert len(result.answers) == 1
    assert result.pattern == "unsegmented_fallback"


def test_normalize_text_lowercases_and_strips_punctuation():
    assert nlp.normalize_text("Hello, WORLD!!") == "hello world"


def test_invalid_rubric_min_required_concepts_rejected():
    import pytest
    with pytest.raises(Exception):
        make_rubric(minRequiredConcepts=999)


def test_batch_request_rejects_more_than_100_items():
    import pytest
    from app.models.schemas import BatchEvaluateRequest
    item = EvaluateAnswerRequest(studentAnswer="ok", rubric=make_rubric())
    with pytest.raises(Exception):
        BatchEvaluateRequest(items=[item] * 101)
