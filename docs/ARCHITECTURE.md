## Advanced analytics and administration

Question difficulty is an estimated analytical classification based on actual evaluated answer percentages: 80-100 EASY, 60-79 MEDIUM, 40-59 HARD, and 0-39 VERY_HARD, with `INSUFFICIENT_DATA` below the configured sample size. These are engineering thresholds, not validated psychometric measurements. Exam analytics also expose real score distributions, concept coverage, and rule-based observations. The what-if simulator is isolated from persistence.

The admin console uses existing users, exams, questions, answer sheets, evaluations, similarity results, consistency flags, and audit logs. All admin endpoints require the `ADMIN` role in Spring Security and re-check the principal in the service. No password, JWT secret, credential, or API key is returned. Learning recommendations are not counted because they are currently computed in-memory for student analytics rather than persisted.
# Architecture

## Overview

```
 ┌───────────────┐        JWT-authenticated REST (JSON)
 │ React Frontend│ ─────────────────────────────────────┐
 └───────────────┘                                       │
                                                          v
                                          ┌──────────────────────────────┐
                                          │  Java 25 / Spring Boot API   │
                                          │  (auth, exams, questions,    │
                                          │   rubrics, answer-sheets,    │
                                          │   evaluations, analytics,    │
                                          │   audit log)                 │
                                          └───────────────┬──────────────┘
                                     JPA/Hibernate│        │HTTP (multipart/JSON,
                                                   v        │ timeout + retry,
                                          ┌──────────────┐  │ structured errors)
                                          │  PostgreSQL  │  v
                                          └──────────────┘  ┌───────────────────────┐
                                                             │ Python FastAPI AI/CV  │
                                                             │ service               │
                                                             └───────────────────────┘
```

## Why this split

- **Java backend** owns identity, authorization, persistence, business
  rules (max marks bounds, exam/question/rubric CRUD, audit trail) and is
  the only thing the frontend talks to.
- **Python AI service** owns everything CPU/ML-shaped: image processing,
  OCR, NLP. It is deliberately stateless - it never touches the database
  and can be scaled, restarted, or swapped independently. If it's down,
  the Java backend degrades gracefully (503 with a clear message) instead
  of crashing (see `AiServiceClient` + `GlobalExceptionHandler`).
- **PostgreSQL** is the single source of truth for everything except the
  uploaded image bytes themselves, which live on disk (`UPLOAD_DIR`) and
  are referenced by path.

## Request flow: uploading and evaluating an answer sheet

1. Student uploads an image via `POST /api/answer-sheets/upload`. The
   backend validates MIME type, size, and stores the file under a
   UUID-based filename (never trusting the client-supplied name).
2. Teacher (or an automated trigger) calls
   `POST /api/evaluations/{answerSheetId}`.
3. The backend loads the exam's questions, and calls
   `POST /process-answer-sheet` on the AI service with the stored file.
4. The AI service preprocesses the image (perspective correction, denoise,
   threshold, contrast variants), runs Tesseract OCR across all variants
   and PSM modes, keeps the best-confidence result, then segments the text
   into per-question answers using configurable numbering patterns.
5. For each segmented answer whose question number matches a real question
   *and* has a rubric defined, the backend calls `POST /evaluate-answer` on
   the AI service with the rubric and gets back marks, similarity scores,
   concept matches, a confidence breakdown, and generated feedback.
6. Results are persisted as `Evaluation` rows (one per question) and
   returned to the frontend.
7. If confidence is MEDIUM/LOW (or OCR confidence is low), the evaluation
   is flagged `NEEDS_REVIEW`; a teacher can approve or override it via
   `POST /api/evaluations/{id}/review` or `/override`, which records the
   original AI score, final score, reason, reviewer and timestamp
   (`evaluations.original_ai_marks`, `final_marks`, `override_reason`,
   `reviewed_by_user_id`, `reviewed_at`) for a full audit trail.

## Security

- Stateless JWT auth (`Authorization: Bearer <token>`), BCrypt password
  hashing, role-based method security (`@PreAuthorize`) for
  TEACHER/STUDENT/ADMIN.
- File uploads are validated by MIME type and size, stored under
  server-generated UUID filenames (no path traversal, no executable
  extensions accepted), see `FileStorageService`.
- A single `GlobalExceptionHandler` ensures no stack trace, SQL error, or
  internal exception message ever reaches the client - every response is a
  structured `ApiResponse` with a request ID for correlating with server
  logs.
- CORS origins are configured via `app.cors.allowed-origins`, not `*`, in
  the actual security filter chain (the AI service's own permissive CORS
  is fine since it's never exposed directly to browsers in production -
  the Java backend is the only public entry point).

## Scaling / extension notes

- The AI service is stateless and horizontally scalable behind a load
  balancer; `AiServiceClient` already retries transient connection
  failures.
- Swapping the LSA semantic layer for a real embedding model
  (`sentence-transformers`) is isolated to
  `ai-service/app/services/nlp.py::compute_similarities` - no other file
  needs to change, since the rest of the system only consumes a
  `semantic_similarity` float in `[0, 1]`.
- Multi-page answer sheets would mean adding an `answer_pages` table and
  looping the OCR step per page before segmentation - the segmentation
  logic already operates on arbitrary concatenated text.
