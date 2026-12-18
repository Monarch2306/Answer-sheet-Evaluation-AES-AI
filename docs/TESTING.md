# Testing

## AI service (`ai-service/tests/test_evaluation.py`) - 16 tests, all passing

Run with:
```bash
cd ai-service
pip install -r requirements.txt pytest
python -m pytest tests/ -v
```

Covered scenarios:
- Blank answer -> 0 marks, 0 concept coverage.
- Fully correct, differently-worded answer -> high marks (this test caught
  a real bug during development - see `docs/AI_PIPELINE.md`).
- Marks never exceed `maxMarks` (parametrized across concept-repeat
  counts).
- Marks never go negative by default.
- Contradictory statement measurably lowers the hybrid score vs. a
  non-contradictory answer with the same concepts.
- Low OCR confidence forces `NEEDS_REVIEW` regardless of the text score.
- Short answers lower overall confidence.
- Unmet `minRequiredConcepts` caps the score even if the concepts present
  are individually strong.
- Rounding policy never pushes marks outside `[0, maxMarks]` (15
  parametrized values).
- Image validation rejects empty bytes and non-image garbage bytes.
- Question segmentation correctly splits numbered answers, and falls back
  to a single unsegmented answer when no markers are present.
- Text normalization lowercases and strips punctuation correctly.

## Backend
JUnit 5 + Mockito tests are included for security-critical registration and file-storage behavior.
Run `mvn clean test` from `backend/` in a Maven-enabled environment. The current sandbox
does not have Maven or resolved Spring dependencies, so backend execution is explicitly
reported as environment-blocked rather than falsely marked green.

Current tests include admin self-registration rejection, email/name normalization, MIME
rejection, generated safe filenames, and display-name sanitization.

## Frontend
All 21 JS/JSX source files pass TypeScript transpile/syntax validation. A real Vite production
build is currently environment-blocked because the local npm installation is incomplete
(`vite` is missing and its package tarball is not cached). Run `npm ci && npm run build`
in a network-enabled Node environment before release.

## Research/statistical evaluation
See `docs/RESEARCH_METHODOLOGY.md` and `tests/research/evaluate_baselines.py`
for the MAE/Pearson/Spearman/±1-mark-agreement comparison against the
keyword and TF-IDF baselines.

## Manual edge cases verified live during development
- A synthetic answer sheet image was rendered, uploaded through the actual
  `/process-answer-sheet` endpoint, and OCR'd at 95%+ confidence with
  correct 2-question segmentation (see `sample-data/sample_answer_sheet.png`
  and `docs/DEMO_GUIDE.md`).
- The AI service's `internal_error` path (uncaught exception -> structured
  500 with a request ID, no stack trace to the client) was exercised
  live when a schema bug was found and fixed (missing `negative` field on
  `ConceptMatch` - see git-equivalent history in
  `ai-service/app/models/schemas.py`).
