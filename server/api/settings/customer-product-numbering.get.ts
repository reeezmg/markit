import { defineEventHandler, setHeader } from 'h3'
import { pool } from '../../db'
import { getReadCompanyId } from '../../utils/organizationReadScope'
import { readProductNumbering } from '../../../apps/erp/server/features/after-sales/shared/customer-product-numbering'
import { readSalesGrants } from '~/apps/erp/server/features/erp/billing/sales-access'
export default defineEventHandler(async event => {
  const companyId = await getReadCompanyId(event)
  const grant = (await readSalesGrants(event, [companyId])).get(companyId)
  setHeader(event, 'Cache-Control', 'no-store')
  return { ...await readProductNumbering(pool, companyId), canEdit: grant?.actions.includes('manageCustomerProductNumbering') === true }
})
