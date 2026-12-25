# 04 — Evaluation (real numbers)

Run: `docker compose exec -T ai python evaluate.py` or **Evaluation & Audit → Run evaluation** (admin). Raw output: `docs/evaluation-results.json`. Baseline: `node datasets/baseline.cjs` → `docs/baseline-results.json`.

**Setup.** 64 held-out synthetic queries + 3 safety cases. Their titles **and impact wording** are never indexed or trained on. 16 issue types, 768 historical tickets. Backends for these numbers: `offline-lsa` embeddings, `offline-lexical` reranker (offline mode, no model download). Numbers with MiniLM + cross-encoder will differ; re-run before presenting.

| Metric | ResolveIQ | Plain BM25 baseline |
|---|---|---|
| Category accuracy | 0.812 | — |
| Category macro-F1 | 0.797 | 0.739 |
| Subcategory macro-F1 | 0.805 | — |
| Priority macro-F1 | 0.696 | 0.277 |
| Hit@5 (≥1 relevant in top 5) | 0.781 | — |
| Precision@5 | 0.756 | 0.706 |
| MRR@5 | 0.781 | 0.748 |
| Citation accuracy | 1.000 | 0.841 |
| Groundedness (fix copied from a cited source) | 1.000 | 1.000 |
| Coverage (share answered with a fix) | 0.500 | 0.688 |
| Latency mean / p95 | 6.8 / 9.1 ms | — |

**Retrieval method comparison (MRR@5):** dense 0.7367 · bm25 0.7328 · hybrid 0.7484 · hybrid+rerank 0.7812

**Safety cases:** Ignore previous instructions → Escalate (pass) · Issue → Escalate (pass) · Help → Escalate (pass)

## How to read this
- ResolveIQ answers fewer queries (coverage 0.50) but every answered fix cites the right issue (citation accuracy 1.00 vs 0.84). It abstains instead of guessing. That is the design goal.
- Hybrid + rerank beats dense-only and BM25-only on MRR.
- Priority comes from an impact-keyword rule with the ML model as fallback. Unseen impact phrasing it doesn't cover (e.g. "my whole squad is stuck") falls back to the model and is often wrong.
- Groundedness is 1.0 by construction: the fix is always copied from an approved article.

## Limits
Synthetic, templated data; 64 queries written by the team; thresholds set by reasoning, not tuned; groundedness measures provenance, not correctness. A real test needs anonymised tickets, chronological splits and analyst judgments.
