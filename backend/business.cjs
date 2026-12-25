// Deterministic business metrics from stored timestamps. No AI is involved in any number here.
const minutes = rows => rows.length ? rows.reduce((a, t) => a + (new Date(t.resolved_at) - new Date(t.created_at)) / 60000, 0) / rows.length : null
const rate = (rows, fn) => rows.length ? rows.filter(fn).length / rows.length : null

// Open live tickets that the AI linked together (same `cluster` = id of the first report).
function clusters(tickets) {
  const groups = {}
  for (const t of tickets) if (t.source === 'live' && t.status === 'Open' && t.cluster) (groups[t.cluster] ||= { parent: t.cluster, ids: [], service: t.service, major: false }).ids.push(t._id)
  for (const g of Object.values(groups)) g.major = g.ids.length >= 3
  return Object.values(groups).filter(g => g.ids.length > 1)
}

function analytics(ts) {
  const live = ts.filter(t => t.source === 'live'), done = ts.filter(t => t.status === 'Resolved')
  const manualRows = done.filter(t => !t.assisted), assisted = done.filter(t => t.assisted)  // baseline = historical + manually closed live
  const manual = minutes(manualRows), ai = minutes(assisted), groups = clusters(ts)
  const ratings = live.map(t => t.audit.filter(e => e.type === 'feedback').at(-1)).filter(Boolean)  // latest rating per ticket
  return {
    total: ts.length, live: live.length, historical: ts.length - live.length, open: ts.filter(t => t.status === 'Open').length, resolved: done.length,
    mttr: minutes(done), manual, ai, assisted: assisted.length,
    estimate: manual === null || ai === null ? null : (manual - ai) * assisted.length,  // measured, never simulated
    duplicates: groups.reduce((a, g) => a + g.ids.length - 1, 0), groups,
    acceptance: rate(ratings, r => r.value === 'Useful'), escalation: rate(live.filter(t => t.ai), t => t.ai.decision === 'Escalate')
  }
}
module.exports = { analytics, clusters }
