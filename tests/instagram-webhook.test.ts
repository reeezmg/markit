import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'
import { createApp, toNodeListener, createError } from 'h3'
import { pool } from '../server/db'
import webhook from '../apps/connect/server/api/connect/instagram/webhook'
import { instagramWebhookEvents, instagramWebhookSignature } from '../apps/connect/server/features/connect/instagram/instagram-webhook'

test('Instagram webhook verifies independently of database, authenticates raw bytes and deduplicates company-scoped metadata', async t => {
  const previousQuery = pool.query, previousConnect = pool.connect, previousEnv = { ...process.env }
  Object.assign(process.env, { INSTAGRAM_VERIFY_TOKEN: 'verify-instagram', INSTAGRAM_APP_SECRET: 'instagram-signing-secret' })
  let missing = false, active = true, failWrite = false, queries = 0, committed = 0
  const records = new Map<string, any>(), allArguments: any[] = []
  const result = (rows: any[] = []) => ({ rows, rowCount: rows.length })
  const query = async (sql: string, args: any[] = []) => {
    queries++; allArguments.push(args)
    assert.ok(!/\b(CREATE|ALTER|DROP|TRUNCATE)\b/i.test(sql), 'No DDL')
    if (sql.includes('LIMIT 0')) { if (missing) throw Object.assign(new Error('missing'), { code: '42P01' }); return result() }
    if (sql === 'BEGIN' || sql === 'ROLLBACK') return result()
    if (sql === 'COMMIT') { committed++; return result() }
    if (sql.startsWith('SELECT id FROM connect_instagram_connections')) return result(args[0] === '100' && active ? [{ id: 'connection-a' }] : [])
    if (sql.startsWith('INSERT INTO connect_instagram_webhook_events')) {
      if (failWrite) throw createError({ statusCode: 503, statusMessage: 'Storage unavailable' })
      for (const item of JSON.parse(args[1])) if (!records.has(item.id)) records.set(item.id, { connectionId: args[0], kind: item.kind, mid: item.meta_id, time: item.occurred_at })
      return result()
    }
    throw new Error('Unexpected SQL')
  }
  ;(pool as any).query = query; (pool as any).connect = async () => ({ query, release() {} })
  const app = createApp(); app.use(webhook)
  const server = createServer(toNodeListener(app))
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${(server.address() as any).port}`
  t.after(async () => {
    ;(pool as any).query = previousQuery; (pool as any).connect = previousConnect
    for (const key of Object.keys(process.env)) if (!(key in previousEnv)) delete process.env[key]
    Object.assign(process.env, previousEnv)
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()))
  })
  const sign = (raw: string) => 'sha256=' + createHmac('sha256', 'instagram-signing-secret').update(raw).digest('hex')
  const postRaw = (raw: string, signature = sign(raw)) => fetch(origin, { method: 'POST', body: raw, headers: { 'x-hub-signature-256': signature, 'content-type': 'application/json' } })
  const post = (body: any) => postRaw(JSON.stringify(body))
  const verify = (suffix = '') => fetch(origin + '?hub.mode=subscribe&hub.verify_token=verify-instagram&hub.challenge=123456' + suffix)
  missing = true
  const verification = await verify()
  assert.equal(verification.status, 200); assert.equal(await verification.text(), '123456')
  assert.match(verification.headers.get('content-type')!, /text\/plain/); assert.equal(queries, 0)
  assert.equal((await fetch(origin + '?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123')).status, 403)
  assert.equal((await verify('&hub.challenge=789')).status, 403)
  delete process.env.INSTAGRAM_VERIFY_TOKEN
  assert.equal((await verify()).status, 403); process.env.INSTAGRAM_VERIFY_TOKEN = 'verify-instagram'
  assert.equal((await fetch(origin, { method: 'PUT' })).status, 405)
  assert.equal((await postRaw('{}', 'sha256=bad')).status, 401)
  assert.equal((await postRaw('{')).status, 400)
  assert.equal((await postRaw('{} ', sign('{}'))).status, 401)
  assert.equal((await post({ object: 'instagram', entry: {} })).status, 400)
  assert.equal((await post({ object: 'page', entry: [] })).status, 200)
  assert.equal((await post({ object: 'instagram', entry: [] })).status, 200)
  assert.equal(queries, 0)
  const timestamp = Date.now() - 1000
  const event = { sender: { id: '200' }, recipient: { id: '100' }, timestamp, message: { mid: 'ig-message-one', text: 'PRIVATE CUSTOMER TEXT', attachments: [{ payload: { url: 'https://private.invalid/media' } }] } }
  const body = { object: 'instagram', entry: [{ id: '100', messaging: [event] }] }
  assert.equal((await post(body)).status, 503, 'Supported events must be retried while schema is unavailable')
  missing = false
  assert.equal((await post(body)).status, 200); assert.equal(records.size, 1)
  assert.equal((await post(body)).status, 200); assert.equal(records.size, 1, 'Duplicate delivery is idempotent')
  assert.equal((await postRaw(JSON.stringify(body, null, 2))).status, 200); assert.equal(records.size, 1, 'JSON formatting does not affect event identity')
  const events = [
    { ...event, message: { mid: 'ig-message-one', is_deleted: true } },
    { ...event, message: { mid: 'ig-echo', is_echo: true }, sender: { id: '100' }, recipient: { id: '200' } },
    { sender: { id: '200' }, recipient: { id: '100' }, timestamp, read: { mid: 'ig-echo' } },
  ]
  assert.equal((await post([{ object: 'instagram', entry: [{ id: '100', messaging: events }] }])).status, 200)
  assert.deepEqual([...records.values()].map(item => item.kind).sort(), ['DELETED', 'ECHO', 'MESSAGE', 'SEEN'])
  const size = records.size
  assert.equal((await post({ object: 'instagram', entry: [{ id: '999', messaging: [{ ...event, recipient: { id: '999' }, message: { mid: 'unknown-account' } }] }] })).status, 200)
  assert.equal(records.size, size, 'Unknown accounts never enter another company history')
  active = false
  assert.equal((await post({ object: 'instagram', entry: [{ id: '100', messaging: [{ ...event, message: { mid: 'disconnected' } }] }] })).status, 200)
  assert.equal(records.size, size); active = true
  assert.equal(instagramWebhookEvents({ object: 'instagram', entry: [{ id: '100', messaging: [{ ...event, recipient: { id: '300' } }, { ...event, timestamp: Date.now() + 900000 }, { ...event, message: { mid: 'false-echo', is_echo: true } }] }] }).length, 0)
  assert.equal(instagramWebhookSignature(Buffer.from('é'), sign('é'), 'instagram-signing-secret'), true)
  assert.equal(instagramWebhookSignature(Buffer.from('{}'), sign('{}'), 'wrong-secret'), false)
  assert.ok(!JSON.stringify(allArguments).includes('PRIVATE CUSTOMER TEXT'))
  assert.ok(!JSON.stringify(allArguments).includes('private.invalid'))
  failWrite = true; const before = committed
  assert.equal((await post(body)).status, 503); assert.equal(committed, before, 'Do not acknowledge failed persistence')
  failWrite = false
  const large = ' '.repeat(2_000_001)
  assert.equal((await postRaw(large)).status, 413)
})
