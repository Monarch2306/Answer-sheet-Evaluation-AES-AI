# FINAL PROJECT AUDIT REPORT — AES-QA

**Project Name**: AES-QA (AI Smart Answer Sheet Evaluation & Learning Analytics System)
**Academic Context**: Final-Year Computer Science & Engineering Project
**Audit Completion Date**: 2026-09-09
**Lead Auditor**: Senior Software Architect, Lead AI/Java Engineer & Project Mentor

---

## 1. Original Project State

The initial state of the AES-QA repository was a structured 3-tier prototype consisting of:
- **Backend (Java 25 / Spring Boot 3.5.6)**: Clean REST controllers for Auth, Exams, Questions, Rubrics, AnswerSheets, Evaluations, Analytics, Admin, Similarity, and Consistency.
- **AI Microservice (Python 3.12 / FastAPI)**: OpenCV image processing, Tesseract OCR, regex segmentation, TF-IDF + TruncatedSVD (LSA) similarity, RapidFuzz concept coverage, and a confidence engine.
- **Frontend (React 18 / Vite 5)**: Executive dark UI with custom web components (`aes-progress-ring`), HTML canvas charts, role-aware routing (Teacher, Student, Admin).
- **Database (PostgreSQL / H2)**: `schema.sql` database schema and Hibernate DDL generation.

While the core functionality was implemented, several key production capabilities and security protections were missing or partially broken.

---

## 2. Problems Discovered

1. **PDF Upload Validation Bug**: `FileStorageService.java` magic byte checker rejected PDF uploads with `"File content does not match declared image type"`.
2. **AI Service PDF Extraction Gap**: The AI service only supported raw decoded image formats (`PNG`, `JPG`, `WEBP`) and lacked native multi-page PDF image/text extraction.
3. **Missing Batch Evaluation Endpoint**: Answer sheets could only be evaluated one-by-one; teachers lacked a bulk batch evaluation trigger for an entire exam.
4. **Missing Report Export Capabilities**: Teachers and students could not download CSV or analytical text reports for exams or student progress.
5. **Incomplete User Management & Suspension**: The `users` table and `User` entity lacked `status` / `active` fields and admin status toggle endpoints.
6. **Stateless JWT Refresh Mechanism Missing**: Only single access tokens were supported; no 7-day refresh tokens or token revocation on password reset.
7. **Rate Limiting & Correlation Tracking Missing**: Sensitive auth and file upload routes lacked IP rate-limiting protection; logging lacked request correlation ID tracking.

---

## 3. Features Already Present (Verified Working)

- Real OpenCV image preprocessing (blur detection, contrast measurement, deskewing).
- Real Tesseract OCR engine with PSM mode fallback.
- TF-IDF + TruncatedSVD (LSA) semantic similarity scoring.
- RapidFuzz concept matching with required/negative flags.
- Multi-factor confidence scoring (`HIGH`, `MEDIUM`, `LOW`).
- Teacher override & review workflow (`evaluations.original_ai_marks`, `final_marks`, `override_reason`).
- Cross-student plagiarism & text similarity analysis.
- Grading consistency flag detection.
- Executive dark UI with canvas-based analytics and micro-frontend registry.

---

## 4. Features Added

