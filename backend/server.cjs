// ResolveIQ API: identity, tickets, feedback, analytics, audit. Express 5 forwards async errors to the error handler.
const express = require('express'), helmet = require('helmet'), jwt = require('jsonwebtoken'), argon = require('argon2')
const { MongoClient } = require('mongodb'), { z } = require('zod'), { randomBytes } = require('node:crypto')
const { readFileSync } = require('node:fs'), { analytics } = require('./business.cjs')
const env = process.env, secret = env.JWT_SECRET || randomBytes(48).toString('hex')
if (secret.length < 32) throw Error('Use a long JWT secret')
const dummyHash = argon.hash(randomBytes(16).toString('hex'), { type: argon.argon2id })  // used when an email is unknown
const load = name => JSON.parse(readFileSync(__dirname + '/../datasets/' + name + '.json', 'utf8'))

// ---------- Input schemas (Zod): every request body is checked before use ----------
const field = n => z.string().trim().max(n)
const credentials = z.object({ name: field(80).min(2).optional(), email: z.string().trim().max(200).toLowerCase().pipe(z.email()), password: z.string().min(10).max(128) }).strict()
const ticketInput = z.object({ title: field(160).min(3), description: field(1800).min(3), service: field(80).optional(), error_code: field(40).optional(), symptoms: field(250).optional() }).strict()
const listQuery = z.object({ q: field(100).optional(), status: z.enum(['Open', 'Resolved']).optional(), priority: z.enum(['P1', 'P2', 'P3', 'P4']).optional(),
  source: z.enum(['live', 'historical', 'all']).default('live'), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) }).strict()
const ticketId = z.string().regex(/^INC-\d{5}$/)
// The AI answer is validated too: a fix must be an approved action and every citation must exist word for word.
const analysisSchema = z.object({
  classification: z.object({ priority: z.enum(['P1', 'P2', 'P3', 'P4']), confidence: z.number().min(0).max(1), category: z.string(), subcategory: z.string(), service: z.string(), intent: z.string(), assignment_group: z.string() }).loose(),
  decision: z.enum(['Analyst review', 'Verify alternatives', 'Request details', 'Escalate']), confidence: z.number().min(0).max(1),
  similar: z.array(z.object({ ticket_id: z.string(), description: z.string() }).loose()),
  article: z.object({ ticket_id: z.string(), description: z.string(), resolution: z.string(), alternative: z.string() }).loose().nullable(),
  resolution: z.string().nullable(), citations: z.array(z.object({ id: z.string(), excerpt: z.string() })), alternatives: z.array(z.string()), mode: z.string(), reason: z.string()
}).loose().refine(a => {
  if (!a.resolution) return a.citations.length === 0
  const docs = [...a.similar, a.article]
  return a.confidence >= .75 && a.article && [a.article.resolution, a.article.alternative].includes(a.resolution)
    && a.citations.some(c => c.id === a.article.ticket_id) && a.citations.every(c => docs.some(d => d && d.ticket_id === c.id && d.description === c.excerpt))
}, 'AI answer failed evidence checks')

// ---------- Calls to the Python AI service ----------
async function ai(action, data) {
  try {
    const r = await fetch((env.AI_URL || 'http://127.0.0.1:8000') + (action === 'health' ? '/health' : '/ai/' + action), {
      method: action === 'health' ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'X-Internal-Key': env.AI_KEY || '' }, body: data && JSON.stringify(data),
      signal: AbortSignal.timeout(action === 'evaluate' ? 900000 : 90000) })
    if (r.ok) { const out = await r.json(); return action === 'investigate' ? analysisSchema.parse(out) : out }
  } catch (e) { if (e instanceof z.ZodError) throw Object.assign(Error('AI answer rejected'), { status: 502 }) }
  throw Object.assign(Error('AI unavailable'), { status: 503 })
}

