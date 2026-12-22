## [Release] v2.0.0 – unreleased

Major release that moves the database from MongoDB 6 to **MongoDB 8.0**.
MongoDB 6.0 reached end of life on 2025-07-31 and no longer receives security
fixes. The app itself is unchanged since v1.8.0.

**Operator action required.** An existing 1.x database cannot be opened by
MongoDB 8.0 directly: it has to pass through MongoDB 7.0 first. Simply
re-running `deployment.sh` on a 1.x instance leaves the database container
unable to start. Follow
[Upgrading from 1.x to 2.0](INSTALLATION.md#upgrading-from-1x-to-20-mongodb-6--8)
in `INSTALLATION.md` *before* deploying this release. New installations need no
extra steps.

Versions: frontend `1.8.0 → 2.0.0`, backend `1.2.0`, models `1.1.0`,
MongoDB `6 → 8.0`.

### Highlights

- **Deployment & Infrastructure**
  - The database image is pinned to the `mongo:8.0` series instead of a
    floating major tag, so a future MongoDB major version is never pulled
    implicitly.
  - New upgrade guide for existing instances: snapshots before each step, a
    reversible image switch, the feature compatibility version raised only
    after testing, and a way back from every stage.

- **Documentation**
  - `INSTALLATION.md` now says that updates via `deployment.sh` hold within a
    major version, and points to `NEWS.md` before a major upgrade.
  - The logical-dump example in the migration appendix dumps to a file inside
    the container; redirecting `docker compose exec -T … mongodump` from an
    interactive shell can hang without writing anything.
  - The host now needs Node.js 22 or newer for `deployment.sh` (Node 20 is end
    of life). The containers are unaffected.

---

## [Release] v1.8.0 – 2026-12-22

Security release. It closes a file-read hole in the backend, makes the backend
verify the tokens it is handed, binds the OIDC login to the browser that
started it, and moves the containers to Node 24 LTS. **All operators should
update.** No config change is required; rotating `JWT_SECRET` is recommended,
because tokens could be forged before this release (see below). Rotating it
logs out temporary (anonymous) users.

Versions: frontend `1.7.2 → 1.8.0`, backend `1.1.0 → 1.2.0`, models `1.1.0`.

### Highlights

- **Security**
  - `GET /download/:name` and the quiz import accepted file names containing
    encoded `../` sequences, so arbitrary files in the backend container could
    be read, including its environment with all secrets. Both now accept only
    the names the backend itself generates, and uploaded files can no longer be
    fetched via `/download`.
  - Bearer tokens (HTTP and WebSocket) were decoded without checking the
    signature, so a forged token could impersonate any user. ID tokens are now
    verified against the OIDC provider's keys (issuer, audience, asymmetric
    algorithms only), temporary-account tokens against `JWT_SECRET`.
  - `/upload` and `/download` now require a valid session (`Authorization:
    Bearer`); the frontend sends it automatically.
  - The OIDC login now uses `state` and `nonce`, kept in a short-lived signed
    cookie, so a login started elsewhere can no longer be completed in a
    victim's browser (login CSRF).
  - Quiz text in the statistics PDF export is HTML-escaped, and wkhtmltopdf
    runs with JavaScript and local file access disabled. Before, a question
    could make the PDF renderer fetch internal URLs or local files.
  - The upload filter no longer accepts files it has rejected; multer
    `2.5.0` and ws `8.23` fix denial-of-service advisories.

- **Deployment & Infrastructure**
  - Containers run on Node 24 LTS (Node 20 reached end of life on
    2026-04-30). The backend image stays on Debian bookworm, because Debian
    trixie no longer ships wkhtmltopdf.
  - Caddy no longer advertises HTTP/3. The stack never published UDP 443, so
    browsers that cached the advertisement could get stuck on a blank page for
    up to 30 days.
  - Caddy now writes an access log (without client IPs) to
    `docker compose logs caddy`, with the same log-size cap as the other
    services.