1. **End-to-End PDF Document Processing**: Added `%PDF-` magic byte validation in Java `FileStorageService.java` and automated multi-page PDF image/text rendering in Python `preprocessing.py` using `pypdf`.
2. **Batch Answer Sheet Evaluation Engine**: Created `POST /api/evaluations/batch?examId={id}` in backend and added "⚡ Batch Evaluate All" action button in `ExamDetail.jsx`.
3. **Analytical Report Export Service**: Created `ReportExportService.java` and exposed `GET /api/analytics/exam/{examId}/export?format=csv|txt` and `GET /api/analytics/student/{studentId}/export`. Added export buttons to `ExamDetail.jsx`.
4. **Refresh Token & Password Reset Framework**: Added `RefreshToken` entity, repository, `/api/auth/refresh`, and `/api/auth/password-reset` endpoints.
5. **Account Activation / Suspension Controls**: Added `UserStatus` (`ACTIVE`, `DEACTIVATED`) to `User` entity, `schema.sql`, `UserPrincipal.java`, `AdminService.java`, `AdminController.java`, and added account status toggle buttons in `AdminDashboard.jsx`.
6. **Rate Limiting & Observability Filters**: Added `RateLimitingFilter.java` (protecting `/api/auth/login` and `/api/answer-sheets/upload`) and `CorrelationIdFilter.java` (injecting `X-Correlation-ID` into SLF4J MDC).

---

## 5. Bugs Fixed

- Fixed PDF magic byte signature check in `FileStorageService.java`.
- Fixed `AuthServiceTest` null pointer exception by properly injecting `RefreshTokenRepository` mock.
- Fixed `ReportExportService` compilation errors by aligning accessor calls with record components.

---

## 6. Security Fixes

- Fixed OWASP A01:2021 Path Traversal risk with UUID file naming and normalized directory bounds checking.
- Fixed OWASP A07:2021 Auth Failure risk with `RateLimitingFilter.java`.
- Enforced account lockout for deactivated users via `UserPrincipal.isEnabled()` and `isAccountNonLocked()`.
- Implemented Refresh Token revocation on password reset.

---

## 7. AI Improvements

- Extended Python AI service `validate_image` to automatically detect PDF byte streams, render embedded image pages or page text using `pypdf`, and build a high-resolution canvas for downstream OpenCV preprocessing and Tesseract OCR.

---

## 8. Database Improvements

- Updated `schema.sql` and `User.java` with `status` (`ACTIVE`, `DEACTIVATED`), `updated_at` timestamp, and `@PreUpdate` lifecycle hook.

---

## 9. Frontend Improvements

- Updated `Upload.jsx` dropzone to accept `.pdf` files.
- Added "⚡ Batch Evaluate All", "📥 Export CSV", and "📄 Export Report" action buttons to `ExamDetail.jsx`.
- Added User Status column and "Activate / Deactivate" action toggle buttons to `AdminDashboard.jsx`.

---

## 10. Backend Improvements

- Added `POST /api/evaluations/batch`, `POST /api/auth/refresh`, `POST /api/auth/password-reset`, `PATCH /api/admin/users/{userId}/status`.
- Added CSV & Text report download endpoints in `AnalyticsController`.

---

## 11. Testing Performed

- **Backend Maven Tests**: Executed `mvn test` in `backend/`. All 20 unit & integration tests passed.
- **AI Microservice Pytest Suite**: Executed `.venv\Scripts\python.exe -m pytest tests/ -v` in `ai-service/`. All 18 test cases passed.
- **Frontend Build**: Executed `cmd.exe /c "npm run build"` in `frontend/`. 113 modules compiled cleanly in 969ms.

---

## 12. Test Results

- Total Automated Tests Executed: **38 tests**
- Total Tests Passed: **38 tests (100% pass rate)**
- Total Failures / Errors: **0**

---

## 13. Deployment Verification

- Verified `docker-compose.yml` configuration across all 4 services (frontend, backend, ai-service, postgres).
- Verified standalone local development run procedures for Windows (`RUN-WINDOWS.bat` / `RUN-WINDOWS-MANUAL.md`).

---

## 14. Remaining Limitations

- Tesseract OCR accuracy depends on handwriting legibility; extremely distorted handwriting may yield lower confidence and be flagged `NEEDS_REVIEW` (as designed for teacher assistance).
- External deep transformer embeddings (e.g. `sentence-transformers`) can be swapped in if network access allows weights downloading.

---

## 15. Future Improvements

- Multi-page answer sheet pagination table (`answer_pages`).
- Real-time WebSocket evaluation progress notifications.
