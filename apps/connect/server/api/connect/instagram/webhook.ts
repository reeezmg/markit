import { defineEventHandler, getQuery, getHeader, readRawBody, setHeader, createError } from 'h3'
import { instagramConfig, ensureInstagramSchema } from '../../../features/connect/instagram/connect-instagram'
import { instagramWebhookSignature, instagramWebhookEvents, storeInstagramWebhookEvents } from '../../../features/connect/instagram/instagram-webhook'

export default defineEventHandler(async event => {
  const cfg = instagramConfig()
  setHeader(event, 'Cache-Control', 'no-store')
  if (event.method === 'GET') {
    const query = getQuery(event), challenge = query['hub.challenge']
    if (!cfg.verifyToken || query['hub.mode'] !== 'subscribe' || query['hub.verify_token'] !== cfg.verifyToken || typeof challenge !== 'string' || !/^\d{1,100}$/.test(challenge)) throw createError({ statusCode: 403, statusMessage: 'Webhook verification failed' })
    setHeader(event, 'Content-Type', 'text/plain; charset=utf-8')
    return challenge
  }
  if (event.method !== 'POST') throw createError({ statusCode: 405 })
  if (!cfg.appSecret) throw createError({ statusCode: 503, statusMessage: 'Instagram webhook signing is not configured' })
  const limit = 2_000_000
  if (Number(getHeader(event, 'content-length')) > limit) throw createError({ statusCode: 413 })
  const raw = await readRawBody(event, false) || Buffer.alloc(0)
  if (raw.byteLength > limit) throw createError({ statusCode: 413 })
  if (!instagramWebhookSignature(raw, getHeader(event, 'x-hub-signature-256') || '', cfg.appSecret)) throw createError({ statusCode: 401, statusMessage: 'Invalid webhook signature' })
  let payload: unknown
  try { payload = JSON.parse(raw.toString('utf8')) } catch { throw createError({ statusCode: 400, statusMessage: 'Invalid webhook JSON' }) }
  const events = instagramWebhookEvents(payload)
  if (events.length) {
    await ensureInstagramSchema()
    await storeInstagramWebhookEvents(events)
  }
  return { received: true }
})