function configure(db) {
  const api = express(), users = db.collection('users'), tickets = db.collection('tickets'), audit = db.collection('audit')
  const reports = db.collection('reports'), counters = db.collection('counters')
  const log = (actor, action, target = null) => audit.insertOne({ actor, action, target, at: new Date() })  // security events
  const nextId = async () => 'INC-' + (await counters.findOneAndUpdate({ _id: 'ticket' }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' })).seq
  api.disable('x-powered-by')
  api.use(helmet(), express.json({ limit: '16kb' }))
  api.use('/api/auth', require('express-rate-limit').rateLimit({ windowMs: 60000, limit: 20 }))

  api.get('/api/health', async (req, res) => res.json({ mongo: (await db.command({ ping: 1 })).ok === 1, ai: await ai('health').catch(() => 'unavailable') }))

  // ---------- Identity: register / login ----------
  api.post('/api/auth/:action', async (req, res) => {
    const { name, email, password } = credentials.parse(req.body)
    let user
    if (req.params.action === 'register') {
      user = { _id: email, name: name || email.split('@')[0], role: 'analyst', hash: await argon.hash(password, { type: argon.argon2id }) }
      await users.insertOne(user)  // duplicate email -> 409 via the unique _id
      await log(email, 'register'); res.status(201)
    } else if (req.params.action === 'login') {
      user = await users.findOne({ _id: email })
      const valid = await argon.verify(user ? user.hash : await dummyHash, password)  // same work for unknown emails: no timing leak
      if (!user || !valid) { await log(email, 'login_failed'); return res.status(401).json({ error: 'Invalid credentials' }) }
      await log(email, 'login')
    } else return res.sendStatus(404)
    res.json({ token: jwt.sign({ sub: user._id, role: user.role }, secret, { expiresIn: '8h', algorithm: 'HS256' }), user: { name: user.name, role: user.role } })
  })
  api.use('/api', async (req, res, next) => {  // everything below needs a valid token AND an existing user
    let p
    try { p = jwt.verify((req.get('authorization') || '').replace(/^Bearer /, ''), secret, { algorithms: ['HS256'] }) } catch { p = null }
    const user = p && typeof p.sub === 'string' && await users.findOne({ _id: p.sub }, { projection: { role: 1 } })
    if (!user) return res.status(401).json({ error: 'Sign in again' })
    req.actor = user._id; req.role = user.role  // role comes from the database, not from the token
    next()
  })
  const adminOnly = (req, res, next) => req.role === 'admin' ? next() : res.status(403).json({ error: 'Admin only' })

  // ---------- Tickets ----------
  api.get('/api/tickets', async (req, res) => {
    const { q, status, priority, source, page, limit } = listQuery.parse(req.query), filter = {}
    if (source !== 'all') filter.source = source
    if (status) filter.status = status
    if (priority) filter.priority = priority
    if (q) { const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); filter.$or = ['_id', 'title', 'description', 'service'].map(k => ({ [k]: rx })) }
    const [items, total] = await Promise.all([tickets.find(filter).sort({ created_at: -1 }).skip((page - 1) * limit).limit(limit).toArray(), tickets.countDocuments(filter)])
    res.json({ items, total, page, limit })
  })
  api.get('/api/tickets/:id', async (req, res) => {
    const row = await tickets.findOne({ _id: ticketId.parse(req.params.id) })
    row ? res.json(row) : res.sendStatus(404)
  })
  api.post('/api/tickets', async (req, res) => {
    const input = ticketInput.parse(req.body), at = new Date(), analysis = await ai('investigate', input), c = analysis.classification
    const row = { _id: await nextId(), ...input, source: 'live', created_at: at, status: 'Open', category: c.category, subcategory: c.subcategory,
      priority: c.priority, service: input.service || c.service, ai: analysis, audit: [{ type: 'opened', actor: req.actor, at, value: analysis.decision }] }
    await tickets.insertOne(row)
    // Duplicate / major-incident check against open live reports from the last 30 minutes (best effort).
    const recent = await tickets.find({ source: 'live', status: 'Open', created_at: { $gte: new Date(at - 30 * 60000) } }).toArray()
    const groups = await ai('duplicates', { tickets: recent.map(t => ({ id: t._id, title: t.title, description: t.description, created_at: t.created_at.toISOString() })) }).catch(() => [])
    const group = groups.find(g => g.ids.includes(row._id))
    if (group) {
      await tickets.updateMany({ _id: { $in: group.ids } }, { $set: { cluster: group.parent, major: group.major } })
      Object.assign(row, { cluster: group.parent, major: group.major })
    }
    res.status(201).json(row)
  })
  api.post('/api/feedback', async (req, res) => {
    const { ticket_id, value, comment } = z.object({ ticket_id: ticketId, value: z.enum(['Useful', 'Incorrect', 'Unresolved']), comment: field(500).optional() }).strict().parse(req.body)
    const event = { type: 'feedback', value, comment, at: new Date(), actor: req.actor }
    const update = await tickets.updateOne({ _id: ticket_id, source: 'live' }, { $push: { audit: event } })
    update.matchedCount ? res.status(201).json(event) : res.sendStatus(404)
  })
  api.post('/api/tickets/:id/resolve', async (req, res) => {
    const { assisted } = z.object({ assisted: z.boolean() }).strict().parse(req.body)
    const at = new Date(), filter = { _id: ticketId.parse(req.params.id), status: 'Open' }  // atomic: only one analyst can close it
    if (assisted) filter['ai.resolution'] = { $type: 'string' }                         // "assisted" only if a fix was shown
    const result = await tickets.updateOne(filter, { $set: { status: 'Resolved', resolved_at: at, assisted }, $push: { audit: { type: 'resolved', actor: req.actor, at, value: assisted ? 'Assisted' : 'Manual' } } })
    res.sendStatus(result.matchedCount ? 204 : 409)
  })

  // ---------- Analytics, knowledge, evaluation, audit ----------
  api.get('/api/analytics', async (req, res) => res.json({ ...analytics(await tickets.find().toArray()), report: await reports.findOne({ _id: 'latest' }) }))
  api.get('/api/knowledge', (req, res) => res.json(load('kb')))
  api.post('/api/evaluate', adminOnly, async (req, res) => {
    const report = await ai('evaluate')
    report.at = new Date()
    await reports.replaceOne({ _id: 'latest' }, report, { upsert: true })
    await log(req.actor, 'evaluate'); res.json(report)
  })
  api.get('/api/audit', adminOnly, async (req, res) => res.json(await audit.find().sort({ at: -1 }).limit(100).toArray()))

  api.use((err, req, res, next) => {  // safe errors: details stay in the server log
    const status = err instanceof z.ZodError ? 400 : err.code === 11000 ? 409 : err.status || 500
    console.error('Request failed', req.path, status, status >= 500 ? err.message : '')
    res.status(status).json({ error: ({ 400: 'Check input fields', 409: 'Conflict', 502: 'AI answer failed evidence checks', 503: 'AI busy or starting. Check /api/health and retry.' })[status] || 'Request failed' })
  })
  return api
}

// ---------- Startup: indexes, historical seed, admin account ----------
async function prepare(db) {
  const tickets = db.collection('tickets')
  await tickets.createIndex({ source: 1, created_at: -1 })
  await tickets.createIndex({ source: 1, status: 1, priority: 1 })
  if (!await tickets.countDocuments({ source: 'historical' })) {
    await tickets.insertMany(load('history').map(({ ticket_id, created_at, resolved_at, ...t }) => ({ ...t, _id: ticket_id, source: 'historical',
      created_at: new Date(created_at), resolved_at: new Date(resolved_at), assisted: false, audit: [] })))
  }
  await db.collection('counters').updateOne({ _id: 'ticket' }, { $setOnInsert: { seq: 50000 } }, { upsert: true })
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    const email = env.ADMIN_EMAIL.toLowerCase()
    await db.collection('users').updateOne({ _id: email }, { $setOnInsert: { name: 'Admin', role: 'admin', hash: await argon.hash(env.ADMIN_PASSWORD, { type: argon.argon2id }) } }, { upsert: true })
  }
}
async function start() {
  const db = (await new MongoClient(env.MONGO_URL || 'mongodb://127.0.0.1:27017').connect()).db(env.MONGO_DB || 'resolveiq')
  await prepare(db)
  configure(db).listen(3000, env.HOST || '127.0.0.1', () => console.log('API on :3000'))
}
if (require.main === module) start().catch(e => { console.error('Check MongoDB:', e.message); process.exit(1) })
module.exports = { configure, prepare }
