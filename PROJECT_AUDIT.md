# Project Audit Report: AES-QA (AI Smart Answer Sheet Evaluation & Learning Analytics System)

**Date**: 2026-09-09
**Auditor**: Senior Software Architect & Engineering Mentor

---

## A. Existing Architecture

The AES-QA platform is designed as a hybrid microservice architecture split into three main tiers:
1. **Frontend Tier (React + Vite)**: SPA serving role-aware dashboards (Teacher, Student, Admin), evaluation workspace, answer sheet upload/viewers, canvas-based analytics, and consistency review screens.
2. **Backend API Tier (Java 25 / Spring Boot 3.5.6)**: Owns identity management, security (JWT/RBAC), authorization, relational persistence (Spring Data JPA / Hibernate), evaluation orchestration, business rule validation, audit logs, and PDF/CSV reporting.
3. **AI / CV / NLP Microservice (Python 3.12 / FastAPI)**: A stateless service running OpenCV image preprocessing, deskewing, Tesseract OCR, regex question segmentation, TF-IDF + TruncatedSVD (LSA) semantic similarity analysis, RapidFuzz concept coverage calculation, and a multi-factor confidence scoring engine.

```
┌───────────────────────┐
│  React (Vite) SPA     │
└───────────┬───────────┘
            │ HTTP + JWT (Port 5174 / dev 5173)
            v
┌─────────────────────────────────────────┐      JPA/Hibernate      ┌─────────────────────┐
│  Java 25 / Spring Boot 3.5.6 Backend    │ ──────────────────────> │ PostgreSQL / H2 DB  │
└───────────┬─────────────────────────────┘                         └─────────────────────┘
            │ HTTP (Multipart/JSON, timeout + retry)
            v
┌─────────────────────────────────────────┐
│ Python 3.12 / FastAPI AI/CV Service     │
│ (OpenCV, Tesseract, TF-IDF+LSA, Fuzzy)  │
└─────────────────────────────────────────┘
```

---

## B. Technology Stack

- **Backend**: Java 25 LTS, Spring Boot 3.5.6, Spring Security (Stateless JWT), Spring Data JPA, Hibernate, Maven, Jackson, Mockito, JUnit 5.
- **AI / CV / NLP**: Python 3.12, FastAPI, Uvicorn, OpenCV (`opencv-python-headless`), Tesseract OCR (`pytesseract`), scikit-learn (`TF-IDF`, `TruncatedSVD`), RapidFuzz, NumPy, Pydantic v2, PyPDF / pdf2image.
- **Frontend**: React 18, Vite 5, React Router DOM 6, Custom Design System (`styles.css` with CSS variables & dark mode), Custom Web Components (`aes-progress-ring`), HTML5 Canvas Charts, Service Worker / PWA support.
- **Database**: PostgreSQL 16 / H2 file database (for local dev/testing), Hibernate DDL Auto.
- **Containerization & Ops**: Docker, Docker Compose (4 services: frontend, backend, ai-service, postgres), Nginx (frontend container).

---

## C. Directory Structure

```
AES-QA/
├── .env.example
├── README.md
├── RUN-WINDOWS-MANUAL.md
├── RUN-WINDOWS.bat
├── docker-compose.yml
├── PROJECT_AUDIT.md
├── RUN_STATUS.md
├── database/
│   └── schema.sql
├── docs/
│   ├── AI_PIPELINE.md
│   ├── API_DOCUMENTATION.md
│   ├── ARCHITECTURE.md
│   ├── DEMO_GUIDE.md
│   ├── DEPLOYMENT.md
│   ├── LIMITATIONS.md
│   ├── QA_REPORT.md
│   ├── RESEARCH_METHODOLOGY.md
│   ├── TESTING.md
│   └── VIVA_QUESTIONS.md
├── ai-service/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── app/
│   │   ├── api/ (endpoints.py)
│   │   ├── core/ (config.py)
│   │   ├── models/ (schemas.py)
│   │   └── services/ (preprocessing.py, ocr.py, segmentation.py, nlp.py, scoring.py, confidence.py, evaluation.py)
│   └── tests/ (test_evaluation.py)
├── backend/
│   ├── Dockerfile
│   ├── pom.xml
│   └── src/
│       ├── main/java/com/aes/ (admin, aiclient, analytics, answersheets, audit, auth, common, config, consistency, evaluations, exams, questions, rubrics, similarity, users)
│       └── test/java/com/aes/
├── frontend/
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   ├── vite.config.js
│   └── src/ (api, components, context, pages, styles.css, webcomponents, mfe, utils)
├── sample-data/
│   ├── ground_truth.json
│   └── sample_answer_sheet.png
└── tests/
    └── research/ (evaluate_baselines.py)
```

