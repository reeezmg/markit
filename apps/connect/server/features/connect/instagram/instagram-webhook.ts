import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { createError } from 'h3'
import { pool } from '../../../../../../server/db'

export function instagramWebhookSignature(raw: Buffer, signature: string, secret: string) {
  if (!secret || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false
  return timingSafeEqual(createHmac('sha256', secret).update(raw).digest(), Buffer.from(signature.slice(7), 'hex'))
}
type InstagramEvent = { id: string; accountId: string; kind: string; metaId: string; occurredAt: Date }
const numericId = (value: unknown): value is string => typeof value === 'string' && /^\d{1,40}$/.test(value)
export function instagramWebhookEvents(payload: unknown): InstagramEvent[] {
  const envelopes = Array.isArray(payload) ? payload : [payload]
  if (envelopes.length > 1000) throw createError({ statusCode: 413 })
  const events: InstagramEvent[] = []
  let count = 0
  for (const envelope of envelopes) {
    if (!envelope || typeof envelope !== 'object') throw createError({ statusCode: 400, statusMessage: 'Invalid webhook payload' })
    if (envelope.object !== 'instagram') continue
    if (!Array.isArray(envelope.entry)) throw createError({ statusCode: 400, statusMessage: 'Invalid webhook entries' })
    for (const entry of envelope.entry) {
      if (++count > 2000) throw createError({ statusCode: 413 })
      if (!numericId(entry?.id)) continue
      // Other products/fields, including comments, do not enter the messaging path.
      if (entry.messaging === undefined) continue
      if (!Array.isArray(entry.messaging)) throw createError({ statusCode: 400, statusMessage: 'Invalid messaging events' })
      for (const item of entry.messaging) {
        if (++count > 2000) throw createError({ statusCode: 413 })
        const sender = item?.sender?.id, recipient = item?.recipient?.id, time = item?.timestamp
        if (!numericId(sender) || !numericId(recipient) || (sender !== entry.id && recipient !== entry.id)) continue
        if (typeof time !== 'number' || !Number.isSafeInteger(time) || time <= 0 || time > Date.now() + 300000) continue
        let kind: string, mid: unknown
        if (item.message?.mid) {
          mid = item.message.mid
          kind = item.message.is_deleted === true ? 'DELETED' : sender === entry.id ? 'ECHO' : 'MESSAGE'
          // An inbound echo flag must never be interpreted as a customer message.
          if (item.message.is_echo === true && sender !== entry.id) continue
        } else if (item.read?.mid) { kind = 'SEEN'; mid = item.read.mid }
        else continue
        if (typeof mid !== 'string' || !mid || mid.length > 512) continue
        // No text, customer identity, URLs, attachments, tokens or raw payload stored.
        const id = createHash('sha256').update(JSON.stringify([entry.id, kind, mid, time])).digest('hex')
        events.push({ id, accountId: entry.id, kind, metaId: mid, occurredAt: new Date(time) })
      }
    }
  }
  return events
}
export async function storeInstagramWebhookEvents(events: InstagramEvent[]) {
  if (!events.length) return
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    // Match send/disconnect row locks; ordered locking prevents cross-account deadlocks.
    for (const accountId of [...new Set(events.map(event => event.accountId))].sort()) {
      const row = (await db.query('SELECT id FROM connect_instagram_connections WHERE instagram_id=$1 AND active=true FOR UPDATE', [accountId])).rows[0]
      if (!row) continue
      const batch = events.filter(item => item.accountId === accountId).map(item => ({ id: item.id, kind: item.kind, meta_id: item.metaId, occurred_at: item.occurredAt.toISOString() }))
      await db.query(`INSERT INTO connect_instagram_webhook_events (id,connection_id,kind,meta_id,occurred_at)
        SELECT item.id,$1,item.kind,item.meta_id,item.occurred_at
        FROM jsonb_to_recordset($2::jsonb) AS item(id text,kind text,meta_id text,occurred_at timestamptz)
        ON CONFLICT (id) DO NOTHING`, [row.id, JSON.stringify(batch)])
    }
    await db.query('COMMIT')
  } catch (error) { await db.query('ROLLBACK'); throw error } finally { db.release() }
}
