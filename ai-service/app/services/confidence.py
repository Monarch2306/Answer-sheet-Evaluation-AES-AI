"""
Phase 9: confidence engine - a score SEPARATE from the marks, describing
how much a teacher should trust the automated evaluation.
"""
from __future__ import annotations
from app.core.config import settings
from app.models.schemas import ConceptMatch





def _length_signal(student_answer: str, max_marks: float) -> float:
    words = len((student_answer or "").split())
    expected = max(1.0, max_marks * settings.MIN_EXPECTED_WORDS_PER_MARK)
    ratio = words / expected
    return max(0.0, min(1.0, ratio))


def _concept_reliability_signal(concept_details: list[ConceptMatch]) -> float:
    """Concepts matched with high fuzzy scores (clear, unambiguous matches)
    increase reliability; borderline fuzzy matches near the threshold
    reduce it."""
    if not concept_details:
        return 0.5
    scores = []
    for c in concept_details:
        if c.fuzzyScore is None:
            continue
        # distance from threshold, normalized: matches far above threshold
        # (or clearly absent, far below) are reliable; borderline calls are not.
        dist = abs(c.fuzzyScore - settings.CONCEPT_FUZZY_MATCH_THRESHOLD)
        scores.append(min(1.0, dist / 30.0))
    return sum(scores) / len(scores) if scores else 0.5


def _contradiction_signal(concept_details: list[ConceptMatch]) -> float:
    contradictions = sum(
        1 for c in concept_details if c.contradicted or (c.negative and c.matched and not c.contradicted)
    )
    return max(0.0, 1.0 - 0.25 * contradictions)


def compute_confidence(
    ocr_confidence_pct: float,
    semantic_similarity: float,
    concept_details: list[ConceptMatch],
    student_answer: str,
    max_marks: float,
    segmentation_confidence_pct: float,
) -> tuple[float, str, dict, list[str]]:
    ocr_signal = max(0.0, min(1.0, ocr_confidence_pct / 100.0))
    semantic_signal = max(0.0, min(1.0, semantic_similarity))
    concept_reliability = _concept_reliability_signal(concept_details)
    length_signal = _length_signal(student_answer, max_marks)
    seg_signal = max(0.0, min(1.0, segmentation_confidence_pct / 100.0))
    contradiction_signal = _contradiction_signal(concept_details)

    weights = {
        "ocr": settings.CONF_WEIGHT_OCR,
        "semantic": settings.CONF_WEIGHT_SEMANTIC,
        "conceptReliability": settings.CONF_WEIGHT_CONCEPT_RELIABILITY,
        "answerLength": settings.CONF_WEIGHT_ANSWER_LENGTH,
        "segmentation": settings.CONF_WEIGHT_SEGMENTATION,
        "contradiction": settings.CONF_WEIGHT_CONTRADICTION,
    }
    signals = {
        "ocr": ocr_signal,
        "semantic": semantic_signal,
        "conceptReliability": concept_reliability,
        "answerLength": length_signal,
        "segmentation": seg_signal,
        "contradiction": contradiction_signal,
    }

    total_weight = sum(weights.values()) or 1.0
    overall = sum(signals[k] * weights[k] for k in weights) / total_weight
    overall = round(max(0.0, min(1.0, overall)), 4)

    if overall >= settings.CONFIDENCE_HIGH_THRESHOLD:
        level = "HIGH"
    elif overall >= settings.CONFIDENCE_MEDIUM_THRESHOLD:
        level = "MEDIUM"
    else:
        level = "LOW"

    reasons = []
    if ocr_signal < 0.6:
        reasons.append("Low OCR confidence on the handwritten text")
    if concept_reliability < 0.4:
        reasons.append("Several concept matches were borderline/fuzzy")
    if length_signal < 0.4:
        reasons.append("Answer appears unusually short for the marks available")
    if seg_signal < 0.6:
        reasons.append("Question segmentation was uncertain")
    if contradiction_signal < 1.0:
        reasons.append("Possible contradictory statement detected near a concept")
    if level == "LOW":
        reasons.append("Overall confidence below the mandatory-review threshold")
    elif level == "MEDIUM":
        reasons.append("Overall confidence in the teacher-confirmation range")

    breakdown = {"signals": signals, "weights": weights, "overall": overall}
    return overall, level, breakdown, reasons
