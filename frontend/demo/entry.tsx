import { createRoot } from 'react-dom/client'
import App from '../src/App'
import { api, Ticket } from '../src/api'
import { analytics } from '../../backend/business.cjs'
import history from '../../datasets/history.json'
import articles from '../../datasets/kb.json'
import report from '../../docs/evaluation-results.json'
import { tickets, groups } from './cases.json'

type Row = Ticket & { assisted?: boolean, resolved_at?: string }
const live: Row[] = tickets.map(({ id, title, description, ai }, i) => ({
  _id: id, title, description, ai, ...ai.classification, source: 'live',
  status: 'Open', audit: [], created_at: new Date(Date.now() - (tickets.length - i) * 60000).toISOString()
}))
const rows: Row[] = [
  ...live.slice().reverse(),
  ...history.slice().reverse().map(t => ({ ...t, _id: t.ticket_id, source: 'historical', audit: [] }))
]

function updateGroups() {
  for (const t of live) {
    const group = groups.find(g => g.ids.includes(t._id))
    const open = live.filter(r => r.status === 'Open' && group?.ids.includes(r._id))
    t.cluster = t.status === 'Open' && open.length > 1 ? open[0]._id : undefined
    t.major = Boolean(t.cluster) && open.length >= 3
  }
}
updateGroups()

// Only this entry point installs an in-memory adapter. No requests leave the tab.
api.defaults.adapter = async config => {
  const { url, params, method } = config
  const reply = (data: unknown) => ({ data, config, status: 200, statusText: 'OK', headers: {} })
  if (url === '/analytics') return reply({ ...analytics(rows), report })
  if (url === '/knowledge') return reply(articles)
  if (url === '/tickets' && method === 'get') {
    const { q = '', source, priority, status, page } = params
    const matches = rows.filter(t =>
      (source === 'all' || t.source === source) && (!priority || priority === t.priority) &&
      (!status || status === t.status) && [t._id, t.title, t.description, t.service]
        .some(v => v.toLowerCase().includes(q.toLowerCase())))
    return reply({ items: matches.slice((page - 1) * 25, page * 25), total: matches.length })
  }
  const body = config.data ? JSON.parse(config.data) : {}
  const ticket = rows.find(t => t._id === (body.ticket_id || url?.split('/')[2]))
  if (ticket && method === 'get') return reply({ ...ticket })
  if (ticket?.source === 'live' && method === 'post') {
    const at = new Date().toISOString()
    if (url === '/feedback') {
      ticket.audit.push({ type: 'feedback', actor: 'Guest', value: body.value, comment: body.comment, at })
      return reply(null)
    }
    if (url === '/tickets/' + ticket._id + '/resolve' && ticket.status === 'Open') {
      Object.assign(ticket, { status: 'Resolved', resolved_at: at, assisted: body.assisted })
      updateGroups()
      return reply(null)
    }
  }
  throw { response: { data: { error: 'This action requires the full app.' } } }
}

createRoot(document.getElementById('root')!).render(<App demoTicket={live[0]._id} />)
