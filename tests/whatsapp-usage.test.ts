import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Readable } from 'node:stream'
import { createEvent } from 'h3'
import { sendWithWhatsAppUsage, recordWhatsAppStatuses, usageFilters, readWhatsAppUsage } from '../apps/connect/server/features/connect/whatsapp/whatsapp-usage'
import usageHandler from '../apps/connect/server/api/whatsapp-usage.get'
import webhook from '../apps/connect/server/api/whatsapp/webhook'
import { createHmac } from 'node:crypto'
import { pool } from '../server/db'

const context = { companyId: 'company-a', actorId: 'staff-a', source: 'receipt' as const, sourceId: 'bill-a', recipient: '919999999999', template: 'invoice_1', senderPhoneId: 'phone-a' }
function fixture() {
  const writes: any[] = []
  return { writes, db: { query: async (sql: string, values?: any[]) => { writes.push({ sql, values }); return { rows: [], rowCount: 1 } } } }
}
test('intent is durable before provider access and accepted usage contains no message body or token', async () => {
  const f = fixture()
  const result = await sendWithWhatsAppUsage(context, async () => {
    assert.equal(f.writes.length, 1)
    assert.equal(JSON.parse(f.writes[0].values[4]).status, 'PENDING')
    return { messages: [{ id: 'wamid.a' }], token: 'private-token', body: 'private-body' }
  }, f.db)
  const outcome = JSON.parse(f.writes[1].values[2])
  assert.equal(outcome.status, 'ACCEPTED'); assert.equal(outcome.messageId, 'wamid.a')
  assert.equal(result.usageId, f.writes[0].values[0])
  assert.doesNotMatch(JSON.stringify(f.writes), /private-token|private-body/)
})
test('unavailable logging prevents sends; network ambiguity is UNKNOWN and never retried', async () => {
  let sends = 0
  await assert.rejects(sendWithWhatsAppUsage(context, async () => { sends++ }, { query: async () => { throw Error('database unavailable') } }), { statusCode: 503 })
  assert.equal(sends, 0)
  const f = fixture()
  await assert.rejects(sendWithWhatsAppUsage(context, async () => { sends++; throw Error('private network detail') }, f.db), { statusCode: 504 })
  assert.equal(sends, 1); assert.equal(JSON.parse(f.writes[1].values[2]).status, 'UNKNOWN')
  assert.doesNotMatch(JSON.stringify(f.writes), /private network detail/)
})
test('definite provider rejection logs only safe error codes', async () => {
  const f = fixture()
  await assert.rejects(sendWithWhatsAppUsage(context, async () => { throw { statusCode: 400, data: { error: { code: 131030, message: 'private-payload' } } } }, f.db), { statusCode: 502 })
  const data = JSON.parse(f.writes[1].values[2]); assert.equal(data.status, 'FAILED'); assert.equal(data.errorCode, 131030)
  assert.doesNotMatch(JSON.stringify(f.writes), /private-payload/)
})
test('a final audit failure preserves success with a tracking warning instead of resending', async () => {
  let queries = 0, sends = 0
  const previous = console.error
  console.error = () => {}
  try {
    const result = await sendWithWhatsAppUsage(context, async () => { sends++; return { messages: [{ id: 'wamid.a' }] } },
      { query: async () => { if (++queries === 2) throw Error('final audit failed'); return { rows: [] } } })
    assert.equal(result.trackingWarning, true); assert.equal(sends, 1); assert.equal(queries, 2)
  } finally { console.error = previous }
})
test('webhook events match sender and Meta ID, deduplicate replays and prevent delivery downgrades', async () => {
  const f = fixture(), timestamp = String(Math.floor(Date.now() / 1000))
  await recordWhatsAppStatuses({ metadata: { phone_number_id: 'phone-a' }, statuses: [
    { id: 'wamid.a', status: 'read', timestamp, pricing: { category: 'utility', billable: true, pricing_model: 'PMP', secret: 'private' } },
    { id: 'wamid.a', status: 'sent', timestamp }, { id: 'bad', status: 'invented', timestamp },
  ] }, f.db)
  assert.equal(f.writes.length, 2); assert.deepEqual(f.writes[0].values.slice(0, 4), ['wamid.a', 'phone-a', 5, 'READ'])
  assert.equal(f.writes[1].values[2], 2)
  assert.match(f.writes[0].sql, /statusRank/); assert.match(f.writes[0].sql, /AND NOT COALESCE/)
  assert.doesNotMatch(JSON.stringify(f.writes), /private/)
})
test('India date boundaries and company filters apply to every usage source', async () => {
  const filters = usageFilters({ from: '2026-11-01', to: '2026-11-30', page: '2' })
  assert.equal(filters.start.toISOString(), '2026-10-31T18:30:00.000Z'); assert.equal(filters.end.toISOString(), '2026-11-30T18:30:00.000Z')
  assert.throws(() => usageFilters({ from: '2026-02-30' }), { statusCode: 400 })
  assert.throws(() => usageFilters({ source: 'anything' }), { statusCode: 400 })
  const queries: any[] = []
  await readWhatsAppUsage('company-b', { from: '2026-11-01', to: '2026-11-30', source: 'ecommerce-otp', page: 2 }, { query: async (sql, args) => { queries.push({ sql, args }); return { rows: [{ total: 0 }] } } })
  assert.equal(queries.length, 2)
  for (const q of queries) { assert.equal(q.args[0], 'company-b'); assert.equal(q.args[3], 'ecommerce-otp'); assert.match(q.sql, /company_id=\$1/); assert.doesNotMatch(q.sql, /SELECT\s+(?:m\.)?content[,\s]/i) }
  assert.equal(queries[1].args[5], 50)
})
test('usage API rejects non-managers and unauthorized companies', async () => {
  const previous = (globalThis as any).requireAuthSession
  function event(company: string) { const req: any = Readable.from([]); req.url = '/api/whatsapp-usage'; req.method = 'GET'; req.headers = { 'x-company-id': company }; const e = createEvent(req, { setHeader() {} } as any); e.context.authorizedCompanyIds = Promise.resolve(['company-a']); return e }
  try {
    ;(globalThis as any).requireAuthSession = async () => ({ data: { id: 'staff', companyId: 'company-a', role: 'biller' } })
    await assert.rejects(usageHandler(event('company-a')), { statusCode: 403 })
    ;(globalThis as any).requireAuthSession = async () => ({ data: { id: 'admin', companyId: 'company-a', role: 'admin' } })
    await assert.rejects(usageHandler(event('company-b')), { statusCode: 403 })
  } finally { (globalThis as any).requireAuthSession = previous }
})
test('only signed legacy webhooks can update usage; they never reply', async () => {
  const previous = process.env.WHATSAPP_APP_SECRET, query = pool.query, fetch = globalThis.fetch
  process.env.WHATSAPP_APP_SECRET = 'usage-test-secret'
  let writes = 0
  ;(pool as any).query = async () => { writes++; return { rows: [] } }
  globalThis.fetch = (async () => { throw Error('Webhook must never send') }) as any
  const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'phone-a' }, statuses: [{ id: 'wamid.a', status: 'delivered', timestamp: String(Math.floor(Date.now() / 1000)) }] } }] }] })
  function event(valid: boolean) { const req: any = Readable.from([Buffer.from(raw)]); req.method = 'POST'; req.url = '/api/whatsapp/webhook'; req.headers = { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(raw)), 'x-hub-signature-256': 'sha256=' + createHmac('sha256', valid ? 'usage-test-secret' : 'wrong').update(raw).digest('hex') }; return createEvent(req, { setHeader() {} } as any) }
  try { await assert.rejects(webhook(event(false)), { statusCode: 401 }); assert.equal(writes, 0); assert.deepEqual(await webhook(event(true)), { received: true }); assert.equal(writes, 1) }
  finally { pool.query = query; globalThis.fetch = fetch; if (previous === undefined) delete process.env.WHATSAPP_APP_SECRET; else process.env.WHATSAPP_APP_SECRET = previous }
})
