import { defineEventHandler, getRouterParam, getQuery, readBody, createError } from 'h3'
import { pool } from '../../../../../../server/db'
import { connectCompany } from '../../../features/connect/whatsapp/connect-whatsapp'
import { instagramConfig, instagramGraph, instagramToken, instagramSetup, ensureInstagramSchema, publicInstagram, startInstagram, instagramConnection, instagramConversations, instagramMessages, instagramCursor, refreshInstagram, replyInstagram, withInstagramLock } from '../../../features/connect/instagram/connect-instagram'

export default defineEventHandler(async event => {
  const context = await connectCompany(event), action = getRouterParam(event, 'action'), method = event.method
  if (action === 'status' && method === 'GET') {
    let schemaReady = true
    try { await ensureInstagramSchema() } catch (error: any) { if (error.statusCode !== 503) throw error; schemaReady = false }
    const setup = instagramSetup()
    const row = schemaReady ? (await pool.query('SELECT * FROM connect_instagram_connections WHERE company_id=$1', [context.companyId])).rows[0] : null
    const lastEvent = row ? (await pool.query('SELECT MAX(created_at) AS received_at FROM connect_instagram_webhook_events WHERE connection_id=$1', [row.id])).rows[0]?.received_at || null : null
    return { setup, configured: Object.values(setup).every(Boolean), schemaReady, connection: publicInstagram(row), webhook: { configured: !!instagramConfig().verifyToken, path: '/api/connect/instagram/webhook', lastReceivedAt: lastEvent } }
  }
  await ensureInstagramSchema()
  if (action === 'start' && method === 'POST') return startInstagram(event, context)
  if (action === 'refresh' && method === 'POST') return refreshInstagram(context.companyId)
  if (action === 'subscribe' && method === 'POST') return withInstagramLock(context.companyId, async row => {
    if (!instagramConfig().verifyToken) throw createError({ statusCode: 503, statusMessage: 'Configure and verify the Instagram webhook first' })
    const result = await instagramGraph([row.instagram_id, 'subscribed_apps'], instagramToken(row), 'POST', undefined, { subscribed_fields: 'messages,messaging_seen' })
    if (result.success !== true) throw createError({ statusCode: 502, statusMessage: 'Instagram did not confirm the webhook subscription' })
    return { success: true }
  })
  if (action === 'disconnect' && method === 'POST') return withInstagramLock(context.companyId, async (row, db) => {
    await db.query("UPDATE connect_instagram_connections SET active=false,token='',updated_at=NOW() WHERE id=$1", [row.id])
    return { success: true }
  }, true)
  if (action === 'reply' && method === 'POST') {
    const body = await readBody(event) || {}
    if (JSON.stringify(body).length > 8000) throw createError({ statusCode: 413, statusMessage: 'Message is too large' })
    return replyInstagram(context.companyId, context.userId, body)
  }
  const row = await instagramConnection(context.companyId), query = getQuery(event)
  if (action === 'conversations' && method === 'GET') return instagramConversations(row, instagramCursor(query.after))
  if (action === 'messages' && method === 'GET') return instagramMessages(row, query.conversationId, query.recipientId)
  throw createError({ statusCode: 405, statusMessage: 'Unsupported Instagram action' })
})
