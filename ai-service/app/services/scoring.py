"""
Phase 8: marking engine. Converts the hybrid similarity/coverage score
into marks, applying bounds, contradiction penalties and a configurable
rounding policy. Marks are ALWAYS clamped to [0, maxMarks] unless the
rubric explicitly enables negative marking.
"""
from __future__ import annotations
from app.core.config import settings
from app.models.schemas import Rubric, ConceptMatch


def compute_hybrid_score(
    semantic_similarity: float, concept_coverage: float, rubric: Rubric
) -> float:
    w_sem = rubric.weightSemantic if rubric.weightSemantic is not None else settings.WEIGHT_SEMANTIC_SIMILARITY
    w_cov = rubric.weightConceptCoverage if rubric.weightConceptCoverage is not None else settings.WEIGHT_CONCEPT_COVERAGE
    total = w_sem + w_cov
    if total <= 0:
        w_sem, w_cov = 0.65, 0.35
        total = 1.0
    score = (w_sem * semantic_similarity + w_cov * concept_coverage) / total
    return max(0.0, min(1.0, score))


def apply_contradiction_penalty(
    hybrid_score: float, concept_details: list[ConceptMatch]
) -> tuple[float, list[str]]:
    contradicted_names = [
        c.concept
        for c in concept_details
        if c.contradicted or (c.negative and c.matched and not c.contradicted)
    ]
    if not contradicted_names:
        return hybrid_score, []
    penalty = 0.15 * len(contradicted_names)
    adjusted = max(0.0, min(1.0, hybrid_score - penalty))
    return round(adjusted, 4), contradicted_names


def _round_mark(raw_marks: float, max_marks: float) -> float:
    if settings.MARK_ROUNDING == "nearest_half":
        rounded = round(raw_marks * 2.0) / 2.0
    elif settings.MARK_ROUNDING == "nearest_int":
        rounded = float(round(raw_marks))
    else:
        rounded = round(raw_marks, 2)
    if not settings.ALLOW_NEGATIVE_MARKS:
        rounded = max(0.0, rounded)
    return max(0.0, min(max_marks, rounded))


def compute_marks(normalized_score: float, rubric: Rubric) -> float:
    """Phase 8: marks = maxMarks * normalizedScore, clamped and rounded.
    Never exceeds maxMarks; never negative unless explicitly configured."""
    raw_marks = rubric.maxMarks * normalized_score
    if not settings.ALLOW_NEGATIVE_MARKS:
        raw_marks = max(0.0, raw_marks)
    raw_marks = min(rubric.maxMarks, raw_marks)
    return _round_mark(raw_marks, rubric.maxMarks)
