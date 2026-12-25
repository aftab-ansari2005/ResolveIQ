// Unit tests always run. Integration tests need a real MongoDB: MONGO_URL_TEST=mongodb://127.0.0.1:27017 npm test
const test = require('node:test'), assert = require('node:assert/strict'), request = require('supertest'), http = require('node:http')
const { analytics } = require('./business.cjs')

test('Analytics: measured cohorts, latest feedback, no estimate without assisted data', () => {
  const row = { source: 'live', status: 'Resolved', created_at: new Date(0), resolved_at: new Date(600000), audit: [], ai: { decision: 'Escalate' } }
  const a = analytics([row, { ...row, assisted: true, resolved_at: new Date(240000), audit: ['Incorrect', 'Useful'].map(value => ({ type: 'feedback', value })) }])
  assert.equal(a.mttr, 7); assert.equal(a.manual, 10); assert.equal(a.ai, 4); assert.equal(a.estimate, 6)
  assert.equal(a.acceptance, 1); assert.equal(a.escalation, 1)
  assert.equal(analytics([row]).estimate, null)
})
test('Analytics: clusters come from AI-linked open tickets only', () => {
  const t = (id, cluster, status = 'Open') => ({ _id: id, source: 'live', status, cluster, service: 'Outlook', audit: [] })
  const a = analytics([t('A', 'A'), t('B', 'A'), t('C', 'A'), t('D', 'D'), t('E', 'E', 'Resolved')])
  assert.equal(a.groups.length, 1); assert.equal(a.groups[0].major, true); assert.equal(a.duplicates, 2)
})