- **Frontend**
  - Clicking the logo in the header no longer crashes the page (React error
    #300); hook order is now enforced by `react-hooks/rules-of-hooks`.

---

## [Release] v1.7.2 – 2026-08-26

Patch release fixing a client-side crash in running quizzes: advancing from a
question with more options to one with fewer could throw a full-page error
("undefined is not an object (question.answers[i].correct)"). Students could
dismiss and refresh to continue; no data was affected. No operator action —
frontend-only change, deploy stack and config unchanged since v1.7.1.

Versions: frontend `1.7.1 → 1.7.2`, backend `1.1.0`, models `1.1.0`.

### Highlights

- **Quiz reliability**
  - Fixed a render crash when advancing to a question with fewer answer options
    than the previous one. Stale local selection state (sized to the previous
    question) briefly outlived the question change and was indexed out of bounds.
  - The answer-correctness check now ignores a selection that doesn't match the
    current question's option count, and per-question state is reset in step with
    the question during render — without reintroducing the earlier double-submit
    regression.

## [Release] v1.7.1 – 2026-08-20

Patch release fixing a quiz-answer race: an answer selected during the brief
run-(re)initialisation window could be silently dropped. No operator action —
frontend-only change, deploy stack and config unchanged since v1.7.0.

Versions: frontend `1.7.0 → 1.7.1`, backend `1.1.0`, models `1.1.0`.

### Highlights

- **Quiz reliability**
  - Fixed answers being silently discarded when selected before the quiz run
    finished initialising (e.g. during a startup WebSocket reconnect, when the
    `GetRun` re-fetch stalls on the actor ask-timeout). Such answers are now
    buffered and replayed once the run and its questions are ready, instead of
    being no-oped
  - The student answer UI is now gated on the run being present, so a question
    can't be answered before its run exists; teacher tabs still render normally
    while editing

- **Testing**
  - Added a `CurrentQuizActor` unit test covering the buffer-and-replay path

---

## [Release] v1.7.0 – 2026-08-14

Quiz-reliability hardening, a deployment-stack move to **Caddy**, tighter session
handling, the first real automated test suites, and a bilingual user guide. No
breaking change to the app's own behaviour — but **operators must re-read the deploy
docs**: the reverse proxy is now Caddy and the backend/frontend no longer expose
public ports.

Versions: frontend `1.6.6 → 1.7.0`, backend `1.0.5 → 1.1.0`, models `1.1.0`.

### Highlights

- **Deployment & Infrastructure**
  - Introduced **Caddy** as the reverse proxy, defined in-repo; dropped public
    backend/frontend ports (reverse-proxy only); Caddy cert data in a bind mount
  - Backend image: added `HEALTHCHECK`, stopped baking secrets in, fixed
    `SERVER_PORT` ARG; fixed the `REQUIRES_OFFLINE_SCOPE` toggle comparison
  - `deployment.sh` hardened: clean `node_modules` before `npm ci`, npm-cache
    guard against `EEXIST`, honest per-host banner; skip request logging for `/ping`

- **Authentication & Sessions**
  - Reject expired sessions in `bearerValid`; await session persistence before
    completing the WS handshake / responding; block/unblock by user uid (not
    fingerprint uid); wrap `CreateQuiz` in try/catch

- **Quiz reliability**
  - Eliminated a question-subset race — runs are assembled from a race-free
    `GetRun` instead of the partially-hydrated frontend cache (fixes truncated runs
    persisted to MongoDB); fixed the question repetition/reset glitch; guarded
    counter regressions in `SetQuiz`/`StartQuiz`; made CurrentQuiz/LocalUser actors
    resilient to handler exceptions and supervisor shutdown

- **Testing**
  - Backend actor tests (Quiz/Question/Comment) with MongoDB mock infrastructure;
    frontend Tier 1–3 unit tests

- **Documentation & Branding**
  - Bilingual (DE/EN) VitePress **user guide** content; Recapp brand colour and
    language switcher; Recapp logos across headers/login/activate

- **Dependencies**
  - react-router 6→7; `ip-address` SSRF override; Dependabot modernization waves
    and triage (grouped minor/patch, deferred majors)

---

## [Release] v1.6.6 – 2026-05-15

*Consolidates a long dev-tag period (`1.6.5-testing`, `-OHT-002/003`,
`1.6.6-20260515`).*

### Highlights

- **Testing & CI**
  - New Vitest setup with a CI workflow and coverage reporting; resolved
    pre-existing frontend ESLint errors; models schema tests

- **Documentation**
  - TypeDoc API docs published to GitHub Pages; docs build workflow

- **Quiz reliability**
  - Route `UnstallQuestions` to `QuizActor` and guard against unknown tags;
    prevent the previous quiz/question flashing on navigation; clean quiz-delete
    unsubscribe; timestamp comparisons via `DateTime.toMillis()`; quiz-load gating

- **Backend & Infrastructure**
  - Structured logging via Winston with PII removed; hardened `authLogin` error
    handling; backend health-check retries; restart policies; DB + backend logging
    config; deployment-script refactor; docker network settings

- **Models**
  - Declare `unionize` as an explicit dependency; `@recapp/models` → 1.1.0

---

## [Release] v1.6.5 – 2025-06-30

### Highlights

- **Frontend**
  - Consistency check for missing questions on the quiz page
  - Route guard protecting the Dashboard
  - Handle validation errors on quiz update; fix statistics-actor registration

---

## [Release] v1.6.4 – 2025-06-23

### Highlights

- **Authentication**
  - Break an infinite token-refresh loop by returning the expiry timestamp

---

## [Release] Merge main into production – 2025-06-11

We have deployed a new version to production! This release merges the latest changes from the `main` branch, bringing new features, improvements, and bug fixes.

### Highlights

- **Deployment & Workflow**
  - New workflow for deploying to the test server: `.github/workflows/deploy-test.yml`
  - Old deployment check workflow removed: `.github/workflows/deploy-check.yml`
  - Major refactor of `deployment.sh` for easier log management and improved robustness

- **Backend**
  - Backend Dockerfile now uses `node:20-slim` (was `node:20-alpine`)
  - Added `wkhtmltopdf` and related font support to backend Docker image
  - Backend version bumped to 1.0.1

- **Frontend**
  - Improved token refresh and handling in `TokenActor.ts` for more reliable authentication
  - Modernized app root handling and user experience (`Root.tsx`): better error handling and loading screen
  - Only enable question stats in quiz tab if details are available
  - Frontend version bumped to 1.6.3

---

For a complete list of changes, see the [commit history between `main` and `production`](https://github.com/ecomod-code/recapp/pull/93).
