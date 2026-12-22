import { readSalesGrants } from '~/apps/erp/server/features/erp/billing/sales-access'
import { createError, defineEventHandler, getQuery, setHeader } from 'h3'
import { pool } from '../../db'
import { getReadCompanyId } from '../../utils/organizationReadScope'
import { billingDocumentKind } from '../../../apps/erp/features/erp/shared/utils/billing-preferences'
import { invoicePaymentTerms } from '../../../apps/erp/features/erp/shared/utils/invoice-payment-terms'
import { readInvoicePaymentTerms } from '../../../apps/erp/server/features/erp/billing/invoice-payment-terms'
import { readBillingPreferences } from '../../../apps/erp/server/features/erp/billing/billing-preferences'

export default defineEventHandler(async event => {
  const companyId = await getReadCompanyId(event)
  const grant = (await readSalesGrants(event, [companyId])).get(companyId)
  let kind
  try { kind = billingDocumentKind(getQuery(event).document) }
  catch (error: any) { throw createError({ statusCode: 400, statusMessage: error.message }) }
  setHeader(event, 'Cache-Control', 'no-store')
  return { ...await readBillingPreferences(pool, companyId, kind), canManageBillPolicy: grant?.role === 'admin', canManage: grant?.actions.includes('manageSalesPreferences') === true,
    terms: kind === 'invoice' ? [...invoicePaymentTerms, ...await readInvoicePaymentTerms(pool, companyId)] : [] }
})
