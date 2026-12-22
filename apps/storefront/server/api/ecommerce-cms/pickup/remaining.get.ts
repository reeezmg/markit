import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { requireRequestCompanyId } from '~/server/utils/companyRequestScope'
import { defineEventHandler, getQuery, createError } from 'h3'
import { pool } from '~/server/db'
import { PICKUP_SHIPMENTS_SQL } from '~/apps/storefront/server/features/order/pickup/pickup-shipments'

// How many shipments a pickup for this location + carrier would collect —
// forward parcels plus exchange (REPL) replacements. See
// apps/storefront/server/features/order/pickup/pickup-shipments.ts for what qualifies and why a return does not.
export default defineEventHandler(async (event) => {
  const companyId = await requireRequestCompanyId(event)
  await requireSalesAction(event, companyId, 'viewOrderPickups')

  const { location = '', carrier } = getQuery(event) as { location?: string; carrier?: string }
  if (!carrier) return { count: 0 }

  const { rows } = await pool.query(
    `SELECT count(*)::int AS count FROM (${PICKUP_SHIPMENTS_SQL}) s`,
    [companyId, carrier, location],
  )
  return { count: rows[0]?.count ?? 0 }
})
