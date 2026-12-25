# ResolveIQ — AI-Powered Enterprise IT Service Intelligence
From incident to evidence-backed resolution.

Hackathon demo for a shared analyst team. **All data is synthetic.** No LLM account required. Works offline (`MODEL_MODE=offline`) if model downloads aren't possible.

## Start in PowerShell
With Docker Desktop running Linux containers, from the extracted `resolveiq` folder:

    docker compose up --build

In another terminal:

    Invoke-RestMethod http://127.0.0.1:5173/api/health      # mongo: true, ai.points: 784
    Start-Process http://127.0.0.1:5173

Sign in as `admin@resolveiq.local` / `AdminDemo2026` (set in `.env`), or **Create account** for an analyst. Try **+ New ticket** with “Outlook disconnected” / “Entire team blocked. Email cannot connect to mailbox server. EX800”. Then compare “It broke again” / “Something stopped working with no details”. Demo script: `docs/06_DEMO_AND_PRESENTATION_GUIDE.md`.

## Verify
Run these after startup (host Node 22 for the scripts):

    docker compose exec ai python -m pytest -q          # 13 tests
    docker compose exec api npm test                    # unit tests; integration tests need MONGO_URL_TEST
    node tests/smoke.cjs                                # 10 end-to-end checks through the UI proxy
    docker compose exec -T ai python evaluate.py | Out-File -Encoding utf8 evaluation.json
    node datasets/baseline.cjs                          # plain BM25 comparator

The smoke test creates demo records. For a clean presentation: `docker compose down` then `docker compose -p resolveiqdemo up --build`.

## Map
- `frontend/src`: `api.ts` (client + types), `main.tsx` (sign-in, navigation, actions), `views.tsx` (six pages).
- `backend/server.cjs`: identity, roles, tickets, AI-answer validation, duplicates, feedback, audit, seeding. `business.cjs`: metrics.
- `ai-service/engine.py`: guard → classify → retrieve → verify → score → recommend, offline fallback, duplicate detection. `main.py`: FastAPI. `evaluate.py`: metrics, safety cases, method comparison.
- `datasets`: 768 resolved tickets, 16 approved + 2 draft KB articles, 67 held-out cases. Regenerate with `node datasets/generate.cjs`.
- `docs/09_SYSTEM_EXPLAINED.md`: **every function, API and database explained.** Guides 01–08 cover setup, architecture, verification, evaluation, interview Q&A, demo, API examples and troubleshooting. `docs/team/` has the four role guides. Security review: `docs/10_SECURITY_REVIEW.md`.

## Results (offline models, 64 unseen cases)
Category macro-F1 0.80 (baseline 0.74) · priority macro-F1 0.70 (baseline 0.28) · MRR@5 0.78 (baseline 0.75) · citation accuracy 1.00 (baseline 0.84) · 3/3 safety cases withheld. Details and limits: `docs/04_EVALUATION.md`. What was and wasn't executed: `docs/03_VERIFICATION.md`.
