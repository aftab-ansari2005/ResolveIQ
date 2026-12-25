import os, hmac
from contextlib import asynccontextmanager
from datetime import datetime
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, ConfigDict
from engine import Engine, passage
from evaluate import evaluate

@asynccontextmanager
async def lifespan(app):
    app.state.engine = Engine()  # train, embed and index once at startup
    yield

def internal_key(x_internal_key: str = Header(default='')):
    """If AI_KEY is set, only callers that know it (the Node API) may use the AI endpoints."""
    key = os.getenv('AI_KEY', '')
    if key and not hmac.compare_digest(x_internal_key, key): raise HTTPException(401, 'Invalid internal key')

app = FastAPI(title='ResolveIQ AI', lifespan=lifespan, dependencies=[Depends(internal_key)])

class Ticket(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(min_length=3, max_length=1800)
    service: str = Field(default='', max_length=80)
    symptoms: str = Field(default='', max_length=250)
    error_code: str = Field(default='', max_length=40)

class Report(BaseModel):
    id: str = Field(max_length=40)
    title: str = Field(max_length=160)
    description: str = Field(max_length=1800)
    created_at: datetime  # validated date: bad input gets 422, not a crash

class Batch(BaseModel):
    tickets: list[Report] = Field(max_length=300)
    window_min: int = Field(default=30, ge=1, le=1440)

@app.get('/health')
def health():
    e = app.state.engine
    return dict(index=e.name, points=e.db.count(e.name, exact=True).count, embedder=e.embed.name, reranker=e.cross.name)

@app.post('/ai/evaluate')
def benchmark():
    e = app.state.engine
    if not e.lock.acquire(False): raise HTTPException(409, 'Busy')
    try: return evaluate(e)
    finally: e.lock.release()

@app.post('/ai/duplicates')
def duplicates(batch: Batch):
    return app.state.engine.duplicates([t.model_dump(mode='json') for t in batch.tickets], batch.window_min)

def register(stage):
    @app.post('/ai/'+stage, name=stage)
    def process(ticket: Ticket):
        return app.state.engine.run(passage(ticket.model_dump()), stage)

for stage in ['classify', 'retrieve', 'recommend', 'investigate']:
    register(stage)
