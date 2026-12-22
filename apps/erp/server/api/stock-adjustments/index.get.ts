import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { createError, defineEventHandler, getQuery } from 'h3'
import { pool } from '~/server/db'
import { requireRequestCompanyId } from '~/server/utils/companyRequestScope'
import { adjustmentColumns, adjustmentItemQuery, stockAdjustmentsReady } from '../../features/products/adjustments/stock-adjustments'

export default defineEventHandler(async (event) => {
  const companyId = await requireRequestCompanyId(event)
  await requireSalesAction(event, companyId, 'viewStockAdjustments')
  const { q } = getQuery(event)
  if (q !== undefined) {
    if (typeof q !== 'string' || !q.trim() || q.length > 120) {
      throw createError({ statusCode: 400, statusMessage: 'Enter a product name or barcode.' })
    }
    const search = q.trim()
    const { rows } = await pool.query(`${adjustmentItemQuery}
      WHERE i.company_id = $1
        AND (i.barcode = $2 OR strpos(lower(p.name), lower($2)) > 0
          OR strpos(lower(v.name), lower($2)) > 0)
      ORDER BY (i.barcode IS DISTINCT FROM $2), p.name, v.name, i.size, i.id LIMIT 40`, [companyId, search])
    return rows
  }

  await stockAdjustmentsReady(pool)
  const { rows } = await pool.query(`SELECT ${adjustmentColumns}
    FROM stock_adjustments WHERE company_id = $1 ORDER BY created_at DESC, id DESC LIMIT 50`, [companyId])
  return rows
})
