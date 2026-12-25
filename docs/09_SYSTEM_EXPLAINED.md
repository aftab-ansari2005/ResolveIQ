# 09 — The whole system explained: design, every function, every API, every database

Read this before the judges. Each section answers "what is it, why is it there, what does it do".

## 1. System design in one picture

```mermaid
flowchart LR
  B[Browser: React] -->|/api + JWT| V[Vite proxy :5173]
  V --> N[Node + Express :3000]
  N --> M[(MongoDB: users, tickets, audit, counters, reports)]
  N -->|JSON over HTTP| P[Python FastAPI :8000]
  P --> Q[(Qdrant: vectors)]
  P --> J[datasets/*.json + BM25 + classifiers in memory]
  P -. optional .-> L[LLM: may only pick 1 of 2 approved actions]
```

**Rule:** Node owns records, identity and business rules. Python owns intelligence. Node never computes similarity; Python never stores tickets or users.

**Life of one ticket**
1. Analyst submits a report in the UI → `POST /api/tickets`.
2. Node validates it (Zod) and calls Python `POST /ai/investigate`.
3. Python runs guard → classify → retrieve → verify → score → (recommend) and returns the answer with a step trace.
4. Node **re-checks the AI answer** (`analysisSchema`): a fix must be one of the approved actions and every citation must exist word for word. If not → 502, nothing is saved.
5. Node saves the ticket with a readable number (`INC-50001`), then asks Python `POST /ai/duplicates` whether it belongs to a cluster of recent open reports, and stores `cluster`.
6. The analyst rates the answer (`POST /api/feedback`) and closes the ticket (`POST /api/tickets/:id/resolve`), saying whether the AI fix was used.
7. `GET /api/analytics` computes MTTR from timestamps.

## 2. Python AI service (`ai-service/`)

### `engine.py` — functions

| Function / class | What it does | Why |
|---|---|---|
| `read(name)` | Loads `datasets/<name>.json` | One snapshot of evidence for the whole process |
| `tokens(s)` | Lower-case word/number tokens | BM25 and error-code matching |
| `passage(d)` | Joins title, service, error code, symptoms, description | The text that is embedded and searched |
| `sanitize(s)` | Strips control characters and tags, collapses spaces | First guardrail: models never see raw markup |
| `route(c)` | Score → decision: >0.90 Analyst review, ≥0.75 Verify alternatives, ≥0.50 Request details, else Escalate | Brief's thresholds, in one testable function |
| `choose(q, article)` | Optional LLM call that may **only return "primary" or "alternative"**. Any error → "primary", "Local extractive" | The LLM cannot invent text, so it cannot hallucinate a fix |
| `OfflineEmbedder` | TF-IDF → SVD (128 dims) vectors | Works with no internet if MiniLM can't download |
| `OfflineReranker` | Character n-gram similarity of query vs candidate | Same, for the cross-encoder |
| `load_models(texts)` | Tries MiniLM + ms-marco cross-encoder; falls back offline (`MODEL_MODE=offline` forces it) | Demo never dies on venue Wi-Fi |
| `Engine.__init__` | Loads history + approved KB (drafts excluded), builds BM25, trains 5 classifiers, embeds all docs, creates/fills a Qdrant collection named by a hash of the data + model | Startup builds everything once; same data = same collection reused |
| `Engine.classify(q)` | Predicts category, subcategory, service, intent, priority with probabilities; hierarchy check; unique error code override; impact rule for priority; routes to `<category> Support`; very low confidence → Other/Triage | Each field is predicted, then checked by simple rules you can explain |
| `Engine.retrieve(q, mode, rerank)` | Qdrant dense top 30 + BM25 top 30 → reciprocal rank fusion → rerank top 14 → 5 tickets + 2 KB articles with all scores | Hybrid search; `mode`/`rerank` let the evaluation compare methods |
| `Engine.run(q, stage)` | The agent workflow with a trace: guard, classify, retrieve, verify, score, recommend. Sets `caps`, `guardrail`, `questions`, `citations` | One place that decides; every step is timed and shown in the UI |
| `Engine.duplicates(tickets)` | Links two open reports if same predicted service, ≤30 min apart, and (cosine ≥ threshold OR same predicted subcategory); union-find groups them; ≥3 = major incident | Detects outages from many differently-worded reports |

