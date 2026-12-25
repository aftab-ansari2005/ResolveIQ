# 02 — System architecture

Function-by-function detail is in **09_SYSTEM_EXPLAINED.md**. This page covers the design and its trade-offs.

```mermaid
flowchart LR
 B[React browser] --> V[Vite proxy /api]
 V --> N[Express: JWT, Zod, business rules]
 N --> M[(MongoDB: users, tickets, audit, counters, reports)]
 N --> F[FastAPI AI service]
 F --> Q[(Qdrant vectors)]
 F --> K[JSON evidence, BM25, classifiers]
 F -. optional .-> L[LLM chooses 1 of 2 approved actions]
```

```mermaid
flowchart TD
 A[Report] --> G[guard: sanitize, injection + vagueness flags]
 G --> C[classify: 5 classifiers + hierarchy check + error-code override + impact rule]
 G --> R[retrieve: Qdrant top 30 + BM25 top 30 → RRF → rerank top 14 → 5 tickets + 2 KB]
 C --> S[verify + score: 0.40 class + 0.35 relevance + 0.25 agreement, then caps]
 R --> S
 S -->|below 0.75| W[withhold fix · ask questions or escalate]
 S -->|0.75 or more| X[recommend approved action + exact citations]
 W --> N2[Node re-validates the answer and stores it in the ticket]
 X --> N2
 N2 --> D[duplicate check on open reports, last 30 min]
```

## Key decisions
| Decision | Why | Trade-off |
|---|---|---|
| Node for records, Python for AI | Each language does what it's best at; parallel work against a JSON contract | Two services and a network hop |
| Node re-validates every AI answer | Zero trust between services: a buggy or manipulated AI cannot store an invented fix or citation | Strict schema must be updated with the AI contract |
| LLM may only choose between two approved actions | Hallucinated fixes are impossible; prose never reaches the UI | Less flexible wording |
| Fix withheld below 0.75 | A wrong fix costs more than no fix | Lower coverage (0.50 on the eval set) |
| Hybrid retrieval + rerank | Dense finds paraphrases, BM25 finds error codes, reranker orders precisely | More moving parts |
| Offline fallback models | Demo survives no internet | Fallback quality is lower than MiniLM |
| Atomic counter and conditional resolve | No duplicate ticket numbers, no double close | — |
| AI answer frozen inside the ticket | Evidence stays auditable after index changes | Larger documents |
| Duplicates: meaning OR same predicted issue, same service, 30-min window | Catches differently-worded outage reports | Same-issue link can over-group in a busy queue |
| Measured-only MTTR savings | Never fabricates impact | Shows "—" until analysts close tickets |
| Custom 6-step workflow instead of LangGraph | Linear flow, easy to read and test | Migrate if loops (ask → wait → re-run) are added |

## Security
Argon2id hashes, JWT HS256 (8 h, algorithm pinned), roles (admin runs evaluation), Zod on every input, Pydantic on the AI side, helmet headers, 16 kB body limit, auth rate limit, sanitising, injection detection, escaped search regex, security audit collection, secrets via environment. Databases and AI bind to loopback in Compose. For production: SSO, TLS, tenant filters, PII redaction, managed secrets, inference rate limits.
