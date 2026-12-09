import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import { pool } from '../../../../../../server/db'

type Db = { query: (sql: string, values?: any[]) => Promise<any> }
export type UsageContext = { companyId: string; actorId: string; source: 'receipt' | 'payment-reminder'; sourceId: string; recipient: string; template: string; senderPhoneId: string }
const ranks: Record<string, number> = { PENDING: 0, UNKNOWN: 0, ACCEPTED: 1, SENT: 2, FAILED: 3, DELIVERED: 4, READ: 5 }

/** Durable intent must succeed before calling Meta. Never store message bodies or tokens. */
export async function sendWithWhatsAppUsage(context: UsageContext, send: () => Promise<any>, db: Db = pool) {
  const id = randomUUID(), startedAt = new Date().toISOString()
  const metadata = { version: 1, source: context.source, sourceId: context.sourceId, recipient: context.recipient,
    template: context.template, senderPhoneId: context.senderPhoneId, status: 'PENDING', startedAt, events: [] }
  try {
    await db.query(`INSERT INTO accountant_v2_accountant_audit(id,company_id,"userId",action,resource,"resourceId","after",updated_at)
      VALUES($1,$2,$3,'send','whatsapp-usage',$4,$5::jsonb,now())`, [id, context.companyId, context.actorId, context.sourceId, JSON.stringify(metadata)])
  } catch { throw createError({ statusCode: 503, statusMessage: 'WhatsApp usage logging is unavailable. No message was sent.' }) }
  let response: any, failure: any
  try { response = await send() } catch (error) { failure = error }
  const rawId = response?.messages?.[0]?.id
  const messageId = typeof rawId === 'string' && rawId ? rawId : undefined
  const httpStatus = Number(failure?.statusCode || failure?.response?.status || 0)
  const status = messageId ? 'ACCEPTED' : failure && httpStatus >= 400 && httpStatus < 500 && httpStatus !== 408 ? 'FAILED' : 'UNKNOWN'
  const errorCode = Number(failure?.data?.error?.code) || null
  const finishedAt = new Date().toISOString()
  let trackingWarning = false
  try {
    await db.query(`UPDATE accountant_v2_accountant_audit SET "after"="after" || $3::jsonb,updated_at=now()
      WHERE id=$1 AND company_id=$2 AND resource='whatsapp-usage'`, [id, context.companyId,
      JSON.stringify({ status, messageId: typeof messageId === 'string' ? messageId : null, httpStatus: httpStatus || null, errorCode, finishedAt,
        events: [{ status, at: finishedAt, errorCode }] })])
  } catch { trackingWarning = true; console.error('WhatsApp usage finalization failed', { usageId: id, status }) }
  if (failure || !messageId) {
    throw createError({ statusCode: status === 'FAILED' ? 502 : 504,
      statusMessage: status === 'FAILED' ? 'WhatsApp rejected the message. Check Usage for details.' : 'WhatsApp delivery is unconfirmed. Check Usage before sending again.',
      data: { usageId: id, status, trackingWarning } })
  }
  return { response, usageId: id, trackingWarning }
}

/** Caller authenticates the exact raw webhook body before invoking this function. */
export async function recordWhatsAppStatuses(value: any, db: Db = pool) {
  const phoneId = value?.metadata?.phone_number_id
  if (typeof phoneId !== 'string') return
  for (const receipt of Array.isArray(value.statuses) ? value.statuses : []) {
    const status = String(receipt.status || '').toUpperCase(), timestamp = Number(receipt.timestamp) * 1000
    if (!['SENT', 'DELIVERED', 'READ', 'FAILED'].includes(status) || typeof receipt.id !== 'string' || !Number.isFinite(timestamp) || timestamp <= 0 || timestamp > Date.now() + 300000) continue
    const at = new Date(timestamp).toISOString(), event: any = { status, at }
    const code = Number(receipt.errors?.[0]?.code)
    if (code) event.errorCode = code
    const pricing = receipt.pricing
    if (pricing && typeof pricing === 'object') event.pricing = {
      billable: typeof pricing.billable === 'boolean' ? pricing.billable : null,
      category: String(pricing.category || '').slice(0, 50), model: String(pricing.pricing_model || '').slice(0, 50),
    }
    await db.query(`UPDATE accountant_v2_accountant_audit SET "after"="after" ||
      CASE WHEN COALESCE(("after"->>'statusRank')::int,CASE "after"->>'status' WHEN 'READ' THEN 5 WHEN 'DELIVERED' THEN 4 WHEN 'FAILED' THEN 3 WHEN 'SENT' THEN 2 WHEN 'ACCEPTED' THEN 1 ELSE 0 END)<=$3
        THEN jsonb_build_object('status',$4::text,'statusAt',$5::text,'statusRank',$3::int) ELSE '{}'::jsonb END ||
      jsonb_build_object('events',COALESCE("after"->'events','[]'::jsonb)||$6::jsonb),updated_at=now()
      WHERE resource='whatsapp-usage' AND "after"->>'messageId'=$1 AND "after"->>'senderPhoneId'=$2
      AND NOT COALESCE("after"->'events','[]'::jsonb) @> $7::jsonb`,
    [receipt.id, phoneId, ranks[status], status, at, JSON.stringify([event]), JSON.stringify([{ status, at }])])
  }
}

