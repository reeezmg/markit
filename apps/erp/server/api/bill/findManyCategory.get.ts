import { defineEventHandler, getQuery, createError } from 'h3'
import { pool } from '~/server/db'
import { getReadCompanyId } from '~/server/utils/organizationReadScope'
import { filterErpCompanies } from '../../features/erp/billing/sales-access'

export default defineEventHandler(async (event) => {
  /* -------------------------------
     READ QUERY
  -------------------------------- */
  const query = getQuery(event)
  if (typeof query.companyId !== 'string' || !query.companyId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'companyId is required',
    })
  }
  const companyId = await getReadCompanyId(event, query.companyId)
  await filterErpCompanies(event, [companyId], 'payNow', 'issueInvoice', 'editBill', 'viewOfflineSales', 'editPurchaseReturns', 'viewCategories')

  const client = await pool.connect()

  try {
    const res = await client.query(
      `
      SELECT
        id,
        name,
        hsn
      FROM categories
      WHERE company_id = $1
        AND COALESCE(status, true) = true
      ORDER BY name ASC;
      `,
      [companyId]
    )

    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      hsn: r.hsn,
    }))
  } finally {
    client.release()
  }
})