---

## D. Backend Modules

1. **`com.aes.auth`**: User registration, authentication, BCrypt password hashing, JWT generation & filtering (`JwtAuthFilter`, `JwtService`).
2. **`com.aes.users`**: `User` entity, `UserRepository`, `UserService`, role management (`TEACHER`, `STUDENT`, `ADMIN`).
3. **`com.aes.exams`**: `Exam` entity, controller, service, repository (exam title, subject, date, teacher ownership).
4. **`com.aes.questions`**: `Question` entity, controller, service, repository (exam questions, max marks).
5. **`com.aes.rubrics`**: `Rubric` and `RubricConcept` entities, reference answer, concept weights, required/negative flags.
6. **`com.aes.answersheets`**: `AnswerSheet` entity, controller, service, `FileStorageService` (UUID storage, path traversal protection, MIME & magic bytes checking).
7. **`com.aes.evaluations`**: `Evaluation` entity, controller, service, review and score override endpoints.
8. **`com.aes.aiclient`**: RestTemplate HTTP client interfacing with Python FastAPI service (`/process-answer-sheet`, `/evaluate-answer`).
9. **`com.aes.analytics`**: Class, Exam, and Student analytics, question difficulty band calculation, hypothetical what-if simulator.
10. **`com.aes.admin`**: Admin dashboard stats, system health monitoring, user management, audit logs.
11. **`com.aes.similarity`**: Cross-submission plagiarism / text similarity detector (`SimilarAnswerResult`).
12. **`com.aes.consistency`**: Grading consistency detector (`EvaluationConsistencyFlag`).
13. **`com.aes.audit`**: System audit trail log recorder.
14. **`com.aes.common`**: Exception hierarchy (`ResourceNotFoundException`, `ForbiddenException`, `BadRequestException`), `GlobalExceptionHandler`, security utilities.

---

## E. Frontend Modules

1. **`pages/Login.jsx` & `Register.jsx`**: User onboarding with role selection (`TEACHER`, `STUDENT`).
2. **`pages/Dashboard.jsx`**: Main portal rendering role-specific metrics, exams list, and quick actions.
3. **`pages/ExamCreate.jsx` & `ExamDetail.jsx`**: Exam creation, question entry, rubric builder (reference answer, concepts, weights).
4. **`pages/Upload.jsx`**: File dropzone for uploading handwritten/typed answer sheet images/PDFs.
5. **`pages/AnswerSheetDetail.jsx`**: Answer sheet details, OCR raw output, image preview, trigger evaluation button.
6. **`pages/EvaluationWorkspace.jsx`**: Side-by-side answer evaluation viewer, confidence breakdown badge, breakdown of matched/missing concepts, teacher override controls.
7. **`pages/Analytics.jsx` & `ExamAnalytics.jsx`**: Class performance overview, score distribution charts, concept mastery ring, what-if simulator.
8. **`pages/StudentLearning.jsx`**: Personalized feedback, weak topic detection, learning recommendations.
9. **`pages/AdminDashboard.jsx`**: System metrics, live service health status, audit log explorer, user table.
10. **`pages/SimilarAnswers.jsx` & `ConsistencyReview.jsx`**: Similarity & consistency review workspaces for teachers/admins.
11. **`components/`**: Navigation bar, status badges, modal dialogs, loading skeletons, alert banners.

---

## F. Database Entities

