# AES-QA System Run Status Report

**Date**: 2026-09-09
**Environment**: Windows 11 / Java 25 LTS / Python 3.12.6 / Node.js v20+ / PostgreSQL 16

---

| Component | Status | Error | Root Cause | Fix Required |
|---|---|---|---|---|
| **Backend Build (Maven)** | WORKING | None | N/A | Clean Maven compilation & test run verified (20/20 unit/integration tests passed). |
| **Backend Unit & Integration Tests** | WORKING | None | N/A | Auth, Exams, Questions, Rubrics, AnswerSheets, Analytics, Similarity tests pass. |
| **AI Microservice (Pytest)** | WORKING | None | N/A | 18/18 pytest test cases passed in `.venv` environment. |
| **Frontend Build (Vite/React)** | WORKING | None | N/A | Vite production bundle built successfully without compilation errors. |
| **Database Schema & JPA Mapping** | WORKING | None | N/A | Schema file `database/schema.sql` and Hibernate DDL generation active. |
| **PDF File Storage Validation** | PARTIALLY WORKING | `File content does not match declared image type` | `validateMagicBytes()` in `FileStorageService.java` missing `%PDF-` signature check. | Add `%PDF-` magic byte signature checking in `FileStorageService.java`. |
| **AI Service PDF Extraction** | PARTIALLY WORKING | Unsupported format error on PDF input | AI service image loader expected raw image bytes. | Add PyPDF/pdf2image conversion to render PDF pages into images before OCR processing. |
| **Batch Answer Sheet Evaluation** | MISSING | N/A | No batch endpoint exposed for exam evaluation. | Implement `POST /api/evaluations/batch?examId={id}` in backend and AI client. |
| **CSV/PDF Export Reports** | MISSING | N/A | Missing report generator service for teachers/students. | Implement CSV and printable PDF report export endpoints in backend. |
| **User Activation/Deactivation** | PARTIALLY WORKING | Admin status toggle endpoint missing in backend | `users` entity lacked `status` field. | Add `status` field to `User` entity and backend toggle endpoint. |
| **API Rate Limiting** | MISSING | N/A | No rate limiting filter configured for auth/upload routes. | Add memory-efficient rate limiting filter for sensitive endpoints. |
| **Refresh Token & Password Reset** | MISSING | N/A | Only single-access JWT authentication present. | Add refresh token generation and password reset workflows. |

---

### Verification Summary Evidence

- **AI Service Test Output**:
  `18 passed, 23 warnings in 23.07s`
- **Backend Test Output**:
  `Tests run: 20, Failures: 0, Errors: 0, Skipped: 0 | BUILD SUCCESS`
- **Frontend Build Output**:
  `dist/assets/index-Cy4s0NHj.js 283.15 kB │ built in 3.98s`
