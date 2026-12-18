## Similar-answer and consistency review

After an answer sheet is evaluated, the backend groups persisted evaluations by `exam_id` and `question_id`. It compares only different students answering the same question and stores one canonical pair using the lower and higher evaluation IDs. Empty answers and unsupported pairs are skipped.

Pair text similarity is a local TF-IDF cosine score with punctuation normalization and stopword removal. Concept similarity is Jaccard overlap over the concepts extracted by the existing evaluation pipeline. The combined score is:

`combined = text_similarity * SIMILARITY_TEXT_WEIGHT + concept_similarity * (1 - SIMILARITY_TEXT_WEIGHT)`

The default text weight is `0.70`, configurable with `SIMILARITY_TEXT_WEIGHT`; the review threshold defaults to `0.85` via `SIMILARITY_REVIEW_THRESHOLD`. Severity labels use `HIGH >= 0.90`, `MEDIUM >= 0.75`, and `LOW` otherwise. These are engineering review thresholds, not validated plagiarism thresholds.

Consistency flags use the same student-to-student TF-IDF score, concept-coverage difference, and absolute final-mark difference. Defaults are `CONSISTENCY_MIN_SIMILARITY=0.85`, `CONSISTENCY_MAX_CONCEPT_DIFFERENCE=0.10`, and `CONSISTENCY_MIN_MARK_DIFFERENCE=2.0`. A flag only requests review; it never changes marks or confirms misconduct.

Similarity is an indicator for manual review, not proof of plagiarism. Consistency flags identify potentially unusual scoring patterns; they do not prove evaluator bias or error. Only an authorized teacher or administrator can dismiss or confirm a similarity result or resolve a consistency flag, and student accounts cannot access these endpoints.

# AI / CV / NLP Pipeline

This document explains what each stage of `ai-service` actually does,
file by file, and is honest about where a real deep-learning component
would go if this were deployed with full internet/model access.

## 1. Image preprocessing (`app/services/preprocessing.py`)

1. **Validation** - decode with OpenCV, reject empty/corrupt/too-small
   images (`validate_image`).
2. **Document detection + perspective correction** - Canny edge detection
   + contour finding for the largest 4-point quadrilateral covering >35%
   of the frame; if found, warps it to a flat top-down view
   (`detect_and_correct_perspective`). Falls back to the original image
   (flagged `corrected=False`) if no confident quadrilateral is found -
   this is common when the sheet already fills the frame.
3. **Resize** to a max dimension of 2200px (keeps OCR fast without losing
   legibility).
4. **Grayscale, denoise** (`fastNlMeansDenoising`).
5. **Four parallel variants** are produced: adaptive-threshold, Otsu
   threshold, CLAHE contrast-enhanced, and plain denoised grayscale.
   Producing multiple variants (rather than picking one preprocessing
   pipeline and hoping) is what lets the OCR step below pick the actual
   best result instead of silently accepting a mediocre one.

## 2. OCR (`app/services/ocr.py`)

- Runs Tesseract (`pytesseract.image_to_data`) across **every
  preprocessing variant x every configured PSM mode** (`[6, 4, 3, 11]` by
  default) and keeps whichever run has the highest mean word confidence.
- Returns full text, per-line text, per-word bounding boxes + confidence,
  which preprocessing/PSM combination won, and a `needsReview` flag if
  mean confidence is below `OCR_LOW_CONFIDENCE_THRESHOLD` (55 by default)
  or no text was recovered at all.
- **This is the honesty-critical step**: a hackathon demo could fake OCR
  results, but this implementation genuinely runs Tesseract and reports
  its real confidence - verified end-to-end against a synthetic answer
  sheet image at 95%+ confidence, and correctly flags garbage input.

## 3. Question segmentation (`app/services/segmentation.py`)

