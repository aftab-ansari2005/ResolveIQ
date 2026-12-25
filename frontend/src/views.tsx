// The six pages. Each receives data and callbacks from App (main.tsx); none of them stores state of its own beyond inputs.
import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { api, Doc, Stats, Ticket, User, min, pct } from './api'

export function Tiles({ items }: { items: Record<string, string | number | null> }) {
  return <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">{Object.entries(items).map(([k, v]) =>
    <section key={k}><small>{k}</small><div className="text-xl font-bold text-slate-900">{v ?? '—'}</div></section>)}</div>
}

function Source({ d }: { d: Doc }) {
  return <details className="border-t pt-3"><summary>{d.ticket_id} · {d.title}{d.status === 'Draft' && ' · DRAFT (never used as evidence)'}</summary>
    <p>{d.description}</p><p>{d.resolution}</p>
    {d.rerank != null && <small>Rerank {d.rerank} · BM25 {d.bm25?.toFixed(2)} · Cosine {d.cosine?.toFixed(2) ?? 'outside top 30'}</small>}</details>
}

export function Dashboard({ s }: { s: Stats }) {
  return <><Tiles items={{
    'Total tickets': s.total, 'Live / historical': s.live + ' / ' + s.historical, Open: s.open, Resolved: s.resolved,
    'Mean resolution': min(s.mttr), 'Manual baseline': min(s.manual), 'AI-assisted': min(s.ai) + ' (n=' + s.assisted + ')', 'Time saved (measured)': min(s.estimate),
    'Possible duplicates': s.duplicates, 'Useful ratings': pct(s.acceptance), 'Escalated': pct(s.escalation), 'Test accuracy': pct(Number(s.report?.metrics.classification_accuracy ?? NaN) || null)
  }} />
    {s.report && <section><h2>Retrieval quality by method (MRR@5, held-out set)</h2><ResponsiveContainer width="100%" height={220}>
      <BarChart data={Object.entries(s.report.ablation_mrr).map(([name, mrr]) => ({ name, mrr }))}><CartesianGrid vertical={false} stroke="#edf2f7" />
        <XAxis dataKey="name" /><YAxis domain={[0, 1]} /><Tooltip /><Bar dataKey="mrr" fill="#0f766e" radius={[6, 6, 0, 0]} maxBarSize={70} /></BarChart></ResponsiveContainer></section>}
    <p>All numbers come from stored timestamps. Baseline = historical + manually closed tickets. Time saved = (manual − assisted average) × assisted closures; it stays "—" until measured.</p></>
}

export function Inbox({ open }: { open: (id: string) => void }) {
  const [q, setQ] = useState(''), [status, setStatus] = useState(''), [priority, setPriority] = useState(''), [source, setSource] = useState('live'), [page, setPage] = useState(1)
  const [data, setData] = useState<{ items: Ticket[], total: number }>({ items: [], total: 0 })
  useEffect(() => {  // server-side search, filters and pagination
    const t = setTimeout(() => api.get('/tickets', { params: { q: q || undefined, status: status || undefined, priority: priority || undefined, source, page } }).then(r => setData(r.data)), 250)
    return () => clearTimeout(t)
  }, [q, status, priority, source, page])
  const select = (value: string, set: (v: string) => void, options: string[], label: string) =>
    <select value={value} onChange={e => { set(e.target.value); setPage(1) }}>{options.map(x => <option key={x} value={x}>{x || label}</option>)}</select>
  return <section>
    <div className="grid md:grid-cols-4 gap-2"><input type="search" placeholder="Search ID, title, symptoms or service" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />
      {select(source, setSource, ['live', 'historical', 'all'], '')}{select(status, setStatus, ['', 'Open', 'Resolved'], 'All statuses')}{select(priority, setPriority, ['', 'P1', 'P2', 'P3', 'P4'], 'All priorities')}</div>
    {!data.items.length && <p>No tickets match. Try changing the filters.</p>}
    {data.items.map(r => <button className="w-full text-left bg-white line" key={r._id} onClick={() => open(r._id)}><span className="tag">{r.priority}</span>
      <span className="flex-1">{r.title}<br /><small>{r._id} · {r.category} / {r.subcategory} · {r.service}{r.cluster && r.cluster !== r._id && ' · duplicate of ' + r.cluster}</small></span>{r.status}{r.ai && ' · ' + r.ai.decision}</button>)}
    <div className="line"><small>{data.total} tickets</small><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><button disabled={page * 25 >= data.total} onClick={() => setPage(page + 1)}>Next</button></div>
  </section>
}

export function NewTicket({ submit, busy }: { submit: (data: object) => void, busy: boolean }) {
  return <section><h2>Investigate a new report</h2><form className="space-y-4" onSubmit={e => { e.preventDefault(); submit(Object.fromEntries(new FormData(e.currentTarget))) }}>
    <input name="title" required minLength={3} maxLength={160} placeholder="Short title" />
    <textarea required minLength={3} maxLength={1800} name="description" rows={5} placeholder="Symptoms, impact and timing. Omit personal data and secrets." />
    <input name="service" maxLength={80} placeholder="Service (optional)" /><input name="error_code" maxLength={40} placeholder="Error code (optional)" />
    <button className="primary" disabled={busy}>Submit & investigate</button></form></section>
}

