import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Readable } from 'node:stream'
import { createEvent } from 'h3'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import ts from 'typescript'
import { sendWithWhatsAppUsage } from '../apps/connect/server/features/connect/whatsapp/whatsapp-usage'
import webhook from '../apps/connect/server/api/whatsapp/webhook'
import coupon from '../apps/connect/server/api/whatsapp/send-coupon-message.post'
import { requireManualWhatsAppOrigin } from '../apps/connect/server/features/connect/whatsapp/whatsapp-send-policy'

function event(method: string, origin?: string) {
  const req: any = Readable.from([])
  req.method = method
  req.url = '/api/whatsapp/webhook'
  req.headers = { host: 'markit.example', ...(origin ? { origin } : {}) }
  return createEvent(req, { setHeader() {} } as any)
}

test('repeated inbound messages and status callbacks produce acknowledgements without replies', async () => {
  let sends = 0
  const previousFetch = globalThis.fetch, previousNuxtFetch = (globalThis as any).$fetch
  const forbidden = () => { sends++; throw Error('Webhook must not send') }
  globalThis.fetch = forbidden as any
  ;(globalThis as any).$fetch = forbidden
  try {
    for (let n = 0; n < 5; n++) assert.deepEqual(await webhook(event('POST')), { received: true })
    assert.equal(sends, 0)
    assert.throws(() => coupon(event('POST')), { statusCode: 410 })
  } finally { globalThis.fetch = previousFetch; (globalThis as any).$fetch = previousNuxtFetch }
})

test('manual sender rejects missing or foreign Origin and accepts the software origin', () => {
  assert.throws(() => requireManualWhatsAppOrigin(event('POST')), { statusCode: 403 })
  assert.throws(() => requireManualWhatsAppOrigin(event('POST', 'https://foreign.example')), { statusCode: 403 })
  assert.doesNotThrow(() => requireManualWhatsAppOrigin(event('POST', 'http://markit.example')))
})

test('pending-payment sender checks authentication and source-company access before Meta', async () => {
  const require = createRequire(import.meta.url)
  let sends = 0, authorized = false, billFound = true
  const auditDb = { query: async () => ({ rows: [], rowCount: 1 }) }
  const modules: Record<string, any> = {
    '../../features/connect/whatsapp/whatsapp-usage': { sendWithWhatsAppUsage: (context: any, send: any) => sendWithWhatsAppUsage(context, send, auditDb) },
    h3: { ...require('h3'), defineEventHandler: (fn: any) => fn, readBody: async (e: any) => e.body },
    '../../features/connect/whatsapp/whatsapp-send-policy': { requireManualWhatsAppOrigin },
    '../../../../../server/utils/organizationReadScope': { getReadCompanyId: async () => {
      if (!authorized) throw Object.assign(Error('Unauthorized'), { statusCode: 401 })
      return 'company-a'
    } },
    '../../../../../server/db': { pool: { query: async (_sql: string, args: any[]) => {
      assert.deepEqual(Array.from(args), ['bill-a', 'company-a'])
      return { rows: billFound ? [{ id: 'bill-a' }] : [] }
    } } },
  }
  const source = readFileSync(new URL('../apps/connect/server/api/whatsapp/send-pending-template.post.ts', import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const exports: any = {}
  vm.runInNewContext(code, { exports, require: (id: string) => modules[id] ?? require(id), process: { env: {} },
    requireAuthSession: async () => ({ data: { id: 'staff' } }),
    $fetch: async () => { sends++; return { messages: [{ id: 'message-a' }] } }, console })
  const request: any = event('POST', 'http://markit.example')
  request.body = { receiptId: 'bill-a', phone: '9999999999' }
  await assert.rejects(exports.default(request), { statusCode: 401 })
  authorized = true; billFound = false
  await assert.rejects(exports.default(request), { statusCode: 404 })
  assert.equal(sends, 0)
  billFound = true
  assert.equal((await exports.default(request)).success, true)
  assert.equal(sends, 1)
})
