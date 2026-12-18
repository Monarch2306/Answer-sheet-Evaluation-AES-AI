# Viva Questions and Answers

**Q: Why not just use a large language model to grade everything?**
A: An LLM-only approach is opaque (hard to explain *why* a mark was given),
expensive to run at scale, and can hallucinate confident-sounding but
wrong judgments. This system instead uses classical, auditable techniques
(OCR confidence, TF-IDF/LSA similarity, explicit concept matching) so
every mark can be traced to a specific number a teacher can inspect and
override. An LLM could be added as an additional signal, but the
explainability requirement (Phase 10) is better served by a system where
every intermediate number is visible.

**Q: What is "semantic similarity" actually computed with, and why?**
A: TF-IDF weighting reduced via Truncated SVD (Latent Semantic Analysis),
with Porter stemming. It's not a deep neural embedding model, because the
build environment for this system doesn't have access to download model
weights from a hub like Hugging Face. LSA is a real, decades-old,
well-validated semantic technique - it's a legitimate choice, just not the
most powerful one available with full internet access. The code isolates
this in one function so it's a drop-in upgrade later.

**Q: How do you prevent the AI from silently giving wrong marks?**
A: The confidence engine. Every evaluation gets a HIGH/MEDIUM/LOW verdict
from six independent signals (OCR quality, semantic-score strength,
concept-match reliability, answer length, segmentation confidence,
contradiction presence). Anything below HIGH is flagged `NEEDS_REVIEW` and
a teacher must approve or override it. We chose conservative default
thresholds specifically so the system errs toward asking a human rather
than being falsely confident - see the worked example in
`docs/RESEARCH_METHODOLOGY.md` where even a perfect answer got flagged.

**Q: What happens if the Python AI service crashes or is slow?**
A: The Java backend's `AiServiceClient` has configurable connect/read
timeouts and retries transient connection failures up to twice. If it's
genuinely unreachable, the backend returns a structured 503 error (never
a stack trace or a silent crash), and the answer sheet is marked `FAILED`
with the error recorded, so a teacher can retry later.

**Q: How do you handle poor handwriting or a badly-scanned image?**
A: The preprocessing stage produces four different image variants
(adaptive threshold, Otsu threshold, CLAHE contrast, plain denoised), and
OCR is run across all of them at multiple Tesseract page-segmentation
modes, keeping only the highest-confidence result. If that confidence is
still below threshold, the sheet is flagged `NEEDS_REVIEW` at the OCR
level, before any scoring even happens - we never silently accept garbage
text.

**Q: Why did you use fuzzy matching for concepts instead of exact matching?**
A: Because OCR is never perfect - "photosynthesis" might come back as
"phatosynthesis". Exact string matching would unfairly fail a student who
wrote a correct answer that OCR slightly mis-read. RapidFuzz's
partial-ratio tolerates that noise while still requiring genuine textual
similarity (threshold 82/100 by default).

**Q: How do you stop the system from awarding marks for a contradicted
statement (e.g. "photosynthesis does NOT need sunlight")?**
A: A negation-proximity heuristic checks whether a negation word appears
within a small token window of a matched concept. If so, the match is
excluded from concept coverage and a scoring penalty is applied. We're
explicit in the docs that this is a heuristic, not full semantic negation
scoping - it can be fooled by complex sentence structure, and a more
robust version would use a trained negation-scope classifier.

**Q: Is this ready to replace teacher grading?**
A: No, and it's not designed to. It's explicitly a teacher-assist tool -
every auto-evaluation carries a confidence level, a full audit trail
exists for every override, and the manual review rate is tracked as a
first-class metric rather than something to minimize at all costs. The
system is designed to save time on clear-cut cases while routing
ambiguous ones to a human.

**Q: What would you do with two more weeks?**
A: (1) Calibrate the confidence thresholds and hybrid weights against a
real, larger, teacher-marked dataset. (2) Swap the LSA layer for a real
sentence-embedding model. (3) Write the full Spring Boot integration test
suite (mocking the AI service) that this session's environment couldn't
compile against. (4) Multi-page answer sheet support. (5) A learned
negation/contradiction model instead of the current heuristic.
