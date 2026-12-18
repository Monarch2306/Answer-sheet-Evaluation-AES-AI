"""
Phase 18: research evaluation framework.

Compares three grading strategies against teacher-assigned marks in
sample-data/ground_truth.json:

  A. Keyword baseline    - fraction of exact-substring concept matches
  B. TF-IDF baseline     - lexical cosine similarity only (no concepts)
  C. Proposed hybrid     - the actual system (app.services.evaluation)

Reports MAE, Pearson r, Spearman rho, and +/-1-mark agreement for each
baseline, plus system-level manual-review-rate and average processing time
for the hybrid system.

IMPORTANT: sample-data/ground_truth.json is a small, hand-built synthetic
set (13 samples total) meant to demonstrate this methodology end-to-end.
The numbers below are NOT a validated accuracy claim about real student
handwriting/answers - swap in real, teacher-marked data before citing any
result from this script. This script never fabricates or hard-codes a
result; every number below is computed live from whatever is in
ground_truth.json at run time.
"""
from __future__ import annotations
import json
import math
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AI_SERVICE_DIR = ROOT / "ai-service"
sys.path.insert(0, str(AI_SERVICE_DIR))

from app.models.schemas import EvaluateAnswerRequest, Rubric, RubricConcept  # noqa: E402
from app.services.evaluation import evaluate_answer  # noqa: E402
from app.services import nlp  # noqa: E402


def load_dataset() -> dict:
    path = ROOT / "sample-data" / "ground_truth.json"
    with open(path) as f:
        return json.load(f)


def keyword_baseline_marks(student_answer: str, concepts: list[dict], max_marks: float) -> float:
    """Baseline A: naive exact-substring keyword count, no weighting,
    no fuzzy matching, no semantic similarity at all."""
    answer_lower = student_answer.lower()
    non_negative = [c for c in concepts if not c.get("negative")]
    if not non_negative:
        return 0.0
    hits = sum(1 for c in non_negative if c["concept"].lower() in answer_lower)
    return max_marks * (hits / len(non_negative))


def tfidf_baseline_marks(student_answer: str, reference_answer: str, max_marks: float) -> float:
    """Baseline B: pure lexical TF-IDF cosine similarity, no concept
    coverage, no contradiction handling."""
    sim = nlp.compute_similarities(student_answer, reference_answer)
    return max_marks * sim.tfidf_similarity


def hybrid_marks_and_status(student_answer: str, q: dict) -> tuple[float, str, float]:
    rubric = Rubric(
        questionNumber=1,
        maxMarks=q["maxMarks"],
        referenceAnswer=q["referenceAnswer"],
        concepts=[RubricConcept(**c) for c in q["concepts"]],
        minRequiredConcepts=q.get("minRequiredConcepts", 0),
    )
    req = EvaluateAnswerRequest(studentAnswer=student_answer, ocrConfidence=95.0, rubric=rubric)
    start = time.perf_counter()
    result = evaluate_answer(req)
    elapsed_ms = (time.perf_counter() - start) * 1000
    return result.marksAwarded, result.status, elapsed_ms


def pearson(x: list[float], y: list[float]) -> float:
    n = len(x)
    if n < 2:
        return float("nan")
    mx, my = sum(x) / n, sum(y) / n
    cov = sum((a - mx) * (b - my) for a, b in zip(x, y))
    varx = sum((a - mx) ** 2 for a in x)
    vary = sum((b - my) ** 2 for b in y)
    if varx == 0 or vary == 0:
        return float("nan")
    return cov / math.sqrt(varx * vary)


def spearman(x: list[float], y: list[float]) -> float:
    def rank(values):
        sorted_idx = sorted(range(len(values)), key=lambda i: values[i])
        ranks = [0.0] * len(values)
        i = 0
        while i < len(sorted_idx):
            j = i
            while j + 1 < len(sorted_idx) and values[sorted_idx[j + 1]] == values[sorted_idx[i]]:
                j += 1
            avg_rank = (i + j) / 2 + 1
            for k in range(i, j + 1):
                ranks[sorted_idx[k]] = avg_rank
            i = j + 1
        return ranks
    return pearson(rank(x), rank(y))


def mae(x: list[float], y: list[float]) -> float:
    return sum(abs(a - b) for a, b in zip(x, y)) / len(x)


def within_one_mark_agreement(x: list[float], y: list[float]) -> float:
    hits = sum(1 for a, b in zip(x, y) if abs(a - b) <= 1.0)
    return 100.0 * hits / len(x)


def run():
    data = load_dataset()
    teacher_marks, keyword_preds, tfidf_preds, hybrid_preds = [], [], [], []
    review_flags, hybrid_times_ms = [], []

    for q in data["questions"]:
        for sample in q["samples"]:
            ans = sample["studentAnswer"]
            teacher_marks.append(sample["teacherMarks"])
            keyword_preds.append(keyword_baseline_marks(ans, q["concepts"], q["maxMarks"]))
            tfidf_preds.append(tfidf_baseline_marks(ans, q["referenceAnswer"], q["maxMarks"]))
            hm, status, elapsed = hybrid_marks_and_status(ans, q)
            hybrid_preds.append(hm)
            review_flags.append(status == "NEEDS_REVIEW")
            hybrid_times_ms.append(elapsed)

    n = len(teacher_marks)
    report = {
        "datasetDisclaimer": data["_disclaimer"],
        "sampleSize": n,
        "baselines": {
            "A_keyword": {
                "MAE": round(mae(teacher_marks, keyword_preds), 3),
                "Pearson": round(pearson(teacher_marks, keyword_preds), 3),
                "Spearman": round(spearman(teacher_marks, keyword_preds), 3),
                "within1MarkAgreementPercent": round(within_one_mark_agreement(teacher_marks, keyword_preds), 1),
            },
            "B_tfidf": {
                "MAE": round(mae(teacher_marks, tfidf_preds), 3),
                "Pearson": round(pearson(teacher_marks, tfidf_preds), 3),
                "Spearman": round(spearman(teacher_marks, tfidf_preds), 3),
                "within1MarkAgreementPercent": round(within_one_mark_agreement(teacher_marks, tfidf_preds), 1),
            },
            "C_proposed_hybrid": {
                "MAE": round(mae(teacher_marks, hybrid_preds), 3),
                "Pearson": round(pearson(teacher_marks, hybrid_preds), 3),
                "Spearman": round(spearman(teacher_marks, hybrid_preds), 3),
                "within1MarkAgreementPercent": round(within_one_mark_agreement(teacher_marks, hybrid_preds), 1),
            },
        },
        "system": {
            "manualReviewRatePercent": round(100.0 * sum(review_flags) / n, 1),
            "avgHybridProcessingTimeMs": round(sum(hybrid_times_ms) / n, 2),
        },
    }
    return report


if __name__ == "__main__":
    result = run()
    print(json.dumps(result, indent=2))
    out_path = Path(__file__).resolve().parent / "research_results.json"
    with open(out_path, "w") as f:
        json.dump(result, f, indent=2)
    print(f"\nSaved to {out_path}")
    print("\nReminder: this is a small synthetic sample used to demonstrate the")
    print("methodology. It is NOT a validated accuracy claim - see the dataset")
    print("disclaimer above and DATASET/RESEARCH_METHODOLOGY docs.")
