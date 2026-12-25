# 03 — Verification ledger

What was actually executed before packaging (Linux, Node 22, Python 3.13). MongoDB was provided by FerretDB 1.24, a MongoDB-wire-compatible server, because the official binary could not be downloaded in the build environment. Hugging Face was also unreachable, so the AI service ran with `MODEL_MODE=offline`.

| Check | Result | How |
|---|---|---|
| Dataset generation | Pass | `node datasets/generate.cjs`: 768 history, 16 approved + 2 draft KB, 67 held-out cases |
| AI tests | **13/13 pass** | `python -m pytest -q` (offline models, embedded Qdrant) |
| Backend unit + integration tests | **All pass (9, incl. security attacks)** | `MONGO_URL_TEST=mongodb://127.0.0.1:27017 npm test` against a real MongoDB-compatible server with a stub AI |
| Frontend build | Pass | `npm run build` (tsc + vite) |
| End-to-end smoke | **10/10 pass** (with `AI_KEY` enabled) | `node tests/smoke.cjs` through the Vite proxy → API → AI → databases |
| UI | Pass | All six pages driven in headless Chrome as admin; evaluation run from the UI |
| Evaluation | Ran | Results in `docs/evaluation-results.json`, summary in 04_EVALUATION.md |
| `docker compose config` | Valid | |
| Dependency audit | 0 vulnerabilities | `npm audit` backend and frontend after upgrading `mongodb` 7 and `zod` 4 |

## Not executed here (do these once on your laptop)
1. `docker compose up --build` (no Docker daemon in the build environment).
2. Real MiniLM embeddings and the cross-encoder (`MODEL_MODE=auto` with internet). Re-run the evaluation and update 04_EVALUATION.md.
3. Official MongoDB 7 (Docker uses it).
4. An optional LLM endpoint.