const url = process.env.MONGO_URL_TEST
test('API integration (real MongoDB, stub AI service)', { skip: !url && 'set MONGO_URL_TEST' }, async t => {
  const fix = { classification: { priority: 'P2', confidence: .9, category: 'Email', subcategory: 'Connectivity', service: 'Outlook', intent: 'Restore service', assignment_group: 'Email Support' },
    decision: 'Analyst review', confidence: .93, similar: [{ ticket_id: 'INC-10001', description: 'd1' }], article: { ticket_id: 'KB-107', description: 'kb', resolution: 'Reconnect', alternative: 'Escalate' },
    resolution: 'Reconnect', citations: [{ id: 'KB-107', excerpt: 'kb' }, { id: 'INC-10001', excerpt: 'd1' }], alternatives: ['Escalate'], mode: 'Local extractive', reason: 'r' }
  let answer = fix
  const stub = http.createServer((req, res) => {  // fake AI: fixed answers, so the test is fast and repeatable
    let body = ''; req.on('data', c => body += c); req.on('end', () => {
      const out = req.url === '/ai/duplicates' ? (ids => ids.length > 1 ? [{ ids, parent: ids[0], service: 'Outlook', major: ids.length >= 3 }] : [])(JSON.parse(body).tickets.map(x => x.id))
        : req.url === '/health' ? { points: 1 } : answer
      res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(out))
    })
  }).listen(0)
  process.env.AI_URL = 'http://127.0.0.1:' + stub.address().port
  process.env.ADMIN_EMAIL = 'admin@test.io'; process.env.ADMIN_PASSWORD = 'AdminPass1234'
  const { MongoClient } = require('mongodb'), client = await new MongoClient(url).connect(), db = client.db('resolveiq_test_' + Date.now())
  const { configure, prepare } = require('./server.cjs')
  await prepare(db)
  const api = configure(db), auth = tok => ({ Authorization: 'Bearer ' + tok })
  try {
    await t.test('history is seeded and inbox filters work', async () => {
      assert.equal(await db.collection('tickets').countDocuments({ source: 'historical' }), 768)
    })
    let token
    await t.test('register, login, bad login, protected routes', async () => {
      await request(api).post('/api/auth/register').send({ email: 'bad', password: 'x' }).expect(400)
      await request(api).post('/api/auth/register').send({ name: 'Asha', email: 'asha@test.io', password: 'LongPassword1' }).expect(201)
      await request(api).post('/api/auth/register').send({ email: 'asha@test.io', password: 'LongPassword1' }).expect(409)
      await request(api).post('/api/auth/login').send({ email: 'asha@test.io', password: 'WrongPassword1' }).expect(401)
      token = (await request(api).post('/api/auth/login').send({ email: 'asha@test.io', password: 'LongPassword1' }).expect(200)).body.token
      await request(api).get('/api/tickets').expect(401)
      const page = (await request(api).get('/api/tickets?source=historical&priority=P1&limit=5').set(auth(token)).expect(200)).body
      assert.equal(page.items.length, 5); assert.ok(page.items.every(x => x.priority === 'P1')); assert.equal(page.total, 192)
    })
    await t.test('ticket lifecycle with duplicates, feedback, atomic resolve', async () => {
      const ids = []
      for (let i = 0; i < 3; i++) ids.push((await request(api).post('/api/tickets').set(auth(token)).send({ title: 'Outlook down', description: 'Mailbox offline' }).expect(201)).body._id)
      assert.match(ids[0], /^INC-5000\d$/)
      const third = (await request(api).get('/api/tickets/' + ids[2]).set(auth(token))).body
      assert.equal(third.cluster, ids[0]); assert.equal(third.major, true)
      await request(api).post('/api/feedback').set(auth(token)).send({ ticket_id: ids[0], value: 'Useful', comment: 'worked' }).expect(201)
      await request(api).post('/api/tickets/' + ids[0] + '/resolve').set(auth(token)).send({ assisted: true }).expect(204)
      await request(api).post('/api/tickets/' + ids[0] + '/resolve').set(auth(token)).send({ assisted: true }).expect(409)
      const a = (await request(api).get('/api/analytics').set(auth(token))).body
      assert.equal(a.assisted, 1); assert.equal(a.acceptance, 1); assert.ok(a.manual > 0)
    })
    await t.test('AI answers that fail evidence checks are rejected', async () => {
      answer = { ...fix, resolution: 'Invented fix', citations: [{ id: 'INC-99999', excerpt: 'made up' }] }
      await request(api).post('/api/tickets').set(auth(token)).send({ title: 'Outlook down', description: 'x x x' }).expect(502)
      answer = fix
    })
    await t.test('security: NoSQL injection, regex injection, forged tokens, deleted users', async () => {
      // NoSQL operator injection in a body and in the query string is rejected by Zod (400), never reaches MongoDB
      await request(api).post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } }).expect(400)
      await request(api).get('/api/tickets?status[$ne]=Open').set(auth(token)).expect(400)
      await request(api).get('/api/tickets/' + encodeURIComponent('{"$gt":""}')).set(auth(token)).expect(400)
      // Regex metacharacters are escaped: ".*" matches literally, not everything
      assert.equal((await request(api).get('/api/tickets?source=all&q=.*').set(auth(token))).body.total, 0)
      // Forged tokens: wrong secret, "alg: none", and a role claim the user doesn't have
      const jwt = require('jsonwebtoken')
      await request(api).get('/api/tickets').set(auth(jwt.sign({ sub: 'admin@test.io', role: 'admin' }, 'x'.repeat(48)))).expect(401)
      const none = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url') + '.' + Buffer.from('{"sub":"admin@test.io"}').toString('base64url') + '.'
      await request(api).get('/api/tickets').set(auth(none)).expect(401)
      // Unknown extra fields (mass assignment such as role) are rejected
      await request(api).post('/api/auth/register').send({ email: 'eve@test.io', password: 'LongPassword1', role: 'admin' }).expect(400)
      // A deleted user's token stops working immediately
      const tmp = (await request(api).post('/api/auth/register').send({ email: 'tmp@test.io', password: 'LongPassword1' }).expect(201)).body.token
      await db.collection('users').deleteOne({ _id: 'tmp@test.io' })
      await request(api).get('/api/tickets').set(auth(tmp)).expect(401)
      // Passwords are stored only as Argon2id hashes
      assert.match((await db.collection('users').findOne({ _id: 'asha@test.io' })).hash, /^\$argon2id\$/)
    })
    await t.test('roles and audit', async () => {
      await request(api).post('/api/evaluate').set(auth(token)).expect(403)
      await request(api).get('/api/audit').set(auth(token)).expect(403)
      const admin = (await request(api).post('/api/auth/login').send({ email: 'admin@test.io', password: 'AdminPass1234' }).expect(200)).body
      assert.equal(admin.user.role, 'admin')
      const actions = (await request(api).get('/api/audit').set(auth(admin.token)).expect(200)).body.map(e => e.action)
      assert.ok(['register', 'login', 'login_failed'].every(x => actions.includes(x)))
    })
  } finally { await db.dropDatabase(); await client.close(); stub.close() }
})
