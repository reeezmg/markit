import { defineEventHandler, getQuery, getHeader, readRawBody, createError, setResponseStatus } from 'h3'
import { validSignature } from '../../features/connect/whatsapp/connect-whatsapp-security'
import { recordWhatsAppStatuses } from '../../features/connect/whatsapp/whatsapp-usage'

// Receive-only: acknowledge retries without AI, media downloads or replies.
export default defineEventHandler(async event => {
  if (event.node.req.method === 'GET') {
    const query = getQuery(event)
    const token = process.env.WHATSAPP_VERIFY_TOKEN || process.env.WHATSAPP_CONNECT_VERIFY_TOKEN
    if (token && query['hub.mode'] === 'subscribe' && query['hub.verify_token'] === token) return String(query['hub.challenge'] || '')
    setResponseStatus(event, 403)
    return 'Verification failed'
  }
  if (event.node.req.method === 'POST') {
    const raw = await readRawBody(event, 'utf8') || ''
    if (!raw) return { received: true }
    if (Buffer.byteLength(raw) > 2_000_000) throw createError({ statusCode: 413 })
    if (!validSignature(raw, getHeader(event, 'x-hub-signature-256') || '', process.env.WHATSAPP_APP_SECRET || '')) throw createError({ statusCode: 401, statusMessage: 'Invalid webhook signature' })
    let payload: any
    try { payload = JSON.parse(raw) } catch { throw createError({ statusCode: 400 }) }
    if (payload.object === 'whatsapp_business_account') {
      for (const entry of payload.entry || []) for (const change of entry.changes || []) {
        if (change.field === 'messages') await recordWhatsAppStatuses(change.value)
      }
    }
    return { received: true }
  }
  setResponseStatus(event, 405)
  return 'Method Not Allowed'
})
