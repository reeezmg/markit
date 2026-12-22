import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { getReadCompanyId } from '~/server/utils/organizationReadScope'
import { defineEventHandler, readBody } from 'h3'
import { pool } from '~/server/db'

// Update the dimension input toggles (product-level + size-level) for the company.
export default defineEventHandler(async (event) => {
  const companyId = await getReadCompanyId(event)
  await requireSalesAction(event, companyId, 'manageProductSettings')

  const body = await readBody<{ productDimension?: boolean; sizeDimension?: boolean }>(event)

  if (typeof body?.productDimension === 'boolean') {
    await pool.query(`UPDATE product_inputs SET dimension = $2 WHERE company_id = $1`, [companyId, body.productDimension])
  }
  if (typeof body?.sizeDimension === 'boolean') {
    await pool.query(`UPDATE variant_inputs SET "sizeDimension" = $2 WHERE company_id = $1`, [companyId, body.sizeDimension])
  }
  return { success: true }
})
