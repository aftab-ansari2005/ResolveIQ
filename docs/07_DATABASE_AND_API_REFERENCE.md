# 07 — Database and API reference

Full tables of collections, fields, indexes and every endpoint: **09_SYSTEM_EXPLAINED.md §3–4**. This page has request examples (PowerShell).

```powershell
$base='http://127.0.0.1:5173/api'          # through the UI proxy; or http://127.0.0.1:3000/api directly
Invoke-RestMethod "$base/health"
$s=Invoke-RestMethod "$base/auth/login" -Method Post -ContentType application/json -Body (@{email='admin@resolveiq.local';password='AdminDemo2026'}|ConvertTo-Json)
$h=@{Authorization="Bearer $($s.token)"}
$t=Invoke-RestMethod "$base/tickets" -Method Post -ContentType application/json -Headers $h -Body (@{title='Outlook disconnected';description='Entire team blocked. Email cannot connect to mailbox server. EX800'}|ConvertTo-Json)
$t._id; $t.ai.decision; $t.ai.resolution; $t.ai.citations
Invoke-RestMethod "$base/tickets?source=historical&priority=P1&limit=5" -Headers $h
Invoke-RestMethod "$base/feedback" -Method Post -ContentType application/json -Headers $h -Body (@{ticket_id=$t._id;value='Useful';comment='worked'}|ConvertTo-Json)
Invoke-RestMethod "$base/tickets/$($t._id)/resolve" -Method Post -ContentType application/json -Headers $h -Body (@{assisted=$true}|ConvertTo-Json)
Invoke-RestMethod "$base/analytics" -Headers $h
Invoke-RestMethod "$base/audit" -Headers $h
```

Python directly (no auth, loopback only): `Invoke-RestMethod http://127.0.0.1:8000/ai/investigate -Method Post -ContentType application/json -Body (@{title='VPN fails';description='Gateway reports VPN809'}|ConvertTo-Json)`

## Error format
Node: `{"error": "<message>"}` with 400 invalid input · 401 sign in again · 403 admin only · 404 not found · 409 conflict (email exists, already resolved) · 413 too large · 429 auth throttled · 502 AI answer failed evidence checks · 503 AI busy or starting. Python: 422 with Pydantic details, 409 evaluation already running.

## Example AI answer (abridged)
```json
{"classification":{"category":"Email","subcategory":"Connectivity","priority":"P2","priority_source":"impact rule","service":"Outlook","intent":"Restore service","confidence":0.93,"assignment_group":"Email Support"},
 "decision":"Analyst review","confidence":0.97,"resolution":"Check Exchange service health. Compare webmail and desktop. ...",
 "alternatives":["If the symptom persists, send sanitized diagnostics and timestamps to Email Support."],
 "citations":[{"id":"KB-107","excerpt":"Email cannot connect to mailbox server"},{"id":"INC-10314","excerpt":"Our department cannot work. ..."}],
 "questions":[],"caps":[],"guardrail":{"injection":false,"vague":false},"mode":"Local extractive",
 "trace":[{"step":"guard","ms":0.0},{"step":"classify","ms":4.9},{"step":"retrieve","ms":7.5},{"step":"verify","ms":0.0},{"step":"recommend","ms":0.0}]}
```
A withheld answer has `"resolution": null`, `"citations": []`, `"mode": "Withheld"` and usually `questions`.