**Confidence formula (in `run`)**
`score = 0.40 × class confidence + 0.35 × max(vector relevance, exact error code) + 0.25 × share of top-5 with the same subcategory`
Caps: evidence disagrees with the class → ≤0.49 · error code belongs to another issue → ≤0.49 · vague report → ≤0.60 · prompt injection → 0.
**Below 0.75 no fix is shown at all** (resolution = null, mode "Withheld").

### `main.py` — API endpoints (Swagger: http://127.0.0.1:8000/docs)

| Endpoint | Input | Output |
|---|---|---|
| `GET /health` | — | collection name, number of points, which embedder/reranker is active |
| `POST /ai/classify` | ticket | classification only |
| `POST /ai/retrieve` | ticket | classification + similar tickets + KB articles |
| `POST /ai/investigate` (also `/ai/recommend`) | ticket | full answer: decision, confidence, resolution or null, citations, questions, caps, guardrail, trace |
| `POST /ai/duplicates` | `{tickets:[{id,title,description,created_at}], window_min}` | clusters `[{ids, parent, service, major}]` |
| `POST /ai/evaluate` | — | metrics, safety results, method comparison, per-case rows (409 if already running) |

All endpoints require `X-Internal-Key` when `AI_KEY` is set. Ticket input (Pydantic): `title` 3–160, `description` 3–1800, optional `service`, `symptoms`, `error_code`; unknown fields are rejected.

### `evaluate.py`
Runs all 67 held-out cases: classification accuracy and macro-F1 (category, subcategory, priority), hit@5, precision@5, MRR@5, citation accuracy, groundedness, coverage, latency; safety cases (must get no fix); MRR for dense / BM25 / hybrid / hybrid+rerank.

## 3. Node backend (`backend/`)

### `server.cjs` — parts and functions

| Part | What it does |
|---|---|
| Zod schemas `credentials`, `ticketInput`, `listQuery`, `ticketId` | Reject bad input with 400 before any database call |
| `analysisSchema` | Validates the AI's answer: fix ∈ {approved resolution, approved alternative}, confidence ≥ 0.75 when a fix exists, every citation's id + excerpt exists in the returned evidence |
| `ai(action, data)` | The only function that calls Python; sends `X-Internal-Key`. 90 s timeout (15 min for evaluate). Failure → 503; failed evidence check → 502 |
| `configure(db)` | Builds the Express app with all routes (so tests can use it without a network port) |
| `log(actor, action)` | Writes a security event to the `audit` collection |
| `nextId()` | Atomic counter (`$inc`) → `INC-50001`, `INC-50002` … no race between two analysts |
| Auth middleware | Verifies the JWT (HS256 pinned), loads the user from MongoDB (deleted users → 401) and sets `req.actor`, `req.role` from the database |
| `adminOnly` | 403 unless role is admin |
| Error handler | Zod → 400, duplicate key → 409, AI → 502/503, anything else → 500 with a generic message |
| `prepare(db)` | Creates indexes, seeds 768 historical tickets once, starts the counter at 50000, creates the admin account from `ADMIN_EMAIL`/`ADMIN_PASSWORD` |
| `start()` | Connects to MongoDB, runs `prepare`, listens on port 3000 |

Security (full review in 10_SECURITY_REVIEW.md): Argon2id password hashes, dummy-hash check for unknown emails, JWT 8 h, helmet headers, 16 kB body limit, 20 auth requests/min per IP, same message for wrong email or wrong password, regex search escaped, login and failed logins audited.

### `business.cjs`
- `clusters(tickets)` — groups open live tickets by the `cluster` id the AI assigned; ≥3 = major.
- `analytics(tickets)` — totals; MTTR; manual baseline (historical + manually closed); AI-assisted MTTR; measured time saved = (manual − assisted) × assisted count, `null` until both exist; latest rating per ticket → acceptance rate; escalation rate. **No simulated numbers.**

### API endpoints (all under `/api`; everything except health and auth needs `Authorization: Bearer <token>`)

