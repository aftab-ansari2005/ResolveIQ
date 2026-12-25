# Agentic AI Engineer

## 1. What you implemented
FastAPI service, the six-step workflow with trace, guardrails, confidence and decisions, the constrained LLM, and duplicate detection.

## 2. Important files
| File | Responsibility |
|---|---|
| `ai-service/main.py` | Endpoints, Pydantic input, lifespan startup |
| `ai-service/engine.py` | `run()`, `route()`, `choose()`, `sanitize()`, `INJECTION`, `duplicates()` |
| `ai-service/test_engine.py` | 12 tests incl. API, injection, vague, duplicates |

## 3. How it works internally
`run()` executes guard → classify → retrieve → verify → score → recommend; `step()` times each one into `trace`. Score = 0.40 class + 0.35 relevance + 0.25 agreement, then caps (disagreement 0.49, foreign error code 0.49, vague 0.60, injection 0). Below 0.75 the fix is withheld and questions are returned. The LLM (optional) receives the report and two approved actions and may only answer `primary` or `alternative`.

## 4. Step-by-step flow
`POST /ai/investigate` → Pydantic → `passage()` → `run()` → JSON with decision, confidence, resolution or null, citations, questions, caps, guardrail, trace.

## 5. Important code explained
`duplicates()`: pairwise links when same predicted service, ≤30 min, and cosine ≥ threshold or same subcategory; union-find groups; ≥3 = major. `choose()` falls back to the primary action on any error.

## 6. APIs and data structures
All Python endpoints: 09 §2.

## 7. Common bugs and debugging
Everything escalates → check `caps` in the answer. LLM never used → `mode` shows "Local extractive"; check LLM_* env. Duplicates not grouped → reports older than 30 min or different predicted service.

## 8. Likely interview questions
What makes it agentic? A bounded multi-step pipeline of tools with conditional routing and a visible trace. Why not trust LLM confidence? It's uncalibrated and can be manipulated; ours is computed. How is injection handled? Sanitise, detect, score 0, no LLM call, and the LLM could only choose an approved action anyway.

## 9. How to explain it to the judges
"I built the agent that decides how much to trust itself. It shows every step, withholds anything uncertain, and even with an LLM it can only pick a reviewed action.
