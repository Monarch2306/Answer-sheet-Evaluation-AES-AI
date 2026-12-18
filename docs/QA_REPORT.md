# QA / Verification Report — AES

## Scope
This pass targets the current AURELIA build across AI/CV, backend code, frontend source,
security/validation, error handling, research scripts, and deployment configuration.

## Executed successfully in this sandbox

| Test category | Result | Evidence |
|---|---|---|
| Python unit tests | PASS | 16/16 `pytest` tests |
| Python bytecode/compile check | PASS | `python -m compileall ai-service/app` |
| AI `/health` smoke test | PASS | HTTP 200 |
| AI `/config` smoke test | PASS | HTTP 200 |
| AI `/evaluate-answer` live test | PASS | HTTP 200, bounded marks and explanation returned |
| Full answer-sheet OCR pipeline | PASS | HTTP 200; bundled image produced 95.49 OCR confidence and 2 segmented answers |
| Frontend JS/JSX syntax validation | PASS | 21/21 files TypeScript-transpiled without syntax diagnostics |
| Research evaluation script | PASS | Synthetic 13-sample evaluation completed and JSON regenerated |
| Docker configuration inspection | PASS (static) | 4 services, health checks, SPA fallback, persistent volumes present |

## Environment-blocked checks

- **Backend Maven build/tests:** Maven is not installed and Spring dependencies are not resolved in this sandbox.
  Added JUnit/Mockito tests are therefore not honestly marked as executed. Run `mvn clean test`.
- **Frontend Vite production build:** local `node_modules` is incomplete (`vite` binary missing and npm offline cache
  lacks a required tarball). Run `npm ci && npm run build` in a network-enabled environment.
- **Docker Compose E2E:** Docker daemon is unavailable here. Run `docker compose build && docker compose up` on a machine
  with Docker.

## Bugs fixed in this pass

1. **Admin privilege escalation:** public registration could select `ADMIN`; backend now rejects admin self-registration and
   the UI no longer offers the Admin option.
2. **Evaluation failure rollback trap:** AI failures could leave an answer sheet stuck in `PROCESSING` because the enclosing
   transaction rolled back the `FAILED` state. Evaluation orchestration now persists `FAILED` state before rethrowing.
3. **Dashboard review-queue bug:** queue previously counted only `FAILED` answer sheets, not AI evaluations in `NEEDS_REVIEW`.
   Dashboard now derives the review count from evaluation status.
4. **Upload spoofing:** backend previously trusted the client MIME type. File storage now validates JPEG/PNG/WEBP magic bytes
   in addition to the MIME allow-list.
5. **Unsafe/stale PWA caching:** service worker could cache API GET responses, risking stale/private data. It now caches only
   same-origin application-shell resources and explicitly bypasses `/api/`.
6. **AI CORS wildcard + credentials:** removed wildcard CORS behavior when no origins are configured; origins are now opt-in.
7. **Input abuse limits:** Pydantic rubric, answer, and batch models now enforce positive/range/length limits and prevent
   `minRequiredConcepts` from exceeding available concepts.
8. **Auth localStorage crash:** malformed stored user JSON no longer crashes the React provider; corrupt auth state is cleared.
9. **Client upload UX:** browser-side type/10 MB checks were added while keeping server-side validation authoritative.
10. **False QA documentation:** build claims were corrected so the repository distinguishes executed tests from environment-blocked
    Maven/npm/Docker checks.

## Security checks performed

- JWT remains stateless and password hashing uses BCrypt.
- Upload filenames remain UUID-generated; client filenames are display-only.
- Path normalization/traversal guard remains enabled.
- Server-side upload size and MIME validation remains authoritative.
- Public registration cannot create ADMIN users.
- Generic backend errors do not expose stack traces to clients.
- Service worker no longer caches API data.

## Remaining release gates

A true claim of **zero defects cannot be proven by static inspection**. Before calling the system release-ready, run:

```bash
cd backend && mvn clean test
cd ../frontend && npm ci && npm run build
cd .. && docker compose build && docker compose up
```

Then perform browser E2E tests for register/login, exam creation, question/rubric setup, upload, OCR/evaluation, review/override,
analytics, logout, protected file access, invalid uploads, expired JWT, and cross-user authorization.
