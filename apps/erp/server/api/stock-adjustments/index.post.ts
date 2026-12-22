import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { createError, defineEventHandler, readBody } from 'h3'
import { pool } from '~/server/db'
import { requireRequestCompanyId } from '~/server/utils/companyRequestScope'
import { applyStockAdjustment, stockAdjustmentInput, stockAdjustmentsReady } from '../../features/products/adjustments/stock-adjustments'

export default defineEventHandler(async (event) => {
  const companyId = await requireRequestCompanyId(event)
  const grant = await requireSalesAction(event, companyId, 'viewStockAdjustments', 'recordStockAdjustments')
  const input = stockAdjustmentInput.safeParse(await readBody(event))
  if (!input.success) {
    throw createError({ statusCode: 400, statusMessage: 'Choose an item and enter a non-zero whole quantity and a reason.' })
  }

  await stockAdjustmentsReady(pool)
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const adjustment = await applyStockAdjustment(db, companyId, grant.userId, input.data)
    await db.query('COMMIT')
    return adjustment
  } catch (error: any) {
    await db.query('ROLLBACK')
    if (['40001', '40P01'].includes(error.code)) {
      throw createError({ statusCode: 409, statusMessage: 'Stock changed while saving. Review the available quantity and retry.' })
    }
    throw error
  } finally {
    db.release()
  }
})