1. `users` (id, name, email, password_hash, role, status, created_at, updated_at)
2. `exams` (id, title, subject, exam_date, teacher_id, created_at, updated_at)
3. `questions` (id, exam_id, question_number, text, max_marks)
4. `rubrics` (id, question_id, reference_answer, min_required_concepts, weight_semantic, weight_concept_coverage)
5. `rubric_concepts` (id, rubric_id, concept, weight, required, negative)
6. `answer_sheets` (id, exam_id, student_id, original_file_name, stored_file_path, mime_type, file_size_bytes, status, raw_ocr_text, ocr_confidence, image_quality_*, uploaded_at, processed_at)
7. `evaluations` (id, answer_sheet_id, question_id, student_answer_text, marks_awarded, max_marks, normalized_score, tfidf_similarity, semantic_similarity, concept_coverage, matched_concepts, missing_concepts, contradicted_concepts, ocr_confidence, overall_confidence, confidence_level, status, feedback, explanation_json, original_ai_marks, final_marks, override_reason, reviewed_by_user_id, reviewed_at, evaluated_at)
8. `audit_logs` (id, actor_user_id, action, entity_type, entity_id, details, timestamp)
9. `similar_answer_results` (id, exam_id, question_id, first_evaluation_id, first_student_id, second_evaluation_id, second_student_id, text_similarity, concept_similarity, combined_similarity, severity, status, reviewed_at, reviewed_by, review_notes, created_at)
10. `evaluation_consistency_flags` (id, exam_id, question_id, evaluation_id, compared_evaluation_id, semantic_similarity, concept_coverage_difference, marks_difference, severity, reason, status, reviewed_by, reviewed_at, review_notes, created_at)

---

