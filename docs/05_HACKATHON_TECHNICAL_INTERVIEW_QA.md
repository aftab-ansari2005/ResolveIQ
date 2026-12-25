# ResolveIQ interview practice

## 1. Project overview and business use case

**1. Who uses ResolveIQ?**

A service desk analyst handling recurring IT incidents.

**2. What wastes time today?**

Analysts search prior incidents, compare fixes and re-enter decisions across tools.

**3. What does the first minute look like?**

Enter symptoms, inspect the predicted service and compare the cited history.

**4. Why start with email?**

One issue can produce many similar reports, so it demonstrates both search and incident grouping.

**5. What would falsify the value proposition?**

A controlled pilot showing no reduction in resolution time or an increase in reopened issues.

## 2. System architecture

**6. Why two runtimes?**

Express fits the team's application skills and Python hosts the retrieval and ML libraries.

**7. What owns a ticket?**

MongoDB via Express. Python processes a request and returns evidence.

**8. Why avoid a queue?**

A single analyst can wait synchronously during a demo. A queue would need job state and polling.

**9. What if inference fails?**

Express returns 503 before saving. A production desk should persist intake first with analysis pending.

**10. Can the history change under an investigation?**

The ticket stores a snapshot. The separate knowledge browser can change after a dataset rebuild.

## 3. MERN stack

**11. How is the current ticket selected?**

React stores its UUID and finds the matching row in the latest array.

**12. How does Axios authenticate?**

Its default Authorization header receives the bearer token after login.

**13. Why use Vite proxying?**

A relative /api path works from one browser origin across local and Compose setups.

**14. Why does an empty cohort display a dash?**

A missing average is undefined. Showing zero would imply instant resolution.

**15. Can TypeScript reject malformed JSON at runtime?**

No. Express performs runtime schema checks and the UI could add its own response parser.

## 4. Python and FastAPI

**16. When are weights loaded?**

FastAPI lifespan builds one engine before accepting requests.

**17. What does Pydantic enforce?**

Named fields, lengths, whitespace trimming and rejection of unknown keys.

**18. Why synchronous endpoints?**

Inference blocks on CPU. FastAPI can run regular handlers outside the event loop.

**19. Why avoid many workers?**

Each process loads weights and could initialize the same vector collection concurrently.

**20. What happens during a benchmark?**

Only the evaluation takes a lock (a second run gets 409). Investigations keep running in FastAPI's thread pool because the models are read-only after startup.

## 5. RAG fundamentals

**21. What is retrieved?**

Resolved incident passages plus an approved article selected by subtype.

**22. Where is generation?**

The response assembles approved text and excerpts. An optional model chooses which action to lead with.

**23. Why exclude fixes from searchable text?**

The incoming analyst usually describes a symptom. Searching fixes can bias matches toward remedy vocabulary.

**24. What is a citation here?**

A source ID paired with a copied description that an analyst can inspect.

**25. Can a grounded answer still fail?**

Yes. The hotel Wi-Fi query retrieved a genuine wireless fix for an intended VPN problem.

## 6. Embeddings and vector databases

**26. What does a 384-dimensional vector encode?**

A learned representation of the passage for comparing meaning.

**27. Why normalize vectors?**

Unit lengths make the dot product equal cosine similarity.

**28. What does Qdrant store?**

A point per incident or article with its vector, numeric offset and source reference.

**29. Can a high cosine establish root cause?**

No. Similar language can describe different failures.

**30. What breaks when the embedding model changes?**

Old and new coordinates may be incompatible even at equal dimensions. Version the collection and re-embed.

## 7. Hybrid search and reranking

**31. Why retain BM25?**

A rare code such as EX800 can be more discriminating than general incident wording.

**32. Why use rank fusion?**

It combines positions without assuming cosine and BM25 scores are comparable.

**33. What is the role of 60?**

It dampens the advantage of the first ranks. Tune it with validation queries.

**34. Why can reranking miss a correct article?**

Candidates outside the fused shortlist never reach the cross-encoder. The final article also depends on the leading incident.

**35. How would you isolate reranker value?**

Compare frozen candidate lists before and after reranking on the same judgments and report latency.

## 8. Agentic AI and orchestration

**36. What makes the workflow conditional?**

It can return intermediate results, abstain, or select an approved action based on the evidence.

**37. Why skip LangGraph?**

There are few fixed stages and no recursive tool loop to checkpoint.

**38. Can the agent close a ticket?**

Only an authenticated analyst can trigger the resolve API.

**39. How are conflicting signals handled?**

A mismatched leading subtype caps the score below the escalation boundary.

**40. Would you let a planner execute a fix?**

Only after separate authorization, change controls, rollback design and audited approvals.

## 9. LLMs and prompt engineering

**41. Is an API key mandatory?**

No. The default response uses the approved primary action.

**42. What does the external model receive?**

The report and two approved choices, so enable it only for appropriate data.

**43. How are model inventions limited?**

Only a recognized choice is accepted. Action text comes from the approved record.

**44. Why use temperature zero?**

It reduces sampling variability. Provider changes can still alter the selection.

**45. What if JSON is valid but the selection is poor?**

Analysts can reject it. Syntax checks cannot establish suitability.

## 10. Classification and ML

**46. Why logistic regression?**

It trains quickly on sparse text and exposes class scores.

**47. What does TF-IDF do?**

It downweights terms shared across many reports and emphasizes distinguishing phrases.

**48. How is intent derived?**

An approved mapping ties each predicted subtype to a workflow intent.

**49. Why is perfect baseline priority suspicious?**

Training and held-out examples reuse explicit scope phrases. Test varied business language before claiming generalization.

