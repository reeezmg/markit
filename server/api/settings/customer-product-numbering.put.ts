import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { createError, defineEventHandler, readBody } from 'h3'
import { pool } from '../../db'
import { getReadCompanyId } from '../../utils/organizationReadScope'
import { saveProductNumbering } from '../../../apps/erp/server/features/after-sales/shared/customer-product-numbering'
export default defineEventHandler(async event => {
  const companyId = await getReadCompanyId(event)
  const grant = await requireSalesAction(event, companyId, 'manageCustomerProductNumbering')
  const body = await readBody(event), db = await pool.connect()
  try {
    await db.query('BEGIN')
    if (!(await db.query('SELECT id FROM companies WHERE id=$1 AND status=true FOR SHARE', [companyId])).rowCount)
      throw createError({ statusCode: 404, statusMessage: 'Active company not found.' })
    const result = await saveProductNumbering(db, companyId, grant.userId, body?.prefix)
    await db.query('COMMIT')
    return { ...result, canEdit: true }
  } catch (e) { await db.query('ROLLBACK'); throw e } finally { db.release() }
})
