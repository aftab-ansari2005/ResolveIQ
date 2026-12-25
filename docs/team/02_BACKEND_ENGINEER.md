# Backend Engineer

## 1. What you implemented
Express 5 API with the MongoDB driver: identity, tickets, feedback, analytics, audit, plus re-validation of every AI answer.

## 2. Important files
| File | Responsibility |
|---|---|
| `backend/server.cjs` | Schemas, `ai()`, `configure()` routes, error handler, `prepare()` seeding/indexes/admin, `start()` |
| `backend/business.cjs` | `clusters()`, `analytics()` |
| `backend/test.cjs` | Unit tests + integration tests (real MongoDB, stub AI) |

## 3. How it works internally
Express 5 forwards rejected promises to the error handler, so handlers need no try/catch. Zod parses every body and query. Passwords are Argon2id; JWT HS256 for 8 h carries `sub` (email); the middleware reloads the user so the role always comes from the database. Ticket numbers come from an atomic `$inc` counter. Resolve is a conditional update on `status: 'Open'`, so two analysts can't both close it. `analysisSchema` checks the AI's answer before anything is stored.

## 4. Step-by-step flow
`POST /api/tickets`: Zod → `ai('investigate')` → schema check (502 on failure) → `nextId()` → insert → `ai('duplicates')` on open live tickets from the last 30 min → `updateMany` sets `cluster`/`major` → 201.

## 5. Important code explained
`analysisSchema.refine(...)`: a fix must equal the article's resolution or alternative, confidence ≥ 0.75, and every citation id+excerpt must appear in the returned evidence. `prepare()`: indexes, seed 768 historical tickets once, counter at 50000, admin upsert. Error handler maps ZodError→400, 11000→409.

## 6. APIs and data structures
Collections `users`, `tickets`, `audit`, `counters`, `reports` and all endpoints: 09 §3–4.

## 7. Common bugs and debugging
503 → AI starting; check `/api/health`. 502 → AI answer failed evidence checks (look at ai logs). 409 on register → email exists. Integration tests skipped → set `MONGO_URL_TEST`.

## 8. Likely interview questions
Why validate the AI's output? Zero trust between services. Why email as `_id`? Natural unique key, one index fewer. Why embed ticket events but keep a separate audit collection? Ticket events update atomically with the ticket; security events have no ticket. How would you scale analytics? MongoDB aggregation pipeline.

## 9. How to explain it to the judges
"I own the system of record. Every ticket gets a readable number from an atomic counter, every close is race-safe, every login is audited, and the backend refuses to store an AI answer whose fix or citations don't match the evidence.
