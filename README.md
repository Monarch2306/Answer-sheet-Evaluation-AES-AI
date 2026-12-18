# Answer Evaluation (Docker Deployment)

A Docker-only deployment of the AURELIA AES-QA platform. No local runtimes (Node.js, Java, Python, PostgreSQL) are required — everything runs inside containers.

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) (with Docker Compose v2)

## Quick Start

1. **Configure environment variables:**
   ```bash
   cp .env.example .env
   # Edit .env with your preferred values (DB credentials, JWT secret, etc.)
   ```

2. **Build and start all services:**
   ```bash
   docker compose up --build
   ```

3. **Access the application:**
   - **Frontend:** [http://localhost](http://localhost)
   - **Backend API:** [http://localhost:8080](http://localhost:8080)
   - **AI Service:** [http://localhost:8001](http://localhost:8001)

## Services

| Service       | Description                        | Internal Port | External Port |
|---------------|------------------------------------|---------------|---------------|
| `postgres`    | PostgreSQL 16 database             | 5432          | 5433          |
| `db-migrate`  | One-shot DB migration runner       | —             | —             |
| `ai-service`  | Python/FastAPI AI evaluation engine | 8001          | 8001          |
| `backend`     | Spring Boot REST API               | 8080          | 8080          |
| `frontend`    | React app served via Nginx         | 80            | 80            |

## Useful Commands

```bash
# Start in background
docker compose up --build -d

# View logs
docker compose logs -f

# Stop all services
docker compose down

# Stop and remove all data (volumes)
docker compose down -v
```

# Windows manual run

Recommended: Docker Desktop + `RUN-WINDOWS.bat`.

Without Docker, open 3 terminals:

## Terminal 1 - AI/CV
cd ai-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8001

Tesseract OCR must be installed and available as `tesseract` in PATH.

## Terminal 2 - Java backend
cd backend
mvn spring-boot:run

The default local profile uses file-based H2, so PostgreSQL is not required for this mode.

## Terminal 3 - React
cd frontend
npm ci
npm run dev

Open http://localhost:5173

## Real demo flow
1. Register as Teacher.
2. Create an exam.
3. Add at least one question.
4. Add a rubric: model answer + concepts.
5. Upload `sample-data/sample_answer_sheet.png`.
6. Open the uploaded sheet.
7. Click `Run AI evaluation`.
8. Wait for OCR + segmentation + scoring.
9. Review marks, concepts, confidence and feedback.
10. Approve or override marks.
11. Open Analytics.

A rubric is required for a question to receive automatic marks.

# Deployment

## Local (development)
See root README "Running it - Option B". H2 file DB by default for the
backend, no Postgres needed.

## Docker Compose (single-host)
```bash
cp .env.example .env
docker compose up --build
```
Services: `postgres`, `ai-service`, `backend` (waits for both healthchecks
via `depends_on: condition: service_healthy`), `frontend` (nginx serving
the Vite build, waits for `backend`).

**Not smoke-tested end-to-end in the build sandbox** (no Docker daemon
available there) - see `docs/LIMITATIONS.md`. Review the Dockerfiles
before a real deployment.

## Production hardening checklist (not all implemented - a checklist for you)
- [ ] Replace the default `JWT_SECRET` with a real random 256-bit secret
      (never commit it); rotate periodically.
- [ ] Set `CORS_ALLOWED_ORIGINS` to your real frontend domain(s) only.
- [ ] Put the AI service behind an internal network / service mesh - it
      should never be directly reachable from the public internet, only
      from the Java backend.
- [ ] Move uploaded files to object storage (S3-compatible) instead of a
      local volume if running multiple backend replicas.
- [ ] Add rate limiting in front of `/api/auth/login` and
      `/api/answer-sheets/upload`.
- [ ] Turn on TLS termination (reverse proxy / load balancer).
- [ ] Set `spring.jpa.hibernate.ddl-auto=validate` (not `update`) once the
      schema is stable, and manage migrations with Flyway/Liquibase
      instead.
- [ ] Calibrate confidence thresholds and hybrid scoring weights against
      real, teacher-marked data before trusting `AUTO_EVALUATED` results
      (see `docs/RESEARCH_METHODOLOGY.md`).
- [ ] Add structured log shipping (the request-ID-tagged logs in both
      services are ready to feed into an aggregator).
- [ ] Horizontally scale `ai-service` behind a load balancer if OCR
      throughput becomes a bottleneck; it's stateless by design.
