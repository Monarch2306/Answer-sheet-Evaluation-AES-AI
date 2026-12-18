## Phase 9 and Phase 10 analytics APIs

Teacher/admin users with access to an exam can call `GET /api/analytics/exam/{examId}`. The response is derived from persisted answer sheets and evaluations and includes question average percentages, configurable difficulty classification, concept coverage, score bands, concept mastery, and rule-based insights. The hypothetical simulator in the frontend is client-side only and never writes evaluation data.

Admin-only endpoints are protected server-side with `ADMIN`: `GET /api/admin/dashboard`, `GET /api/admin/users`, `PATCH /api/admin/users/{id}/role`, `GET /api/admin/audit-logs`, and `GET /api/admin/system-health`. User responses never include password hashes. System health reports the live AI `/health` result, database query availability, storage writability, and safe environment metadata only.
# API Documentation

Base URL (local): `http://localhost:8080`. All responses are wrapped as:
```json
{ "success": true, "data": { ... }, "message": "optional", "timestamp": "..." }
```
Errors: `{ "success": false, "message": "...", "requestId": "...", "timestamp": "..." }`
with an appropriate HTTP status (400/401/403/404/413/503/500). No stack
traces are ever returned to the client.

Authenticated endpoints require `Authorization: Bearer <token>` from
`/api/auth/login` or `/register`.

## Auth
| Method | Path | Auth | Body |
|---|---|---|---|
| POST | `/api/auth/register` | none | `{ name, email, password, role: TEACHER|STUDENT|ADMIN }` |
| POST | `/api/auth/login` | none | `{ email, password }` |

Both return `{ token, userId, name, email, role }`.

## Exams
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/exams` | TEACHER/ADMIN | `{ title, subject, examDate? }` |
| GET | `/api/exams` | any | list all |
| GET | `/api/exams/{id}` | any | |

## Questions
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/questions` | TEACHER/ADMIN | `{ examId, questionNumber, text, maxMarks }` |
| GET | `/api/questions?examId=` | any | |

## Rubrics
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/rubrics` | TEACHER/ADMIN | `{ questionId, referenceAnswer, concepts: [{concept, weight, required, negative}], minRequiredConcepts?, weightSemantic?, weightConceptCoverage? }` |
| GET | `/api/rubrics?questionId=` | any | |

## Answer sheets
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/answer-sheets/upload?examId=` | STUDENT/TEACHER/ADMIN | multipart `file` field |
| GET | `/api/answer-sheets/{id}` | any | |
| GET | `/api/answer-sheets/{id}/file` | any | streams the original uploaded file |
| GET | `/api/answer-sheets?examId=` or `?studentId=` | any | |

After processing, answer-sheet responses also include `imageQualityScore`,
`imageBlurScore`, `imageBrightnessScore`, `imageContrastScore`,
`imageResolutionWidth`, `imageResolutionHeight`, `imageRotationDetected`,
and `imageQualityWarnings` when quality analysis is available.

## Evaluations
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/evaluations/{answerSheetId}` | TEACHER/ADMIN | triggers the full AI pipeline; returns one `EvaluationResponse` per matched, rubric-having question |
| GET | `/api/evaluations/{id}` | any | |
| GET | `/api/evaluations?answerSheetId=` | any | |
| POST | `/api/evaluations/{id}/review` | TEACHER/ADMIN | `{ action: APPROVE|REJECT, comment? }` |
| POST | `/api/evaluations/{id}/override` | TEACHER/ADMIN | `{ finalMarks, overrideReason, updatedFeedback? }` |
| GET | `/api/evaluations/{id}/copilot` | authorized reader | deterministic copilot summary derived from stored evaluation data |

`EvaluationResponse` fields include: `marksAwarded`, `maxMarks`,
`normalizedScore`, `tfidfSimilarity`, `semanticSimilarity`,
`conceptCoverage`, `matchedConcepts`/`missingConcepts`/`contradictedConcepts`
(arrays), `ocrConfidence`, `overallConfidence`, `confidenceLevel`
(HIGH/MEDIUM/LOW), `status` (AUTO_EVALUATED/NEEDS_REVIEW/REVIEWED),
`feedback`, and (once reviewed) `originalAiMarks`/`finalMarks`/
`overrideReason`/`reviewedByUserId`/`reviewedAt`.

## Analytics
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/analytics/student/{id}` | authorized student/admin | totals, average/highest/recent score, improvement, subject averages, weak/strong concepts, concept mastery, rule-based recommendations, progress over time |
| GET | `/api/analytics/class/{examId}` | authorized teacher/admin | mean/median/highest/lowest, manual review rate, avg confidence, question-wise stats, attempts, difficulty classification |
| GET | `/api/exams/{examId}/similar-answers` | authorized teacher/admin | on-demand potentially similar answer pairs; similarity does not prove plagiarism |
| POST | `/api/exams/similar-answers/{id}/dismiss` | authorized teacher/admin | persist dismissal notes |
| POST | `/api/exams/similar-answers/{id}/confirm` | authorized teacher/admin | persist manual confirmation notes |
| GET | `/api/exams/{examId}/consistency-flags` | authorized teacher/admin | potentially inconsistent scoring pairs; no automatic mark changes |
| POST | `/api/exams/consistency-flags/{id}/dismiss` | authorized teacher/admin | dismiss with review notes |
| POST | `/api/exams/consistency-flags/{id}/resolve` | authorized teacher/admin | resolve while keeping current scores |

## AI service (internal, called by the backend - not exposed to the browser in production)
| Method | Path | Notes |
|---|---|---|
| GET | `/health` | liveness |
| GET | `/config` | current tunable weights/thresholds |
| POST | `/ocr` | multipart `file` -> `OcrResult` |
| POST | `/process-answer-sheet` | multipart `file` (+ optional `expectedQuestions` JSON array) -> OCR + segmentation |
| POST | `/evaluate-answer` | JSON `EvaluateAnswerRequest` -> `EvaluationResult` |
| POST | `/evaluate-batch` | JSON `{ items: EvaluateAnswerRequest[] }` -> batched results |

Live interactive docs: `/swagger-ui.html` (backend), `/docs` (AI service,
FastAPI's built-in Swagger UI).
