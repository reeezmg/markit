import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { requireRequestCompanyId } from '~/server/utils/companyRequestScope'
import { createError, defineEventHandler, readBody } from 'h3'
import { pool } from '~/server/db'
import { addPickupShipments } from '~/apps/storefront/server/features/order/pickup/pickup-management'

export default defineEventHandler(async event => {
  const companyId = await requireRequestCompanyId(event)
  await requireSalesAction(event, companyId, 'viewOrderPickups', 'scheduleOrderPickups')
  const body = await readBody(event)
  if (typeof body?.requestId !== 'string' || !Array.isArray(body.shipmentIds) || body.shipmentIds.some((id: unknown) => typeof id !== 'string')) {
    throw createError({ statusCode: 400, statusMessage: 'Pickup and parcel selection are required' })
  }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await addPickupShipments(client, companyId, body.requestId, body.shipmentIds)
    await client.query('COMMIT')
    return { ok: true, ...result, carrierUpdated: false }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally { client.release() }
})