**50. How would you calibrate confidence?**

Collect independent validation outcomes, plot reliability by score band and fit a calibration mapping before locking thresholds.

## 11. Evaluation metrics

**51. Why Macro F1?**

It gives each category equal weight even when Network has more templates than Hardware.

**52. What is Precision@5 with three hits?**

Three divided by five, or .6.

**53. Why is Recall@5 small?**

Each query has 48 relevant incidents. At most five can appear.

**54. How does MRR handle a first hit at rank four?**

That query contributes .25. A miss contributes zero.

**55. How can citation accuracy be gamed?**

Abstain on most queries. Report answer coverage and inspect withheld cases alongside accuracy.

## 12. MongoDB and database design

**56. Why embed AI results?**

The investigation and its evidence are usually read together.

**57. Which index prevents duplicate accounts?**

The normalized email is the user's `_id`, and `_id` is always unique in MongoDB. A second registration returns 409.

**58. How do you avoid double closure?**

The atomic update requires status Open, so only the first writer matches.

**59. What happens when audit grows indefinitely?**

Document size and write traffic increase. Move events to an indexed append-only collection.

**60. Why does the demo read all tickets?**

It keeps analytics simple for a small workspace. At scale use projections, pagination and server-side aggregation.

## 13. Authentication and security

**61. Why Argon2id?**

It is a memory-hard password hashing scheme with salts handled by the library.

**62. Does a signed JWT hide the payload?**

No. The token carries an identifier and no sensitive business content.

**63. What happens after API restart?**

A newly generated secret invalidates prior sessions unless JWT_SECRET is configured.

**64. Is the API multi-tenant?**

No. All registered analysts share one workspace. Enforce tenant scope on every query before real use.

**65. Is a suspicious phrase filter enough?**

No. The action allowlist and lack of execution privileges limit the impact of missed phrases.

## 14. Human-in-the-loop

**66. What happens at exactly .90?**

Verification with an alternative. Analyst review alone starts above .90.

**67. What happens at exactly .50?**

Ask for details and withhold the resolution.

**68. What is recorded for a vote?**

Actor, server time, event type and value on the ticket.

**69. Does a useful vote automatically close it?**

No. Recovery must be confirmed separately.

**70. Should feedback immediately retrain the model?**

No. Review labels, exclude noisy votes and validate a candidate model before promotion.

## 15. MTTR and business impact

**71. When does the clock start?**

Express records server time before requesting AI analysis.

**72. Are open records counted in MTTR?**

No. Report open backlog separately to avoid hiding long-running cases.

**73. What does assisted mean?**

An analyst reports using the recommendation at closure.

**74. Can savings be negative?**

Yes. Assisted cases may take longer. The estimate retains the sign.

**75. How would you prove business impact?**

Compare matched or randomized cohorts, watch reopened tickets and account for severity and analyst experience.

## 16. Docker and deployment

**76. What does Compose start?**

Vite preview, Express, FastAPI, MongoDB and Qdrant.

**77. Why does localhost fail between containers?**

It identifies the calling container. Use Compose service names for dependencies.

**78. What survives a restart?**

Mongo records, Qdrant storage and model downloads use named volumes.

**79. What does depends_on guarantee here?**

Startup order only. Check health before submitting a ticket.

**80. How would you prepare a disconnected demo?**

Prebuild images, warm model caches, verify a restart offline and keep the external provider disabled.

## 17. Scalability and production readiness

**81. What bottleneck appears first?**

Serialized CPU reranking and synchronous intake constrain throughput.

**82. How would you reduce latency?**

Measure stage timings, batch pairs and tune candidate depth against recall.

**83. How would you protect sensitive history?**

Redact before indexing and filter both lexical and dense results by authorization before fusion.

**84. How would you monitor drift?**

Track issue mix, abstention, analyst rejection and periodic labeled evaluation by service.

**85. What would you ship next?**

Durable intake, enterprise identity, service-specific thresholds and independent evidence review before any automation.

## 18. What changed in the final version

**86. What happens if the AI models cannot download at the venue?**

`load_models` falls back to an offline TF-IDF + SVD embedder and an n-gram reranker. `/health` shows which is active. Set `MODEL_MODE=offline` to force it.

**87. Does the backend trust the AI service?**

No. `analysisSchema` checks every answer: the fix must be an approved action, and every citation id and excerpt must exist in the returned evidence. Otherwise the API returns 502 and saves nothing.

**88. How are duplicates and major incidents detected?**

On each new ticket, Node sends open live tickets from the last 30 minutes to `/ai/duplicates`. Python links two reports when they have the same predicted service, are within 30 minutes, and have similar embeddings or the same predicted subcategory. Union-find groups them, and three or more make a possible major incident.

**89. Why seed historical tickets into MongoDB?**

The inbox can search them and the manual MTTR baseline has real timestamps to measure from day one.

**90. How are ticket numbers made safe under concurrency?**

An atomic `$inc` on the `counters` collection returns the next number, so two simultaneous tickets can't get the same INC number.

**91. Why is priority partly rule-based?**

Priority depends on who is affected. An ITIL-style impact-keyword rule is explainable; the ML model covers reports with no impact words. On unseen phrasing, priority macro-F1 is 0.70 versus 0.28 for the plain BM25 baseline.

**92. What does the agent trace show?**

Each step (guard, classify, retrieve, verify, recommend) with its duration, so the decision path is visible to analysts and judges.

**93. Who can run the evaluation?**

Only the admin, created from ADMIN_EMAIL and ADMIN_PASSWORD at startup. Self-registered users are analysts.

