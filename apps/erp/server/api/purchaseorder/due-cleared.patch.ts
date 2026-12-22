import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import { defineEventHandler, readBody, createError } from 'h3'
import { pool } from '~/server/db'

export default defineEventHandler(async (event) => {
  const session = await useCompanyRequestSession(event)
  const companyId = session.data?.companyId
  if (!companyId) throw createError({ statusCode: 401, statusMessage: 'No company in session' })
  await requireSalesAction(event, companyId, 'viewPurchaseOrders', 'recordDistributorPayments')

  const { poId, dueCleared } = (await readBody(event)) || {}
  if (!poId) throw createError({ statusCode: 400, statusMessage: 'Missing poId' })
  if (typeof dueCleared !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: 'dueCleared must be a boolean' })
  }
  if (dueCleared) throw createError({ statusCode: 409, statusMessage: 'Record a distributor payment to settle this purchase order.' })

  const result = await pool.query(
    `UPDATE purchase_orders
     SET due_cleared = false, updated_at = now()
     WHERE id = $1 AND company_id = $2
     RETURNING id, due_cleared`,
    [poId, companyId],
  )
  if (!result.rowCount) throw createError({ statusCode: 404, statusMessage: 'Purchase order not found' })

  return { success: true, poId, dueCleared: result.rows[0].due_cleared }
})