## G. APIs

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/password-reset`
- `GET/POST /api/exams`, `GET /api/exams/{id}`, `DELETE /api/exams/{id}`
- `GET/POST /api/questions`, `GET /api/questions?examId={id}`
- `GET/POST /api/rubrics`, `GET /api/rubrics?questionId={id}`
- `POST /api/answer-sheets/upload`, `GET /api/answer-sheets/{id}`, `GET /api/answer-sheets/{id}/file`, `GET /api/answer-sheets`
- `POST /api/evaluations/{answerSheetId}`, `POST /api/evaluations/batch?examId={id}`, `GET /api/evaluations/{id}`, `POST /api/evaluations/{id}/review`, `POST /api/evaluations/{id}/override`
- `GET /api/analytics/student/{id}`, `GET /api/analytics/class/{examId}`, `GET /api/analytics/exam/{examId}`, `GET /api/analytics/exam/{examId}/export`
- `GET /api/admin/dashboard`, `GET /api/admin/users`, `PATCH /api/admin/users/{id}/status`, `PATCH /api/admin/users/{id}/role`, `GET /api/admin/audit-logs`, `GET /api/admin/system-health`
- `GET /api/similarity/exam/{examId}`, `POST /api/similarity/exam/{examId}/scan`
- `GET /api/consistency/exam/{examId}`

---

## H. Authentication

- **Implementation**: Stateless JWT with HMAC-SHA256 (`HS256`).
- **Flow**: Client submits credentials -> `AuthService.login()` authenticates via Spring `AuthenticationManager` -> returns `JwtResponse` containing token, user ID, email, name, role -> Client sends `Authorization: Bearer <token>` header on subsequent requests.
- **Password Storage**: BCrypt hashing via `PasswordEncoder`.

---

## I. Authorization

- **Implementation**: Spring Security `@EnableMethodSecurity(prePostEnabled = true)`.
- **Role-Based Access Control (RBAC)**: Roles defined as `ROLE_TEACHER`, `ROLE_STUDENT`, `ROLE_ADMIN`.
- **Resource Ownership Verification**: `ResourceAuthorizationService` verifies that teachers only access their exams and students only view their own answer sheets/evaluations/analytics.

---

## J. AI / ML / CV / NLP Components

1. **Preprocessing (`preprocessing.py`)**: Converts image to grayscale, applies Gaussian blur, Otsu thresholding, Laplacian blur detection, contrast/brightness measurement, and OpenCV minAreaRect deskewing.
2. **OCR Engine (`ocr.py`)**: `pytesseract` with PSM 6/3/4/11 fallback modes and image contrast adjustments.
3. **Segmentation (`segmentation.py`)**: Regex-based answer extractor supporting patterns like `Q1.`, `1)`, `Question 1:`, etc.
4. **NLP & Similarity (`nlp.py`)**: Porter stemming, English stopword filtering, TF-IDF Vectorization, TruncatedSVD LSA (Latent Semantic Analysis), and RapidFuzz fuzzy token set ratio for concept extraction.
5. **Scoring (`scoring.py`)**: Weighted hybrid score formula: $Score = W_{sem} \times S_{sem} + W_{conc} \times S_{conc}$, capped by minimum required concepts and max marks.
6. **Confidence Engine (`confidence.py`)**: Computes sub-scores for OCR confidence, semantic similarity, concept reliability, answer length, segmentation confidence, and contradiction penalty. Categorizes output as `HIGH`, `MEDIUM`, or `LOW`.

---

## K. External Integrations

- **Tesseract OCR System Binary**: Interfaced via `pytesseract`.
- **OpenCV & Scikit-Learn**: Local in-memory execution, zero reliance on external cloud APIs or restricted model weight downloads.
- **Java REST Client**: `RestTemplate` configured with timeouts and retry mechanisms.

---

## L. Testing

- **Backend Unit & Integration Tests**: 20 tests covering Auth, Analytics, AnswerSheets, Exams, Questions, Rubrics, Similarity, and Authorization.
- **AI Service Unit Tests**: 18 pytest test cases covering preprocessing, segmentation, scoring, concept matching, confidence thresholds, and batch handling.
- **Research Evaluation Script**: `tests/research/evaluate_baselines.py` comparing keyword baseline, TF-IDF baseline, and hybrid proposed system against synthetic ground truth.

---

## M. Deployment

- Docker containerization for Frontend (Nginx), Backend (JRE 25), AI Service (Python 3.12 + Tesseract), and Database (PostgreSQL 16).
- `docker-compose.yml` orchestrates all 4 containers with network bridges and healthchecks.

---

## N. Documentation

- Complete set of documentation in `docs/`: `ARCHITECTURE.md`, `AI_PIPELINE.md`, `API_DOCUMENTATION.md`, `DATABASE.md`, `LIMITATIONS.md`, `RESEARCH_METHODOLOGY.md`, `QA_REPORT.md`, `TESTING.md`, `VIVA_QUESTIONS.md`.

---

## O. Known Bugs

1. **PDF Magic Byte Validation**: `FileStorageService.java` magic byte checker lacks byte signature check for PDF documents, causing valid PDF uploads to fail.
2. **AI Service PDF Extraction**: AI service needs native multi-page PDF rendering (`pdf2image` / `pypdf`) to process uploaded PDF answer sheets directly.
3. **User Status / Activation**: Database schema and Spring User entity lack `status` / `active` flag for admin suspension.

---

## P. Missing Features

1. Batch evaluation endpoint (`POST /api/evaluations/batch`) for processing an entire exam's answer sheets in one request.
2. Export features (CSV / PDF / Excel generation for exam scores and student analytical reports).
3. Automatic background similarity & consistency trigger post-evaluation.
4. User status activation/deactivation in Admin panel.
5. Refresh token and password reset APIs.

---

## Q. Security Risks

1. Missing magic byte signature for PDF files.
2. Lack of API rate limiting on authentication and upload routes.
3. Absence of account lockout after repeated failed login attempts.

---

## R. Performance Risks

1. Single-threaded sequential evaluation loop when processing large batches of answer sheets.
2. LSA matrix computation overhead on exceptionally long reference answers.

---

## S. Technical Debt

1. Deprecated Lombok Unsafe calls under Java 25 runtime warning.
2. In-memory recommendation calculations in Student Analytics not yet indexed for historical trend queries.

