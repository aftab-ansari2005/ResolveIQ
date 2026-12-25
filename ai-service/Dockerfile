FROM python:3.11-slim
WORKDIR /app/ai-service
ENV OMP_NUM_THREADS=2 HF_HOME=/models
COPY ai-service/requirements.txt .
RUN pip install --no-cache-dir torch==2.6.0 --index-url https://download.pytorch.org/whl/cpu && pip install --no-cache-dir -r requirements.txt
COPY datasets /app/datasets
COPY ai-service .
RUN python -m pytest -q
CMD ["uvicorn","main:app","--host","0.0.0.0","--port","8000"]