| Method & path | Does | Notable errors |
|---|---|---|
| `GET /health` | Mongo ping + AI health | — |
| `POST /auth/register` | `{name?, email, password(10+)}` → token + user (role analyst) | 400, 409 email exists |
| `POST /auth/login` | → token + `{name, role}` | 401, 429 |
| `GET /tickets?q&status&priority&source&page&limit` | Search, filter, paginate; `source` = live (default), historical, all | 400 |
| `GET /tickets/:id` | One ticket (`INC-xxxxx`) | 400, 404 |
| `POST /tickets` | Validate → AI investigate → save → duplicate check | 400, 502, 503 |
| `POST /feedback` | `{ticket_id, value: Useful/Incorrect/Unresolved, comment?}` appended to the ticket's audit | 404 |
| `POST /tickets/:id/resolve` | `{assisted}`; only if still Open; "assisted" only if a fix was shown | 409 |
| `GET /analytics` | Metrics + latest evaluation report | — |
| `GET /knowledge` | KB articles, approved and draft | — |
| `POST /evaluate` | Admin only: runs and stores the evaluation | 403, 503 |
| `GET /audit` | Admin only: latest 100 security events | 403 |

## 4. Databases

### MongoDB (`resolveiq`) — system of record

| Collection | One document is | Key fields | Indexes |
|---|---|---|---|
| `users` | An analyst or admin | `_id` = email (unique), `name`, `role`, `hash` (Argon2id) | `_id` |
| `tickets` | One ticket, historical or live | `_id` = `INC-xxxxx`, `source`, `title`, `description`, `category`, `subcategory`, `priority`, `service`, `status`, `created_at`, `resolved_at`, `assisted`, `cluster`, `major`, `ai` (frozen AI answer), `audit[]` (opened, feedback, resolved events) | `{source, created_at}`, `{source, status, priority}` |
| `audit` | One security event | `actor`, `action` (register, login, login_failed, evaluate), `at` | — |
| `counters` | The ticket number sequence | `_id: 'ticket'`, `seq` | — |
| `reports` | Latest evaluation | `_id: 'latest'`, `metrics`, `safety`, `ablation_mrr`, `cases`, `at` | — |

Why two audit places? Ticket events live **inside the ticket** (one atomic update, the ticket's own history). Security events have no ticket, so they live in `audit`.

Why store the AI answer in the ticket? The evidence shown to the analyst is frozen, so it stays auditable even if the index changes later.

### Qdrant — vector database
One collection `iq_<hash>`: 784 points (768 historical tickets + 16 approved KB articles). Each point = vector (384 dims with MiniLM, 128 offline) + payload `{ref: ticket_id}`. Cosine distance. Name changes automatically when data or model changes. Runs as a server in Docker, embedded in memory otherwise.

### In-memory (Python)
BM25 index, five logistic-regression classifiers and the KB catalog are rebuilt from `datasets/*.json` at startup (≈2 s offline).

## 5. Frontend (`frontend/src/`)

| File | Contains |
|---|---|
| `api.ts` | Axios client (`/api`), TypeScript types for every response, formatters |
| `main.tsx` | Mounts the full application. The static demo uses `frontend/demo/entry.tsx` instead. |
| `App.tsx` | Sign-in, registration, navigation and shared actions (`run`, `refresh`, `open`, `submit`, `vote`, `close`, `evaluate`) |
| `views.tsx` | The six pages: `Dashboard`, `Inbox` (server-side search/filter/pages), `Investigation` (classification, decision, fix or withheld, citations, questions, trace, evidence), `Incidents`, `Knowledge` (drafts labelled), `Evaluation` (metrics, safety, audit log) |

## 6. Tests

| Command | What it proves |
|---|---|
| `python -m pytest -q` (ai-service) | 13 tests: decision thresholds, data integrity and no train/test overlap, LLM fallback, sanitising, grounded API answer with trace, injection + vague withheld, validation 422, duplicate clustering, bad date 422, internal key 401 |
| `npm test` (backend) | Business maths always; with `MONGO_URL_TEST`, real MongoDB + stub AI: seed, filters, register/login/401/409, INC numbers, clusters, feedback, atomic resolve, **fake AI citation rejected (502)**, NoSQL/regex injection, forged and `alg:none` tokens, deleted user, admin 403, audit |
| `node tests/smoke.cjs` | 10 end-to-end checks through the UI proxy against the running stack |
| `node datasets/baseline.cjs` | A plain BM25 baseline to compare against |
