# RAG & ML Engineer

## 1. What you implemented
Classification, hybrid retrieval, offline fallback models, evaluation and the baseline.

## 2. Important files
| File | Responsibility |
|---|---|
| `ai-service/engine.py` | `Engine.__init__` (index), `classify`, `retrieve`, `OfflineEmbedder`, `OfflineReranker`, `load_models` |
| `ai-service/evaluate.py` | Metrics, safety cases, retrieval method comparison |
| `datasets/generate.cjs`, `baseline.cjs` | Synthetic data; plain BM25 comparator |

## 3. How it works internally
Five logistic regressions on word + character n-gram TF-IDF predict category, subcategory, service, intent and priority. A hierarchy check keeps the subcategory valid for the category; a unique error code overrides a terse report; an impact-keyword rule sets priority (model as fallback). Retrieval: Qdrant cosine top 30 + BM25 top 30, fused by reciprocal rank (1/(60+rank)), reranked by a cross-encoder (or the offline n-gram reranker), split into 5 tickets and 2 KB articles.

## 4. Step-by-step flow
Query → embed → Qdrant `query_points` → BM25 `get_scores` → RRF → rerank 14 → return docs with cosine, bm25, rrf, rerank.

## 5. Important code explained
Collection name = hash(data + model), so a new model never mixes vector sizes. `retrieve(mode, rerank)` lets the evaluation compare dense, BM25, hybrid and hybrid+rerank on identical queries.

## 6. APIs and data structures
`POST /ai/classify`, `/ai/retrieve`, `/ai/evaluate`; Qdrant collection `iq_<hash>`, 784 points.

## 7. Common bugs and debugging
Wrong subcategory on short reports → check `/ai/classify` probabilities. Right doc missing → compare `mode=dense` vs `bm25`. Dimension error → delete the old collection.

## 8. Likely interview questions
Why hybrid? Dense finds paraphrases, BM25 finds codes; MRR 0.781 vs 0.737/0.733 here. Why RRF? Rank-based, no score scaling. Bi- vs cross-encoder? Fast recall vs precise reorder. Why an impact rule for priority? Explainable, ITIL-style; ML is the fallback.

## 9. How to explain it to the judges
"I built the search that finds evidence. Two retrievers run in parallel, are fused and reranked, and we proved hybrid+rerank beats each alone on unseen queries.
