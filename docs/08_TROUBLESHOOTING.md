# Troubleshooting by symptom

Start with docker compose ps and docker compose logs --tail 60 ai api web mongo qdrant. Avoid posting credentials or raw tickets.

| Symptom | Check and repair |
|---|---|
| API restarts or Mongo timeout | Run docker compose exec mongo mongosh --quiet --eval "db.runCommand({ping:1})". Compose uses mongo:27017. Manual API uses 127.0.0.1. Verify free disk space and restart api once Mongo is ready. |
| Qdrant refused | Invoke-RestMethod http://127.0.0.1:6333/collections. Use http://qdrant:6333 from ai. Check the vectors volume then restart ai. |
| Python wheel errors | Check py -0p. Use a clean 64-bit Python 3.11 environment. Install the CPU torch wheel first and requirements second. Run python -m pip check inside the venv. |
| npm missing module or native Argon2 error | Verify node --version is 22 and npm.cmd install ran in the correct folder. Avoid copying Windows node_modules into Linux. Prefer the supplied Debian images. |
| Missing API key | Expected for local mode. No key is needed for extraction. Model weights need first-run internet unless MODEL_MODE=offline. |
| Invalid provider JSON | Check full LLM_URL, deployed model and auth. Only primary or alternative is accepted. Local extractive indicates fallback. |
| Embedding download or size error | Check HTTPS access to Hugging Face and free space. Retry docker compose restart ai. Changing models requires matching dimension and a new collection namespace. |
| Docker build fails | Check Docker Desktop Linux containers, available disk, registry and package index access. Run docker compose build --progress plain ai separately or docker compose --progress plain build ai. Read the first failing command. |
| CORS error | Use /api through Vite. Do not point the browser at port 8000. Restart Vite after changing API_PROXY. |
| UI shows 503 or proxy errors | Check /api/health (mongo true, ai points 784), inspect api logs and wait for any benchmark. Verify API_PROXY points at api:3000 inside Compose. A 401 after restart means sign in again. |
| Address already in use | Get-NetTCPConnection -LocalPort 5173,3000,8000,6333,27017 -ErrorAction SilentlyContinue. Stop the conflicting stack you own or change the host-side port and adjust local URLs. |
| PowerShell script disabled | Use npm.cmd and explicit .venv\\Scripts\\python.exe without activating. Extract to a short writable path. Make sure Docker Desktop can access the project drive. |
| Smoke alert missing | Three open email reports must fall inside 30 minutes. Wait for model warmup, disable optional LLM and rerun in a clean test project. |
| No internet at the venue | Set MODEL_MODE=offline in .env and restart ai. Health shows embedder offline-lsa. |
| 502 AI answer failed evidence checks | The backend rejected an AI answer whose fix or citations did not match the evidence. Check ai logs; this is a safety feature. |
| 403 Admin only | Only the admin account can run the evaluation. Sign in with ADMIN_EMAIL. |
| Recall looks tiny | Use hit@5 or MRR@5. Classic recall divides by all 48 relevant incidents, so five correct matches give .104. |
