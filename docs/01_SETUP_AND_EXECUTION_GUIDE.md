# Set up ResolveIQ
Use a writable folder such as $HOME\Projects. Avoid System32. Docker Desktop with Compose v2 and Linux containers is the easiest path. Allow several GB for images, model cache and builds. Host Node.js 22 is useful for the smoke test. Manual development also uses Python 3.11 x64 and npm. No GPU required.

## Compose
1. Extract ResolveIQ_Hackathon.zip. Open PowerShell where docker-compose.yml lives.
2. Confirm Docker is running with docker version and docker compose version. Leave .env absent for a local demo. To customize, run Copy-Item .env.example .env and edit the copy.
3. Run the following in the project root.

    docker compose config --services
    docker compose up --build

4. The API creates unique email and created_at indexes. MongoDB creates records on first write. The AI worker loads JSON, fits classifiers, builds BM25, downloads MiniLM models (or uses the offline fallback if downloads fail) and upserts vectors in batches. The API seeds 768 historical tickets and creates the admin account. Docker volumes preserve Mongo, Qdrant and the Hugging Face cache. A restart can reuse the collection. The UI may become reachable first.
5. Check in another PowerShell session.

    docker compose ps
    docker compose logs --tail 40 ai
    Invoke-RestMethod http://127.0.0.1:8000/health
    Start-Process http://127.0.0.1:8000/docs
    Start-Process http://127.0.0.1:5173

6. Confirm 784 points. Sign in as admin@resolveiq.local / AdminDemo2026 (change in .env), or Create account for an analyst. The Express API is at http://127.0.0.1:3000/api and requires a bearer token except for login and registration. The browser uses the Vite /api proxy. Swagger covers Python routes. Follow README verification commands. Stop with docker compose down. Keep volumes for later demos.

## Manual development
Run each block in its own terminal starting from the repository root. Use npm.cmd if PowerShell blocks npm.ps1. First run only the two data stores via Docker, or run MongoDB 7 and Qdrant 1.14.1 locally on 27017 and 6333. Do not also start the Compose app containers.

    docker compose up -d mongo qdrant
    node datasets/generate.cjs

AI terminal:

    Set-Location ai-service
    py -3.11 -m venv .venv
    .\.venv\Scripts\python.exe -m pip install --upgrade pip
    .\.venv\Scripts\python.exe -m pip install torch==2.6.0 --index-url https://download.pytorch.org/whl/cpu
    .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    .\.venv\Scripts\python.exe -m pytest -q
    .\.venv\Scripts\python.exe -m uvicorn main:app --port 8000
    # No internet or no Qdrant? Leave QDRANT_URL unset (embedded) and set $env:MODEL_MODE='offline'

API terminal:

    Set-Location backend
    npm.cmd install
    npm.cmd test                                   # unit tests; add $env:MONGO_URL_TEST='mongodb://127.0.0.1:27017' for integration tests
    $env:ADMIN_EMAIL='admin@resolveiq.local'; $env:ADMIN_PASSWORD='AdminDemo2026'
    npm.cmd start

UI terminal:

    Set-Location frontend
    npm.cmd install
    npm.cmd run build
    npm.cmd run dev -- --host 127.0.0.1

## Configuration
Compose reads .env for substitutions. Manual processes use PowerShell environment variables, for example $env:QDRANT_URL='http://127.0.0.1:6333' before uvicorn. Use MONGO_URL and AI_URL for alternate API dependencies and API_PROXY for the frontend target. Compose uses service names internally. For stable sessions generate a random signing secret via node -e "console.log(require('crypto').randomBytes(48).toString('hex'))" and set JWT_SECRET in the API environment or .env. Blank generates a fresh key at API startup.

Optional provider mode sends the report and two approved actions to a trusted OpenAI-compatible endpoint. Use only synthetic input. Set LLM_URL to the complete HTTPS chat completions URL, LLM_MODEL to the deployed model identifier and LLM_KEY to its bearer key. Restart ai with docker compose up -d --force-recreate ai. Check the mode displayed in Investigation. Empty credentials, invalid choices, malformed responses and timeouts use the primary action locally. Keep .env out of source control and screenshots. Leave keys unset for reproducible evaluation.