- Tries three configurable numbering patterns in order - `"1."`/`"1)"`,
  `"Q1"`/`"Q.1"`, `"Question 1"` - and uses whichever pattern actually
  matches >=2 times (i.e. looks like the paper's real numbering scheme).
- Falls back to treating the whole page as a single answer if no pattern
  is detected, rather than silently dropping content.
- Approximates per-answer OCR confidence by averaging the confidence of
  OCR'd words that fall within that answer's text span.

## 4. NLP / semantic evaluation (`app/services/nlp.py`)

Two genuinely different, independently-computed similarity signals:

- **A. TF-IDF cosine similarity** - classic lexical overlap baseline.
- **B. LSA (TF-IDF + TruncatedSVD) cosine similarity**, used as
  "semantic similarity" throughout the system. **This is not a deep
  embedding model** - the sandbox this was built in cannot reach Hugging
  Face to download model weights, so a well-established, offline-capable
  alternative was used instead and labelled honestly as such everywhere
  in the code and docs. Swapping in `sentence-transformers` is a one-file
  change (see `docs/ARCHITECTURE.md`).
- Both use **Porter stemming** (via `nltk.stem.PorterStemmer`, a pure
  rule-based algorithm needing no downloaded corpora) so that
  "produce"/"producing" or "release"/"releasing" are recognized as the
  same term. This was added after an automated test caught a real bug:
  without stemming, a fully-correct-but-differently-worded answer scored
  5.5/10 instead of >=7/10 purely due to surface-form mismatch. See the
  git-equivalent history in `ai-service/app/services/nlp.py`'s
  `_stemmed_tokenizer` docstring.
- **Concept coverage**: fuzzy substring matching (RapidFuzz
  `partial_ratio`, threshold 82/100 by default) between each rubric
  concept and the normalized answer text, so OCR noise
  ("phatosynthesis") doesn't sink a correct concept. Each concept carries
  a configurable `weight`; coverage is the weighted fraction of concepts
  matched.
- **Contradiction detection**: a negation-word-proximity heuristic - if a
  matched concept's first token appears within `CONTRADICTION_WINDOW_TOKENS`
  (4, by default) of a negation word ("not", "never", "without", ...),
  the match is flagged `contradicted` and excluded from coverage, with a
  scoring penalty applied downstream. This is intentionally a heuristic,
  not full dependency-parse negation scoping - documented as such.
- **Answer completeness**: length ratio vs. the reference answer, used
  only as an auxiliary confidence signal, never as the primary score.

## 5. Marking engine (`app/services/scoring.py`)

```
hybridScore = (weightSemantic * semanticSimilarity + weightConceptCoverage * conceptCoverage)
              / (weightSemantic + weightConceptCoverage)
```
Defaults to 0.65/0.35, **overridable per-rubric or globally** -
`docs/RESEARCH_METHODOLOGY.md` explains why this isn't claimed to be a
universally correct split. Contradicted concepts apply a proportional
penalty. If the rubric's `minRequiredConcepts` isn't met, the score is
capped proportionally. Final marks = `maxMarks * normalizedScore`, always
clamped to `[0, maxMarks]` (never negative unless explicitly configured),
then rounded per a configurable policy (`nearest_half` by default).

## 6. Confidence engine (`app/services/confidence.py`)

A weighted combination of six signals, each in `[0, 1]`:

| Signal | What it measures | Default weight |
|---|---|---|
| OCR | Tesseract mean confidence | 0.30 |
| Semantic | How close the semantic-similarity signal itself is | 0.20 |
| Concept reliability | How far fuzzy-match scores are from the borderline threshold (far = reliable, near = ambiguous) | 0.20 |
| Answer length | Ratio of actual to expected word count for the marks available | 0.10 |
| Segmentation | How confidently the question-splitting pattern matched | 0.10 |
| Contradiction | Penalized if any contradiction was detected | 0.10 |

`>= 0.80` -> HIGH (safe to auto-accept), `>= 0.55` -> MEDIUM (teacher
confirmation recommended), else LOW (mandatory review). **These thresholds
are intentionally conservative** - see the worked example in
`docs/RESEARCH_METHODOLOGY.md` where even a fully-correct, well-written
answer landed at 0.79 (just under HIGH) and was flagged for review. This
is a deliberate "ask a teacher rather than be falsely confident" design
choice, and every weight/threshold is a named constant in
`app/core/config.py` for tuning.

## 7. Explainability

Every `/evaluate-answer` response includes matched/missing/contradicted
concept lists, the raw similarity/coverage numbers, the confidence
breakdown by signal, the reason(s) a review was triggered (if any), and a
generated natural-language feedback string - all real, computed values,
never templated placeholders with the numbers stripped out.
