// App shell: sign-in, navigation and the shared actions. Pages live in views.tsx, the HTTP client in api.ts.
import React, { useState, useEffect } from 'react'
import { Activity, LayoutDashboard, Inbox as InboxIcon, ScanSearch, Radio, BookOpen, ClipboardCheck } from 'lucide-react'
import { api, errorText, Stats, Ticket, User } from './api'
import { Dashboard, Evaluation, Incidents, Inbox, Investigation, Knowledge, NewTicket } from './views'
import './style.css'

const pages = ['Dashboard', 'Ticket Inbox', 'AI Investigation', 'Incident Intelligence', 'Knowledge Base', 'Evaluation & Audit']
const icons = [LayoutDashboard, InboxIcon, ScanSearch, Radio, BookOpen, ClipboardCheck]

export default function App({ demoTicket }: { demoTicket?: string }) {
  const [user, setUser] = useState<User | undefined>(demoTicket ? {name: 'Guest', role: 'demo'} : undefined)
  const [page, go] = useState(0), [busy, setBusy] = useState(false), [error, warn] = useState(''), [notice, tell] = useState('')
  const [stats, setStats] = useState<Stats>(), [ticket, setTicket] = useState<Ticket>()

  async function run(fn: () => Promise<void>) {  // every action: show busy, catch errors, sign out on 401
    setBusy(true); warn(''); tell('')
    try { await fn() } catch (e: any) { if (e.response?.status === 401) setUser(undefined); warn(errorText(e)) } finally { setBusy(false) }
  }
  const refresh = async () => setStats((await api.get('/analytics')).data)
  const open = (id: string) => run(async () => { setTicket(id ? (await api.get('/tickets/' + id)).data : undefined); go(2) })
  useEffect(() => { if (user) run(refresh) }, [user])

  function login(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const action = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value || 'login'
    const data = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => v !== ''))
    run(async () => { const r = await api.post('/auth/' + action, data); api.defaults.headers.common.Authorization = 'Bearer ' + r.data.token; setUser(r.data.user) })
  }
  const submit = (data: object) => run(async () => { const r = await api.post('/tickets', data); setTicket(r.data); await refresh() })
  const vote = (value: string, comment: string) => run(async () => { await api.post('/feedback', { ticket_id: ticket!._id, value, comment: comment || undefined }); tell('Feedback recorded · ' + value) })
  const close = (assisted: boolean) => run(async () => { await api.post('/tickets/' + ticket!._id + '/resolve', { assisted }); setTicket((await api.get('/tickets/' + ticket!._id)).data); await refresh(); tell('Resolution recorded') })
  const evaluate = () => run(async () => { await api.post('/evaluate'); await refresh() })

  const status = <div aria-live="polite">{busy && <p className="text-teal-700">Processing…</p>}{error && <p className="text-red-700">{error}</p>}{notice && <p className="text-teal-700">{notice}</p>}</div>
  if (!user) return <main className="grid min-h-screen place-items-center bg-slate-950 p-5"><section className="w-full max-w-md p-8">
    <Activity size={36} color="#0d9488" /><h1>ResolveIQ</h1><p>From incident to evidence-backed resolution.</p>
    <form onSubmit={login} className="space-y-4"><input name="name" placeholder="Name (only for Create account)" /><input name="email" type="email" required placeholder="Work email" />
      <input name="password" type="password" minLength={10} required placeholder="Password · 10+ characters" />
      <button disabled={busy} className="primary" value="login">Sign in</button> <button disabled={busy} value="register">Create account</button></form>
    {status}<small>Local demo · synthetic data</small></section></main>

  return <div className="lg:flex min-h-screen">
    <aside className="lg:w-64 shrink-0 bg-slate-950 text-white p-5"><div className="flex items-center gap-3 text-xl font-bold mb-7"><Activity color="#2dd4bf" />ResolveIQ</div>
      <nav className="grid grid-cols-2 lg:grid-cols-1 gap-1">{pages.map((p, i) => { const Icon = icons[i]; return <button key={p} className={page === i ? 'bg-slate-800 text-teal-300' : ''} onClick={() => i === 2 && demoTicket && !ticket ? open(demoTicket) : go(i)}><Icon size={17} />{p}</button> })}
        <button onClick={() => location.reload()}>{demoTicket ? 'Reset demo' : 'Sign out (' + user.name + ', ' + user.role + ')'}</button></nav></aside>
    <main className="p-4 md:p-8 flex-1 min-w-0 max-w-7xl mx-auto space-y-5">
      <header className="flex flex-wrap justify-between gap-4 items-center"><div><small>IT OPERATIONS / SYNTHETIC DATA</small><h1>{pages[page]}</h1></div>
        <div><button disabled={busy} onClick={() => run(refresh)}>Refresh</button> <button className="primary" onClick={() => open(demoTicket || '')}>{demoTicket ? 'Investigate Outlook' : '+ New ticket'}</button></div></header>
      {demoTicket && <div className="rounded-xl bg-teal-50 text-teal-950 px-4 py-3">
        <b>Interactive demo</b> · Explore six recorded AI investigations in the ticket inbox. Changes stay in this tab until you reload.{' '}
        <a className="font-semibold underline" href="https://github.com/aftab-ansari2005/ResolveIQ#readme" target="_blank" rel="noreferrer">Run the full app</a>
      </div>}
      {status}
      {stats?.groups.some(g => g.major) && <button className="bg-amber-100 text-amber-900" onClick={() => go(3)}>Possible major incident · View alerts</button>}
      {page === 0 && stats && <Dashboard s={stats} />}
      {page === 1 && <Inbox open={open} />}
      {page === 2 && (ticket ? <Investigation key={ticket._id} t={ticket} busy={busy} vote={vote} close={close} /> : <NewTicket submit={submit} busy={busy} />)}
      {page === 3 && stats && <Incidents s={stats} open={open} />}
      {page === 4 && <Knowledge />}
      {page === 5 && stats && <Evaluation s={stats} user={user} run={evaluate} busy={busy} />}
    </main></div>
}
