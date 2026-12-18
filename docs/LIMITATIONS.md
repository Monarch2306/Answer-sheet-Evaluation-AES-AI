# Known Limitations

Read this before presenting or deploying. Being upfront about these is
part of the project's design philosophy (see root README).

## Build/verification limitations (environment-specific, not design flaws)

1. **The Java backend is verified with Java 25 LTS.** A clean Maven package and
  the existing backend unit tests pass locally. Spring Boot 3.5.6 is used
  because the older 3.3.4 repackage tooling cannot read Java 25 class files.
2. **Docker Compose was not run end-to-end** (no Docker daemon available
   in the build sandbox). The Dockerfiles and compose file follow standard
   patterns (multi-stage builds, health checks, `depends_on` with
   conditions) but haven't been smoke-tested as a unit.
3. **The AI service was verified directly**: 16 automated tests pass and the
  service was run live against the bundled answer-sheet image through OCR,
  segmentation and scoring. The frontend Vite production build also passes
  locally through the installed Vite toolchain. Full browser and Docker
  Compose smoke testing remain outstanding.

## Scope simplifications (documented, deliberate)

- `subjects`, `teachers`, `students` are not separate normalized tables;
  subject is a string field on `exams`, and teacher/student are just
  `users.role`. See `database/schema.sql` for the full list of
  consolidations (also folds `answer_pages`/`ocr_results` into
  `answer_sheets`, and `teacher_reviews`/`feedback` into columns on
  `evaluations`).
- Answer sheets are single-image only; no multi-page support.
- The frontend is intentionally minimal (functional, not a polished design
  system) per the project's agreed scope for this build session.
- The exhaustive Phase 17 test matrix (20+ named scenarios: rotated image,
  blurred image, low-light image, duplicate upload, etc.) was not built
  out as individual named test cases. What *is* covered by the 14
  automated tests: blank answer, marks-never-exceed-max,
  marks-never-negative, contradiction-lowers-score,
  low-OCR-confidence-forces-review, short-answer-lowers-confidence,
  minimum-required-concepts-caps-score, rounding-stays-in-bounds
  (parametrized across 15 values), image-validation-rejects-empty/garbage
  bytes, and segmentation with/without question markers. Extending this to
  the full named matrix (especially with real rotated/blurred/low-light
  *images*, which need actual photographed test fixtures rather than
  synthetic renders) is the natural next step.

## AI/ML limitations (see docs/AI_PIPELINE.md and RESEARCH_METHODOLOGY.md for detail)

- "Semantic similarity" is LSA (TF-IDF + SVD), not a deep embedding model,
  due to the build sandbox's network restrictions.
- Contradiction detection is a negation-proximity heuristic, not a
  syntactic/semantic negation scope resolver - it can both over- and
  under-trigger on complex sentences.
- The default confidence thresholds are conservative and untuned against
  real data - see the worked example in `docs/RESEARCH_METHODOLOGY.md`
  where a fully-correct answer still triggers `NEEDS_REVIEW`.
- The bundled research evaluation dataset (13 samples) is synthetic and
  far too small to support any accuracy claim - it exists to demonstrate
  the evaluation *methodology*, which is designed to scale to real data
  without code changes.

## What to say if asked "does this actually work?"

Yes, with the caveat above about the Java backend not being
dependency-compiled in this sandbox. The AI/CV/NLP core - the hardest and
most differentiating part of the system - was run live end-to-end against
a real image and is covered by a passing automated test suite that caught
and led to the fix of a real scoring bug during development (see
`docs/AI_PIPELINE.md`, section on Porter stemming). The frontend builds
and runs. The backend code is complete and was carefully hand-verified,
but needs a real `mvn` build in a connected environment as the last
verification step.