export function usageFilters(query: Record<string, any>) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const from = query.from || today.slice(0, 7) + '-01', to = query.to || today
  const valid = (s: any) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s
  if (!valid(from) || !valid(to) || from > to) throw createError({ statusCode: 400, statusMessage: 'Choose a valid date range.' })
  const start = new Date(from + 'T00:00:00+05:30'), end = new Date(new Date(to + 'T00:00:00+05:30').getTime() + 86400000)
  const page = Math.max(1, Math.min(10000, Math.floor(Number(query.page) || 1)))
  const source = String(query.source || ''), status = String(query.status || '')
  if (source && !['receipt', 'payment-reminder', 'ecommerce-otp', 'connect', 'legacy-invoice'].includes(source) || status && !Object.hasOwn(ranks, status)) throw createError({ statusCode: 400, statusMessage: 'Invalid usage filter.' })
  return { start, end, page, source, status }
}

export async function readWhatsAppUsage(companyId: string, query: Record<string, any>, db: Db = pool) {
  const filters = usageFilters(query)
  // Native Connect intents already persist before sending. Do not count them twice.
  const cte = `WITH usage AS (
    SELECT id,created_at AT TIME ZONE 'UTC' AS created_at,"userId" AS actor_id,"resourceId" AS source_id,
      CASE WHEN resource='invoice-send' THEN 'legacy-invoice' ELSE "after"->>'source' END AS source,
      CASE WHEN resource='invoice-send' THEN CASE WHEN "after"->>'status'='Sent' THEN 'ACCEPTED' ELSE 'FAILED' END ELSE "after"->>'status' END AS status,
      "after"->>'recipient' AS recipient,"after"->>'template' AS template,"after"->>'senderPhoneId' AS sender_phone_id,
      "after"->>'messageId' AS message_id,"after"->>'errorCode' AS error_code,"after"->'events' AS events,
      "after"->>'startedAt' AS started_at,"after"->>'finishedAt' AS finished_at,"after"->>'statusAt' AS status_at
    FROM accountant_v2_accountant_audit WHERE company_id=$1 AND resource IN('whatsapp-usage','invoice-send') AND deleted_at IS NULL
      AND (resource<>'invoice-send' OR ("after"->>'usageId' IS NULL AND NOT EXISTS (SELECT 1 FROM accountant_v2_accountant_audit n WHERE n.company_id=$1 AND n.resource='whatsapp-usage' AND n."after"->>'messageId' IS NOT NULL AND n."after"->>'messageId'="accountant_v2_accountant_audit"."after"->>'messageId')))
    UNION ALL
    SELECT m.id,m.created_at AT TIME ZONE 'UTC',m.actor_id,m.id,'connect',m.status,m.recipient,
      m.content->'template'->>'name',c.phone_id,m.meta_id,m.content->>'deliveryError',COALESCE(m.content->'usageEvents','[]'::jsonb),NULL,NULL,to_char(m.status_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    FROM connect_whatsapp_messages m JOIN connect_whatsapp_connections c ON c.id=m.connection_id
    WHERE m.direction='outbound' AND CASE WHEN COALESCE(m.content->>'_recordingCompanyId','')<>'' THEN m.content->>'_recordingCompanyId' ELSE c.company_id END=$1
  ), filtered AS (SELECT * FROM usage WHERE created_at >= $2 AND created_at < $3 AND ($4='' OR source=$4) AND ($5='' OR status=$5))`
  const values = [companyId, filters.start, filters.end, filters.source, filters.status]
  const summary = (await db.query(cte + ` SELECT count(*)::int AS total,
    count(*) FILTER(WHERE status IN('DELIVERED','READ'))::int AS delivered,
    count(*) FILTER(WHERE status='FAILED')::int AS failed,
    count(*) FILTER(WHERE status IN('PENDING','UNKNOWN'))::int AS unconfirmed FROM filtered`, values)).rows[0]
  const rows = (await db.query(cte + ' SELECT * FROM filtered ORDER BY created_at DESC,id DESC LIMIT 50 OFFSET $6', [...values, (filters.page - 1) * 50])).rows
  return { rows, summary, page: filters.page, pageSize: 50, timezone: 'Asia/Kolkata' }
}