export function Investigation({ t, busy, vote, close }: { t: Ticket, busy: boolean, vote: (v: string, c: string) => void, close: (assisted: boolean) => void }) {
  const [comment, setComment] = useState(''), a = t.ai
  if (!a) return <section><small>{t._id} · historical</small><h2>{t.title}</h2><p>{t.description}</p><p><b>Resolution:</b> {t.resolution}</p></section>
  const c = a.classification
  return <>
    <section><small>{t._id} · {t.status}{t.cluster && ' · cluster ' + t.cluster + (t.major ? ' (possible major incident)' : '')}</small><h2>{t.title}</h2><p>{t.description}</p></section>
    {a.guardrail.injection && <section className="bg-red-50 text-red-800">Possible prompt injection detected. The LLM was not called and no fix is shown.</section>}
    <Tiles items={{ Category: c.category, Subcategory: c.subcategory, Priority: c.priority + ' (' + c.priority_source + ')', Service: c.service, Intent: c.intent, Team: c.assignment_group, 'Class confidence': pct(c.confidence) }} />
    <section className="border-t-4 border-t-teal-600"><span className="tag">{a.decision} · {pct(a.confidence)}</span>
      <h2>{a.resolution || 'Withheld · below 75% confidence, no fix is shown'}</h2>
      {a.alternatives.map(x => <p key={x}>Alternative · {x}</p>)}<p>{a.reason} · {a.mode}</p>
      {a.caps.map(x => <small key={x} className="block text-amber-700">Capped: {x}</small>)}
      {a.questions.length > 0 && <ul className="list-disc pl-5">{a.questions.map(x => <li key={x}>{x}</li>)}</ul>}
      {a.citations.map(x => <div key={x.id} className="line"><b>{x.id}</b>{x.excerpt}</div>)}
      <div className="line"><input value={comment} onChange={e => setComment(e.target.value)} placeholder="Optional feedback comment" />
        {['Useful', 'Incorrect', 'Unresolved'].map(x => <button disabled={busy} key={x} onClick={() => { vote(x, comment); setComment('') }}>{x}</button>)}</div>
      {t.status === 'Open' && <div className="line"><small>After confirming recovery</small><button disabled={busy} onClick={() => close(false)}>Close manually</button>
        {a.resolution && <button disabled={busy} className="primary" onClick={() => close(true)}>Close as assisted</button>}</div>}</section>
    <section><h2>Agent trace</h2>{a.trace.map(s => <p key={s.step}>{s.step} · {s.ms} ms</p>)}</section>
    <section><h2>Similar incidents and approved articles · check fit before use</h2>{[...a.similar, ...a.articles].map(d => <Source key={d.ticket_id} d={d} />)}</section></>
}

export function Incidents({ s, open }: { s: Stats, open: (id: string) => void }) {
  return <section><h2>AI-linked open reports · last 30 minutes</h2><p>Same service, close in time, similar meaning or same predicted issue. Three or more = possible major incident.</p>
    {!s.groups.length && <p>No active clusters.</p>}
    {s.groups.map(g => <div className="line" key={g.parent}><b>{g.service} · {g.major ? 'Possible major incident' : 'Possible duplicates'} · {g.ids.length} reports</b>
      {g.ids.map(id => <button key={id} onClick={() => open(id)}>{id}</button>)}</div>)}</section>
}

export function Knowledge() {
  const [docs, setDocs] = useState<Doc[]>([]), [q, setQ] = useState('')
  useEffect(() => { api.get('/knowledge').then(r => setDocs(r.data)) }, [])
  return <section><input type="search" placeholder="Search articles" value={q} onChange={e => setQ(e.target.value)} />
    <p>Knowledge-base articles · synthetic. Historical tickets are in the inbox under “historical”.</p>
    {docs.filter(d => [d.ticket_id, d.title, d.description, d.service].join(' ').toLowerCase().includes(q.toLowerCase())).map(d => <Source key={d.ticket_id} d={d} />)}</section>
}

export function Evaluation({ s, user, run, busy }: { s: Stats, user: User, run: () => void, busy: boolean }) {
  const [log, setLog] = useState<{ actor: string, action: string, at: string }[]>([])
  useEffect(() => { if (user.role === 'admin') api.get('/audit').then(r => setLog(r.data)) }, [user.role])
  const r = s.report
  return <><section><h2>Held-out synthetic benchmark</h2>
    {user.role === 'admin' ? <button className="primary" disabled={busy} onClick={run}>Run evaluation</button> : <small>{user.role === 'demo' ? 'Recorded offline benchmark. Run the full app to repeat the evaluation.' : 'Only admins can run the evaluation.'}</small>}
    {r && <>{r.at && <p>Last run {r.at}</p>}<Tiles items={Object.fromEntries(Object.entries(r.metrics).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v]))} />
      <h2>Safety cases</h2>{r.safety.map(x => <p key={x.title}>{x.passed ? 'PASS' : 'FAIL'} · {x.title} → {x.decision}</p>)}
      <details><summary>Per-case results</summary>{r.cases.map(c => <p key={c.title}>{c.title} · {c.expected} → {c.predicted} · P@5 {c.precision} · {c.decision}</p>)}</details></>}</section>
    <section><h2>Security audit log</h2>{user.role !== 'admin' && <small>Visible to admins only.</small>}{log.map((e, i) => <p key={i}>{e.action} · {e.actor} <small>{new Date(e.at).toLocaleString()}</small></p>)}</section></>
}
