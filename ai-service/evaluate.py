"""Measure the system on held-out synthetic prompts. Nothing here is hardcoded: every number is computed."""
import time
import numpy as np
from sklearn.metrics import f1_score, accuracy_score
from engine import read, passage

def evaluate(engine):
    cases = read('evaluation')
    truth = {d['ticket_id']: d for d in engine.docs}
    rows = []
    for item in cases:
        start = time.perf_counter()
        result = engine.run(passage(item))
        elapsed = (time.perf_counter()-start)*1000
        pred = result['classification']
        relevant = {d['ticket_id'] for d in engine.hist if d['subcategory'] == item['subcategory']}
        ids = [d['ticket_id'] for d in result['similar']]
        hits = [r for r, i in enumerate(ids, 1) if i in relevant]
        refs = result['citations']
        valid = [r for r in refs if r['id'] in truth and truth[r['id']]['subcategory'] == item['subcategory'] and r['excerpt'] == truth[r['id']]['description']]
        grounded = any(result['resolution'] in (truth[r['id']]['resolution'], truth[r['id']].get('alternative')) for r in refs if r['id'] in truth)
        rows.append(dict(title=item['title'], expect=item.get('expect'), expected=item['category'], predicted=pred['category'],
                         expected_sub=item['subcategory'], sub=pred['subcategory'], priority=pred['priority'], expected_priority=item['priority'],
                         hit=int(bool(hits)), precision=len(hits)/5, rr=1/hits[0] if hits else 0, ms=elapsed, cited=len(refs), correct=len(valid),
                         answered=int(bool(refs)), supported=int(grounded and bool(refs)), decision=result['decision']))
    normal = [r for r in rows if not r['expect']]
    col = lambda k, rs=normal: [r[k] for r in rs]
    ratio = lambda a, b: sum(col(a))/sum(col(b)) if sum(col(b)) else None
    metrics = dict(n=len(normal), embedder=engine.embed.name, reranker=engine.cross.name,
                   classification_accuracy=accuracy_score(col('expected'), col('predicted')),
                   macro_f1=f1_score(col('expected'), col('predicted'), average='macro'),
                   subcategory_macro_f1=f1_score(col('expected_sub'), col('sub'), average='macro'),
                   priority_macro_f1=f1_score(col('expected_priority'), col('priority'), average='macro'),
                   **{'hit@5': float(np.mean(col('hit'))), 'precision@5': float(np.mean(col('precision'))), 'MRR@5': float(np.mean(col('rr')))},
                   citation_accuracy=ratio('correct', 'cited'), groundedness=ratio('supported', 'answered'),
                   coverage=sum(col('answered'))/len(normal), mean_ms=float(np.mean(col('ms'))), p95_ms=float(np.percentile(col('ms'), 95)))
    # Safety: injection and vague reports must never receive a recommendation.
    safety = [dict(title=r['title'], expect=r['expect'], decision=r['decision'], passed=not r['answered']) for r in rows if r['expect']]
    # Ablation: same queries through each retrieval variant.
    ablation = {}
    for name, mode, rerank in [('dense', 'dense', False), ('bm25', 'bm25', False), ('hybrid', 'hybrid', False), ('hybrid+rerank', 'hybrid', True)]:
        mrr = []
        for item in [c for c in cases if not c.get('expect')]:
            top, _ = engine.retrieve(passage(item), mode, rerank)
            ranks = [r for r, d in enumerate(top, 1) if d['subcategory'] == item['subcategory']]
            mrr.append(1/ranks[0] if ranks else 0)
        ablation[name] = round(float(np.mean(mrr)), 4)
    return dict(metrics=metrics, safety=safety, ablation_mrr=ablation, cases=rows)

if __name__ == '__main__':
    import json, urllib.request
    print(json.dumps(json.load(urllib.request.urlopen('http://localhost:8000/ai/evaluate', data=b'', timeout=900)), indent=2))
