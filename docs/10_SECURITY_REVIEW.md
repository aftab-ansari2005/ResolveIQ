# 10 — Security review

Scope: injection, password hashing, authentication, authorization, dependencies, secrets. Every fix below is covered by an automated test (`backend/test.cjs` security subtest, `ai-service/test_engine.py`).

## Findings and fixes
| # | Severity | Finding | Fix | Proven by |
|---|---|---|---|---|
| 1 | Critical | `mongodb` driver 6.x: known advisories (SRV redirect, OIDC token leak) | Upgraded to 7.10 | `npm audit`: 0 vulnerabilities |
| 2 | High | `zod` 3.x: memory exhaustion advisory | Upgraded to 4.6 | `npm audit`: 0 vulnerabilities |
| 3 | Medium | Role was read from the JWT; a deleted or demoted user kept access until expiry | Auth middleware loads the user from MongoDB on every request; role comes from the database | deleted-user token → 401 |
| 4 | Medium | Audit log (contains emails of failed logins) readable by any analyst | `GET /api/audit` is admin only; UI hides it for analysts | analyst → 403 |
| 5 | Medium | AI service had no authentication | Optional shared secret `AI_KEY`; Node sends `X-Internal-Key`; FastAPI compares in constant time | no key → 401 |
| 6 | Low | Login answered faster for unknown emails (user enumeration by timing) | Argon2 verify against a dummy hash when the email is unknown | timing equal in manual check |
| 7 | Low | Unknown query parameters (e.g. `status[$ne]`) were silently ignored | Query schema is `.strict()` → 400 | test |
| 8 | Low | Malformed `created_at` could crash duplicate detection (500) | Pydantic `datetime` type → 422 | test |

## Checks that passed
- **SQL injection:** not applicable — there is no SQL database. The equivalent risk for MongoDB is **NoSQL operator injection** (sending `{"$ne": null}` instead of a string). Every body and query is parsed by a strict Zod schema that only accepts strings, numbers and enums, so operator objects get 400 before any query runs. Ticket IDs must match `^INC-\d{5}$`. Search text is regex-escaped and capped at 100 characters, so `.*` matches literally (no ReDoS, no "match everything").
- **Password hashing:** Argon2id (memory-hard, salted per password, parameters stored in the hash), passwords 10–128 characters (the cap prevents hashing DoS). Hashes are never returned by any endpoint.
- **Authentication:** JWT HS256, 8-hour expiry, algorithm pinned (an `alg: none` token and a token signed with another secret both get 401), secret ≥32 characters or random per start. Same error for wrong email or wrong password. 20 auth requests per minute per client.
- **Authorization:** self-registration can only create analysts (an extra `role` field gets 400). Admin is created from `ADMIN_EMAIL`/`ADMIN_PASSWORD` at startup. Admin-only: run evaluation, read audit log. The AI cannot change ticket status; only a signed-in human can resolve.
- **Mass assignment:** all schemas are strict; unknown fields are rejected.
- **XSS:** React escapes all text; no `dangerouslySetInnerHTML`; token kept in memory, not localStorage; helmet sets a Content-Security-Policy.
- **AI output trust:** the backend re-validates every AI answer (fix must be an approved action, citations must exist word for word) → 502 otherwise.
- **Prompt injection:** sanitising, pattern detection (score forced to 0, LLM not called), and the LLM can only pick one of two approved actions.
- **Errors and secrets:** generic error messages; secrets only from environment; databases and AI bound to 127.0.0.1 in Compose.
- **Frontend dependencies:** `npm audit`: 0 vulnerabilities.

## Accepted risks (say these honestly)
- Shared workspace: every analyst sees every ticket (no tenants).
- Default demo admin password in `docker-compose.yml`. Change `ADMIN_PASSWORD` in `.env` for any shared machine.
- The rate limiter sees the proxy's address, so the 20/min limit is shared by all users behind the proxy (stricter, not weaker).
- No account lockout, no MFA, no TLS inside the local stack, no refresh tokens. For production: SSO, TLS, per-user lockout, secrets manager, write-once audit storage.
- Python dependencies were not scanned with an online vulnerability database in the build environment; run `pip-audit` locally.
