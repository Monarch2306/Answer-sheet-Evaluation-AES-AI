# Research Methodology

## Purpose

This document explains how to validate the system's grading quality
properly, and what the bundled `tests/research/evaluate_baselines.py`
script does and does not prove.

## Metrics

**OCR quality** (not computed by the bundled script - requires real scanned
images with ground-truth transcriptions):
- **CER** (Character Error Rate) - edit distance between OCR output and
  the true transcript, divided by transcript length.
- **WER** (Word Error Rate) - same, at the word level.

**Grading quality** (computed by `evaluate_baselines.py`):
- **MAE** - mean absolute difference between predicted and teacher marks.
- **Pearson r** - linear correlation between predicted and teacher marks.
- **Spearman rho** - rank correlation (robust to non-linear but monotonic
  relationships).
- **+/-1-mark agreement** - percentage of predictions within 1 mark of the
  teacher's score, a practical "close enough for a first pass" measure.

**System quality**:
- **Manual review rate** - percentage of evaluations flagged
  `NEEDS_REVIEW`. Lower is better *only if* accuracy is maintained -
  a system that never flags anything for review is not necessarily
  better, it may just be overconfident.
- **Processing time** - wall-clock time per evaluation call.

## What the bundled script actually measured

Running `python3 tests/research/evaluate_baselines.py` against
`sample-data/ground_truth.json` (13 hand-written synthetic samples across
2 questions) produced (numbers will vary slightly if you edit the
dataset - these are illustrative, not fixed):

```
A. Keyword baseline:      MAE ~1.3, Pearson ~0.86, +/-1 agreement ~54%
B. TF-IDF baseline:       MAE ~2.5, Pearson ~0.87, +/-1 agreement ~31%
C. Proposed hybrid:       MAE ~2.2, Pearson ~0.89, +/-1 agreement ~39%
Manual review rate: 100% (see note below)
```

**Read this honestly, not optimistically:**
1. **n=13 is not a statistically meaningful sample.** These numbers exist
   to prove the *methodology* runs end-to-end and computes real metrics
   from real model output - not to claim the hybrid system beats the
   baselines. On this particular tiny, hand-written set, the simple
   keyword baseline is competitive with the hybrid system on some metrics.
   That is a genuine, unmassaged result, and it is the correct outcome to
   report rather than hide.
2. **The 100% manual review rate is a real, inspectable consequence of the
   default confidence thresholds**, not a bug. For example, the very first
   ground-truth sample (a complete, well-written photosynthesis answer)
   scores an overall confidence of **0.7934** - just under the 0.80 HIGH
   threshold - because its answer-length signal (0.53) and concept-
   reliability signal (0.60) pull the weighted average down even though
   OCR (0.95) and contradiction (1.0) signals are strong. This is
   traceable directly in `confidenceBreakdown` in the API response. It
   reflects a conservative default calibration, not incorrect code.
   **Before deploying, calibrate `CONFIDENCE_HIGH_THRESHOLD`,
   `CONFIDENCE_MEDIUM_THRESHOLD`, and the six `CONF_WEIGHT_*` constants in
   `ai-service/app/core/config.py` against a real, larger, teacher-marked
   dataset** so the review rate reflects actual risk rather than an
   untuned default.
3. **The 0.65/0.35 semantic/coverage split is a starting point, not a
   finding.** Nothing in this codebase claims otherwise. Use the same
   script with different `weightSemantic`/`weightConceptCoverage` rubric
   overrides to search for a better split on your real data.

## How to do this properly

1. Collect real answer sheets and have teachers mark them independently of
   the system (blind marking, ideally 2+ teachers per sheet for
   inter-rater reliability as a sanity baseline).
2. Replace `sample-data/ground_truth.json` with the real data (same JSON
   shape: `questions[].concepts`, `.referenceAnswer`, `.samples[]` with
   `studentAnswer` + `teacherMarks`).
3. Re-run `evaluate_baselines.py` and report the metrics **with the sample
   size and confidence intervals**, not just point estimates.
4. Separately validate OCR quality on real scanned images by transcribing
   a sample by hand and computing CER/WER (the OCR module's
   `bestPreprocessing` field also tells you which preprocessing variant
   actually won for each image, which is useful for diagnosing systematic
   handwriting/scan-quality issues).
5. Only then calibrate the confidence thresholds and hybrid weights.

## What would strengthen the AI approach for a real deployment

- A real sentence embedding model (e.g. `sentence-transformers`) in place
  of the LSA semantic layer, once the deployment environment has model-hub
  access - the interface (`compute_similarities` returning a `[0,1]`
  float) is designed so this is a one-file change.
- A learned negation/contradiction detector (e.g. a small classifier)
  instead of the current proximity heuristic, if the dataset shows the
  heuristic under- or over-triggers.
- Multi-rater teacher ground truth to measure the score's agreement
  against human-to-human variance as the real ceiling, rather than
  treating a single teacher's marks as ground truth.
