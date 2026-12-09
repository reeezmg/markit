import { randomBytes, randomUUID } from 'node:crypto'
import { createError, getCookie, setCookie, deleteCookie, getQuery, getRequestURL, type H3Event } from 'h3'
import { pool } from '../../../../../../server/db'
import { sealToken, openToken } from '../whatsapp/connect-whatsapp-security'
import { assertCompanyAccess } from '../../../../../../server/utils/companyRequestScope'
import { canManageConnect } from '../../../../features/connect/shell/utils/connect-access'

export const instagramScopes = ['instagram_business_basic', 'instagram_business_manage_messages']
const cookieName = 'markit-instagram-signup'
export function instagramConfig() {
  return { appId: process.env.INSTAGRAM_APP_ID || '', appSecret: process.env.INSTAGRAM_APP_SECRET || '',
    encryptionKey: process.env.INSTAGRAM_ENCRYPTION_KEY || '', redirectUri: process.env.INSTAGRAM_REDIRECT_URI || '',
    version: process.env.INSTAGRAM_GRAPH_VERSION || 'v27.0', verifyToken: process.env.INSTAGRAM_VERIFY_TOKEN || '' }
}
export function instagramSetup() {
  const cfg = instagramConfig()
  let redirect = false
  try { const url = new URL(cfg.redirectUri); redirect = url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/api/connect/instagram/callback' } catch {}
  return { app: /^\d+$/.test(cfg.appId) && !!cfg.appSecret, encryption: cfg.encryptionKey.length >= 32, redirect }
}
const configured = () => Object.values(instagramSetup()).every(Boolean)
// Dedicated key and domain label prevent sharing credential ciphertext with WhatsApp.
const encryptionSecret = () => {
  const key = instagramConfig().encryptionKey
  if (key.length < 32) throw createError({ statusCode: 503, statusMessage: 'Instagram connection encryption is not configured' })
  return `instagram:${key}`
}
export async function ensureInstagramSchema() {
  try {
    await pool.query('SELECT id,instagram_id,token,expires_at,refreshed_at FROM connect_instagram_connections LIMIT 0')
    await pool.query('SELECT id,connection_id,status FROM connect_instagram_replies LIMIT 0')
    await pool.query('SELECT id,connection_id,kind,meta_id,occurred_at FROM connect_instagram_webhook_events LIMIT 0')
  } catch (error: any) {
    if (['42P01', '42703'].includes(error.code)) throw createError({ statusCode: 503, statusMessage: 'Instagram database setup is pending' })
    throw error
  }
}
export function publicInstagram(row: any) {
  return row ? { username: row.username, instagramId: row.instagram_id, active: row.active, expiresAt: row.expires_at, refreshedAt: row.refreshed_at } : null
}
async function metaRequest(url: URL, init?: RequestInit) {
  let response: Response
  try { response = await fetch(url, { ...init, signal: AbortSignal.timeout(20000), redirect: 'error' }) }
  catch { throw createError({ statusCode: 504, statusMessage: 'Instagram did not confirm the request. Refresh the conversation before sending again.' }) }
  const result = await response.json().catch(() => ({})) as any
  if (!response.ok || result.error || result.error_type) throw createError({ statusCode: 502, statusMessage: `Instagram rejected the request (code ${Number(result.error?.code || result.code) || response.status}). Check account permissions and connection settings.` })
  return result
}
export function instagramGraph(path: string[], token: string, method = 'GET', body?: any, query: Record<string, string> = {}) {
  const version = instagramConfig().version
  if (!/^v\d+\.0$/.test(version)) throw createError({ statusCode: 503, statusMessage: 'Invalid Instagram API version' })
  const url = new URL(`https://graph.instagram.com/${version}/${path.map(encodeURIComponent).join('/')}`)
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
  return metaRequest(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
}
export function startInstagram(event: H3Event, context: { companyId: string; userId: string }) {
  if (!configured()) throw createError({ statusCode: 503, statusMessage: 'Complete Instagram login setup first' })
  const cfg = instagramConfig()
  if (new URL(cfg.redirectUri).origin !== getRequestURL(event).origin) throw createError({ statusCode: 400, statusMessage: 'Open Instagram Connect on the configured HTTPS site to continue' })
  const state = randomBytes(24).toString('hex')
  setCookie(event, cookieName, sealToken(JSON.stringify({ ...context, state, expires: Date.now() + 600000 }), encryptionSecret()), {
    httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/api/connect/instagram',
  })
  const url = new URL('https://www.instagram.com/oauth/authorize')
  for (const [key, value] of Object.entries({ client_id: cfg.appId, redirect_uri: cfg.redirectUri, response_type: 'code', scope: instagramScopes.join(','), state, force_reauth: 'true' })) url.searchParams.set(key, value)
  return { url: url.toString() }
}
function validId(value: unknown): value is string { return typeof value === 'string' && value.length > 0 && value.length <= 512 && /^[A-Za-z0-9_:.=+/-]+$/.test(value) && value !== '.' && value !== '..' }
export async function completeInstagram(event: H3Event) {
  const cfg = instagramConfig(), query = getQuery(event)
  let pending: any
  try { pending = JSON.parse(openToken(getCookie(event, cookieName) || '', encryptionSecret())) } catch {}
  deleteCookie(event, cookieName, { path: '/api/connect/instagram', secure: true, sameSite: 'lax' })
  if (!pending || pending.expires < Date.now() || typeof query.state !== 'string' || query.state !== pending.state) throw createError({ statusCode: 403, statusMessage: 'Instagram signup expired. Start again from Connect.' })
  const session = await requireAuthSession(event)
  if (session.data.id !== pending.userId || !canManageConnect(session.data.role)) throw createError({ statusCode: 403, statusMessage: 'Sign in with the same administrator to finish connecting' })
  await assertCompanyAccess(event, pending.companyId)
  const destination = (outcome: string) => `/connect/instagram?entryCompany=${encodeURIComponent(pending.companyId)}&instagram=${outcome}`
  if (query.error) return destination('cancelled')
  if (typeof query.code !== 'string' || !query.code || query.code.length > 4000) throw createError({ statusCode: 400, statusMessage: 'Instagram did not return a valid signup code' })
  await ensureInstagramSchema()
  if (!configured() || getRequestURL(event).origin !== new URL(cfg.redirectUri).origin) throw createError({ statusCode: 503, statusMessage: 'Instagram callback configuration changed. Start again.' })
  const shortResponse = await metaRequest(new URL('https://api.instagram.com/oauth/access_token'), { method: 'POST', body: new URLSearchParams({ client_id: cfg.appId, client_secret: cfg.appSecret, grant_type: 'authorization_code', redirect_uri: cfg.redirectUri, code: query.code }) })
  const short = shortResponse.data?.[0] || shortResponse
  const permissions = Array.isArray(short.permissions) ? short.permissions : String(short.permissions || '').split(',')
  if (!instagramScopes.every(permission => permissions.includes(permission)) || typeof short.access_token !== 'string') throw createError({ statusCode: 403, statusMessage: 'Grant Instagram profile and messaging permissions to connect' })
  const url = new URL('https://graph.instagram.com/access_token')
  for (const [key, value] of Object.entries({ grant_type: 'ig_exchange_token', client_secret: cfg.appSecret, access_token: short.access_token })) url.searchParams.set(key, value)
  const credential = await metaRequest(url)
  const expires = credentialExpiry(credential)
  const profileResponse = await instagramGraph(['me'], credential.access_token, 'GET', undefined, { fields: 'user_id,username,account_type' })
  const profile = profileResponse.data?.[0] || profileResponse
  if (!/^\d+$/.test(profile.user_id || '') || !profile.username || !['BUSINESS', 'MEDIA_CREATOR', 'CREATOR'].includes(String(profile.account_type).toUpperCase())) throw createError({ statusCode: 400, statusMessage: 'Connect an Instagram Business or Creator account' })
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`instagram:${pending.companyId}`])
    const old = (await db.query('SELECT * FROM connect_instagram_connections WHERE company_id=$1 FOR UPDATE', [pending.companyId])).rows[0]
    if (old && old.instagram_id !== profile.user_id) throw createError({ statusCode: 409, statusMessage: 'Reconnect the same Instagram account for this company' })
    await db.query(`INSERT INTO connect_instagram_connections (id,company_id,instagram_id,username,token,active,expires_at,refreshed_at,created_at,updated_at)
      VALUES ($1,$2,$3,$4,$5,true,$6,NOW(),NOW(),NOW()) ON CONFLICT (company_id) DO UPDATE SET username=EXCLUDED.username,token=EXCLUDED.token,active=true,expires_at=EXCLUDED.expires_at,refreshed_at=NOW(),updated_at=NOW()`,
    [randomUUID(), pending.companyId, profile.user_id, profile.username, sealToken(credential.access_token, encryptionSecret()), expires])
    await db.query('COMMIT')
  } catch (error: any) {
    await db.query('ROLLBACK')
    if (error.code === '23505') throw createError({ statusCode: 409, statusMessage: 'This Instagram account is already connected to another company' })
    throw error
  } finally { db.release() }
  return destination('connected')
}
function credentialExpiry(result: any) {
  if (typeof result.access_token !== 'string' || !result.access_token || result.access_token.length > 8000 || !Number.isFinite(result.expires_in) || result.expires_in <= 0) throw createError({ statusCode: 502, statusMessage: 'Instagram returned an invalid credential' })
  return new Date(Date.now() + result.expires_in * 1000)
}
export async function instagramConnection(companyId: string) {
  const row = (await pool.query('SELECT * FROM connect_instagram_connections WHERE company_id=$1', [companyId])).rows[0]
  if (!row?.active) throw createError({ statusCode: 409, statusMessage: 'Connect an Instagram account first' })
  if (new Date(row.expires_at).getTime() <= Date.now()) throw createError({ statusCode: 409, statusMessage: 'Instagram authorization expired. Reconnect the account.' })
  return row
}
export function instagramToken(row: any) { return openToken(row.token, encryptionSecret()) }
export function instagramCursor(value: unknown) {
  if (value === undefined) return ''
  if (typeof value !== 'string' || value.length > 2000) throw createError({ statusCode: 400, statusMessage: 'Invalid conversation cursor' })
  return value
}
export async function instagramConversations(row: any, after = '') {
  const result = await instagramGraph([row.instagram_id, 'conversations'], instagramToken(row), 'GET', undefined, {
    platform: 'instagram', fields: 'id,updated_time,participants', limit: '25', ...(after ? { after } : {}),
  })
  return { data: (result.data || []).map((item: any) => ({ id: item.id, updatedAt: item.updated_time,
    participants: (item.participants?.data || []).filter((person: any) => person.id !== row.instagram_id).map((person: any) => ({ id: person.id, username: person.username })) })),
  after: result.paging?.next ? result.paging?.cursors?.after || null : null }
}
export async function instagramMessages(row: any, conversationId: unknown, recipientId: unknown) {
  if (!validId(conversationId) || typeof recipientId !== 'string' || !/^\d{1,40}$/.test(recipientId) || recipientId === row.instagram_id) throw createError({ statusCode: 400, statusMessage: 'Select a customer conversation' })
  const token = instagramToken(row)
  // Resolve from the connected account, never trust an arbitrary browser object ID.
  const owned = await instagramGraph([row.instagram_id, 'conversations'], token, 'GET', undefined, { platform: 'instagram', user_id: recipientId })
  if (!(owned.data || []).some((item: any) => item.id === conversationId)) throw createError({ statusCode: 403, statusMessage: 'Conversation does not belong to this connected account' })
  const result = await instagramGraph([conversationId], token, 'GET', undefined, { fields: 'messages.limit(20){id,created_time,from,to,message}' })
  const data = (result.messages?.data || []).map((item: any) => ({ id: item.id, text: typeof item.message === 'string' ? item.message : '', createdAt: item.created_time,
    direction: item.from?.id === row.instagram_id ? 'outbound' : 'inbound', senderId: item.from?.id }))
  const inbound = data.filter((item: any) => item.senderId === recipientId).map((item: any) => new Date(item.createdAt).getTime()).filter(Number.isFinite)
  const lastInbound = Math.max(0, ...inbound), replyUntil = lastInbound ? new Date(lastInbound + 86400000).toISOString() : null
  return { data, replyUntil, canReply: lastInbound > 0 && lastInbound <= Date.now() && lastInbound + 86400000 > Date.now() }
}
export async function withInstagramLock<T>(companyId: string, work: (row: any, db: any) => Promise<T>, allowExpired = false) {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const row = (await db.query('SELECT * FROM connect_instagram_connections WHERE company_id=$1 FOR UPDATE', [companyId])).rows[0]
    if (!row?.active || (!allowExpired && new Date(row.expires_at).getTime() <= Date.now())) throw createError({ statusCode: 409, statusMessage: 'Reconnect Instagram before continuing' })
    const result = await work(row, db)
    await db.query('COMMIT')
    return result
  } catch (error) { await db.query('ROLLBACK'); throw error } finally { db.release() }
}
export async function refreshInstagram(companyId: string) {
  return withInstagramLock(companyId, async (row, db) => {
    if (Date.now() - new Date(row.refreshed_at).getTime() < 86400000) throw createError({ statusCode: 409, statusMessage: 'Instagram tokens can be refreshed after 24 hours. Reconnect if needed.' })
    const url = new URL('https://graph.instagram.com/refresh_access_token')
    url.searchParams.set('grant_type', 'ig_refresh_token'); url.searchParams.set('access_token', instagramToken(row))
    const result = await metaRequest(url), expires = credentialExpiry(result)
    await db.query('UPDATE connect_instagram_connections SET token=$2,expires_at=$3,refreshed_at=NOW(),updated_at=NOW() WHERE id=$1', [row.id, sealToken(result.access_token, encryptionSecret()), expires])
    return { success: true }
  })
}
export async function replyInstagram(companyId: string, userId: string, body: any) {
  if (typeof body.text !== 'string' || !body.text.trim() || Buffer.byteLength(body.text, 'utf8') > 1000 || !/^[0-9a-f-]{36}$/i.test(body.requestId || '')) throw createError({ statusCode: 400, statusMessage: 'Enter a message up to 1,000 bytes and a valid request ID' })
  // Commit intent before external I/O. An unknown outcome is never automatically resent.
  const attempt = await withInstagramLock(companyId, async (row, db) => {
    const previous = (await db.query('SELECT * FROM connect_instagram_replies WHERE id=$1', [body.requestId])).rows[0]
    if (previous) {
      if (previous.connection_id !== row.id || previous.conversation_id !== body.conversationId || previous.recipient_id !== body.recipientId || previous.text !== body.text) throw createError({ statusCode: 409, statusMessage: 'This request ID belongs to a different message' })
      return { previous: { status: previous.status, metaId: previous.meta_id } }
    }
    const thread = await instagramMessages(row, body.conversationId, body.recipientId)
    if (!thread.canReply) throw createError({ statusCode: 409, statusMessage: 'The 24-hour reply window is closed or cannot be verified. Ask the customer to message you again.' })
    await db.query(`INSERT INTO connect_instagram_replies (id,connection_id,conversation_id,recipient_id,text,status,actor_id) VALUES ($1,$2,$3,$4,$5,'PENDING',$6)`, [body.requestId, row.id, body.conversationId, body.recipientId, body.text, userId])
    return { previous: null }
  })
  if (attempt.previous) return attempt.previous
  return withInstagramLock(companyId, async (row, db) => {
    let status = 'UNKNOWN', metaId: string | null = null
    try {
      const result = await instagramGraph([row.instagram_id, 'messages'], instagramToken(row), 'POST', { recipient: { id: body.recipientId }, message: { text: body.text } })
      if (typeof result.message_id === 'string') { status = 'ACCEPTED'; metaId = result.message_id }
    } catch (error: any) { status = error.statusCode === 502 ? 'FAILED' : 'UNKNOWN' }
    await db.query('UPDATE connect_instagram_replies SET status=$2,meta_id=$3,updated_at=NOW() WHERE id=$1', [body.requestId, status, metaId])
    return { status, metaId }
  })
}
