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
