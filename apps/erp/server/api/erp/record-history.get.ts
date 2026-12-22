import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { createError, defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { pool } from '~/server/db'
import { getReadCompanyId } from '~/server/utils/organizationReadScope'

const sources = {
  PRODUCT: 'products',
  PURCHASE_ORDER: 'purchase_orders',
} as const

export default defineEventHandler(async (event) => {
  const companyId = await getReadCompanyId(event)
  const { type, id, page: pageValue = '1' } = getQuery(event)
  const page = typeof pageValue === 'string' ? Number(pageValue) : NaN
  if ((type !== 'PRODUCT' && type !== 'PURCHASE_ORDER') || typeof id !== 'string' || !id.trim()
      || !Number.isInteger(page) || page < 1 || page > 100000) {
    throw createError({ statusCode: 400, statusMessage: 'Select a record and a valid history page' })
  }

  await requireSalesAction(event, companyId, type === 'PRODUCT' ? 'viewProducts' : 'viewPurchaseOrders')
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const pageSize = 20
  const { rows: [result] } = await pool.query(
    `SELECT (
         SELECT count(*)::int FROM erp_record_snapshots
         WHERE company_id = source.company_id AND entity_type = $3 AND entity_id = source.id
       ) AS total, COALESCE((
         SELECT jsonb_agg(to_jsonb(history) ORDER BY history."changedAt" DESC, history.id DESC)
         FROM (
           SELECT id, operation, changed_at AS "changedAt", data
           FROM erp_record_snapshots
           WHERE company_id = source.company_id AND entity_type = $3 AND entity_id = source.id
           ORDER BY changed_at DESC, id DESC
           LIMIT $4 OFFSET $5
         ) history
       ), '[]') AS rows
       FROM ${sources[type]} source
       WHERE source.company_id = $1 AND source.id = $2`,
    [companyId, id, type, pageSize, (page - 1) * pageSize],
  )
  if (!result) throw createError({ statusCode: 404, statusMessage: 'Record not found' })
  return { rows: result.rows, total: result.total, page, pageSize }
})
