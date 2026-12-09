import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { createApp, createRouter, eventHandler, getHeader, createError, toNodeListener } from 'h3'
import { pool } from '../server/db'
import handler from '../apps/connect/server/api/connect/instagram/[action]'
import callback from '../apps/connect/server/api/connect/instagram/callback.get'
import { instagramScopes } from '../apps/connect/server/features/connect/instagram/connect-instagram'

test('Instagram HTTP flow: scoped OAuth, encrypted credentials, inbox ownership, safe replies and disconnect (all external I/O mocked)', async t => {
  const originalFetch = globalThis.fetch, previousEnv = { ...process.env }, previousQuery = pool.query, previousConnect = pool.connect, previousAuth = (globalThis as any).requireAuthSession
  Object.assign(process.env, { INSTAGRAM_APP_ID: '12345', INSTAGRAM_APP_SECRET: 'instagram-app-secret', INSTAGRAM_ENCRYPTION_KEY: 'dedicated-instagram-key-at-least-32-characters', INSTAGRAM_GRAPH_VERSION: 'v27.0', INSTAGRAM_VERIFY_TOKEN: 'test-instagram-verification' })
  let row: any = null, missing = false, mode = 'ok', sends = 0, account = '100', inbound = Date.now() - 1000
  const replies = new Map<string, any>(), sqlCalls: string[] = [], metaCalls: string[] = []
  const result = (rows: any[] = []) => ({ rows, rowCount: rows.length })
  async function query(sql: string, args: any[] = []): Promise<any> {
    sqlCalls.push(sql)
    assert.ok(!/\b(CREATE|ALTER|DROP|TRUNCATE)\b/i.test(sql), 'No DDL is allowed')
    if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(sql) || sql.includes('pg_advisory_xact_lock')) return result()
    if (sql.includes('LIMIT 0')) { if (missing) throw Object.assign(new Error('missing table'), { code: '42P01' }); return result() }
    if (sql.startsWith('SELECT * FROM connect_instagram_connections')) return result(row?.company_id === args[0] ? [row] : [])
    if (sql.startsWith('SELECT MAX(created_at)')) return result([{ received_at: null }])
    if (sql.startsWith('INSERT INTO connect_instagram_connections')) {
      row = { id: row?.id || args[0], company_id: args[1], instagram_id: args[2], username: args[3], token: args[4], active: true, expires_at: args[5], refreshed_at: new Date() }
      return result()
    }
    if (sql.startsWith('SELECT * FROM connect_instagram_replies')) return result(replies.has(args[0]) ? [replies.get(args[0])] : [])
    if (sql.startsWith('INSERT INTO connect_instagram_replies')) {
      assert.ok(!replies.has(args[0]))
      replies.set(args[0], { id: args[0], connection_id: args[1], conversation_id: args[2], recipient_id: args[3], text: args[4], status: 'PENDING', actor_id: args[5] }); return result()
    }
    if (sql.startsWith('UPDATE connect_instagram_replies')) { Object.assign(replies.get(args[0]), { status: args[1], meta_id: args[2] }); return result() }
    if (sql.startsWith('UPDATE connect_instagram_connections SET active=false')) { row.active = false; row.token = ''; return result() }
    if (sql.startsWith('UPDATE connect_instagram_connections SET token=')) { row.token = args[1]; row.expires_at = args[2]; row.refreshed_at = new Date(); return result() }
    throw new Error('Unexpected fixture SQL: ' + sql)
  }
  ;(pool as any).query = query; (pool as any).connect = async () => ({ query, release() {} })
  ;(globalThis as any).requireAuthSession = async (event: any) => {
    const role = getHeader(event, 'x-test-role') || 'admin'
    if (role === 'anonymous') throw createError({ statusCode: 401 })
    return { data: { id: getHeader(event, 'x-test-user') || 'admin-a', companyId: 'company-a', role } }
  }
  globalThis.fetch = (async (input: any, options: any = {}) => {
    const url = new URL(String(input))
    if (url.hostname === '127.0.0.1') return originalFetch(input, options)
    metaCalls.push(url.pathname)
    let payload: any
    if (url.hostname === 'api.instagram.com') {
      assert.equal(options.body.get('client_secret'), 'instagram-app-secret')
      payload = { data: [{ access_token: 'short-secret', permissions: mode === 'no-permission' ? instagramScopes.slice(0, 1).join(',') : instagramScopes.join(',') }] }
    } else if (url.pathname === '/access_token' || url.pathname === '/refresh_access_token') payload = { access_token: 'long-secret-token', expires_in: 5184000 }
    else if (url.pathname === '/v27.0/me') payload = { user_id: account, username: 'sample_shop', account_type: 'BUSINESS' }
    else if (url.pathname === '/v27.0/100/subscribed_apps') {
      assert.equal(url.searchParams.get('subscribed_fields'), 'messages,messaging_seen')
      assert.equal(options.method, 'POST'); payload = { success: true }
    }
    else if (url.pathname === '/v27.0/100/conversations') {
      assert.equal(options.headers.Authorization, 'Bearer long-secret-token')
      payload = { data: [{ id: 'thread-one', updated_time: new Date().toISOString(), participants: { data: [{ id: '100', username: 'sample_shop' }, { id: '200', username: 'customer' }] } }], paging: { next: 'https://graph.instagram.com/?access_token=SECRET', cursors: { after: 'safe-cursor' } } }
    } else if (url.pathname === '/v27.0/thread-one') payload = { messages: { data: [{ id: 'inbound', from: { id: '200' }, message: 'Is this available?', created_time: new Date(inbound).toISOString() }] } }
    else if (url.pathname === '/v27.0/100/messages') {
      sends++
      assert.deepEqual(JSON.parse(options.body), { recipient: { id: '200' }, message: { text: 'Yes, available.' } })
      if (mode === 'timeout') throw new Error('private url with long-secret-token')
      payload = { message_id: 'message-' + sends }
    } else throw new Error('Unexpected Meta path: ' + url.pathname)
    return new Response(JSON.stringify(payload), { status: 200 })
  }) as any
  const app = createApp(), router = createRouter()
  app.use(eventHandler(event => { event.context.authorizedCompanyIds = Promise.resolve(['company-a']) }))
  router.get('/api/connect/instagram/callback', callback)
  router.use('/api/connect/instagram/:action', handler); app.use(router)
  const server = createServer(toNodeListener(app))
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${(server.address() as any).port}`, httpsOrigin = origin.replace('http:', 'https:')
  process.env.INSTAGRAM_REDIRECT_URI = httpsOrigin + '/api/connect/instagram/callback'
  t.after(async () => {
    globalThis.fetch = originalFetch; (pool as any).query = previousQuery; (pool as any).connect = previousConnect; (globalThis as any).requireAuthSession = previousAuth
    for (const key of Object.keys(process.env)) if (!(key in previousEnv)) delete process.env[key]
    Object.assign(process.env, previousEnv)
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()))
  })
  let cookie = ''
  async function request(action: string, method = 'GET', body?: any, headers: any = {}) {
    const response = await fetch(origin + '/api/connect/instagram/' + action, { method, redirect: 'manual', headers: { 'x-forwarded-proto': 'https', origin: httpsOrigin, cookie, 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
    const setCookie = response.headers.get('set-cookie'); if (setCookie) cookie = setCookie.split(';')[0]
    const content = await response.text()
    return { status: response.status, data: response.headers.get('content-type')?.includes('json') ? JSON.parse(content) : content, headers: response.headers }
  }
  async function start() {
    const response = await request('start', 'POST', {})
    assert.equal(response.status, 200)
    const url = new URL(response.data.url)
    assert.equal(url.origin, 'https://www.instagram.com'); assert.equal(url.searchParams.get('scope'), instagramScopes.join(','))
    assert.ok(!response.data.url.includes('secret')); assert.match(response.headers.get('set-cookie')!, /HttpOnly/i); assert.match(response.headers.get('set-cookie')!, /Secure/i)
    return url.searchParams.get('state')!
  }
  const finish = (state: string, headers = {}) => request('callback?state=' + state + '&code=test-code', 'GET', undefined, headers)
  assert.equal((await request('status', 'GET', undefined, { 'x-test-role': 'anonymous' })).status, 401)
  assert.equal((await request('status', 'GET', undefined, { 'x-test-role': 'user' })).status, 403)
  assert.equal((await request('status', 'GET', undefined, { 'x-company-id': 'company-b' })).status, 403)
  assert.equal((await request('start', 'POST', {}, { origin: 'https://evil.example' })).status, 403)
  missing = true; assert.equal((await request('status')).data.schemaReady, false); assert.equal((await request('start', 'POST', {})).status, 503); missing = false
  let state = await start()
  const wrong = await finish('wrong'); assert.match(wrong.headers.get('location')!, /instagram=failed/); assert.equal(metaCalls.length, 0)
  state = await start(); assert.match((await finish(state, { 'x-test-user': 'other-admin' })).headers.get('location')!, /failed/); assert.equal(metaCalls.length, 0)
  state = await start(); mode = 'no-permission'; assert.match((await finish(state)).headers.get('location')!, /failed/); assert.equal(row, null)
  mode = 'ok'; state = await start()
  const finished = await finish(state); assert.match(finished.headers.get('location')!, /entryCompany=company-a&instagram=connected/)
  assert.ok(row.token && !row.token.includes('long-secret-token'))
  const replayCalls = metaCalls.length
  assert.match((await finish(state)).headers.get('location')!, /failed/); assert.equal(metaCalls.length, replayCalls)
  const status = await request('status'); assert.equal(status.data.connection.username, 'sample_shop'); assert.ok(!JSON.stringify(status.data).includes('token'))
  assert.equal(status.data.webhook.configured, true)
  assert.equal((await request('subscribe', 'POST', {})).status, 200)
  delete process.env.INSTAGRAM_VERIFY_TOKEN
  assert.equal((await request('subscribe', 'POST', {})).status, 503)
  process.env.INSTAGRAM_VERIFY_TOKEN = 'test-instagram-verification'
  const inbox = await request('conversations'); assert.equal(inbox.data.data[0].participants.length, 1); assert.equal(inbox.data.after, 'safe-cursor'); assert.ok(!JSON.stringify(inbox.data).includes('SECRET'))
  assert.equal((await request('messages?conversationId=foreign&recipientId=200')).status, 403)
  assert.equal((await request('messages?conversationId=..&recipientId=200')).status, 400)
  assert.equal((await request('messages?conversationId=thread-one&recipientId=200')).data.canReply, true)
  const message = { requestId: randomUUID(), conversationId: 'thread-one', recipientId: '200', text: 'Yes, available.' }
  assert.equal((await request('reply', 'POST', message)).data.status, 'ACCEPTED'); assert.equal(sends, 1)
  assert.equal((await request('reply', 'POST', message)).data.status, 'ACCEPTED'); assert.equal(sends, 1)
  assert.equal((await request('reply', 'POST', { ...message, text: 'changed' })).status, 409)
  assert.equal((await request('reply', 'POST', { ...message, requestId: randomUUID(), text: '😀'.repeat(251) })).status, 400)
  inbound = Date.now() - 86400001
  assert.equal((await request('reply', 'POST', { ...message, requestId: randomUUID() })).status, 409); assert.equal(sends, 1)
  inbound = Date.now() - 1000; mode = 'timeout'
  const uncertain = { ...message, requestId: randomUUID() }
  assert.equal((await request('reply', 'POST', uncertain)).data.status, 'UNKNOWN')
  assert.equal((await request('reply', 'POST', uncertain)).data.status, 'UNKNOWN'); assert.equal(sends, 2)
  mode = 'ok'
  assert.equal((await request('refresh', 'POST', {})).status, 409)
  row.refreshed_at = new Date(Date.now() - 86400001)
  assert.equal((await request('refresh', 'POST', {})).status, 200)
  state = await start(); account = '999'
  assert.match((await finish(state)).headers.get('location')!, /failed/); assert.equal(row.instagram_id, '100'); account = '100'
  row.expires_at = new Date(Date.now() - 1)
  assert.equal((await request('conversations')).status, 409)
  assert.equal((await request('disconnect', 'POST', {})).status, 200); assert.equal(row.token, '')
  assert.equal((await request('conversations')).status, 409)
  assert.equal((await request('status')).data.connection.active, false)
  assert.ok(sqlCalls.length > 0)
})
