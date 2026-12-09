import { createError, defineEventHandler, getQuery, readBody } from 'h3'
import { pool } from '../../db'
import { getReadCompanyId } from '../../utils/organizationReadScope'
import { billingDocumentKind, normalizeBillingPreferences } from '../../../apps/erp/features/erp/shared/utils/billing-preferences'
import { invoicePaymentTerms } from '../../../apps/erp/features/erp/shared/utils/invoice-payment-terms'
import { readInvoicePaymentTerms } from '../../../apps/erp/server/features/erp/billing/invoice-payment-terms'
import { billingPreferenceRoles, readBillingPreferences, saveBillingPreferences } from '../../../apps/erp/server/features/erp/billing/billing-preferences'

export default defineEventHandler(async event => {
  const companyId = await getReadCompanyId(event), session = await requireAuthSession(event)
  if (!billingPreferenceRoles.includes(session.data.role)) throw createError({ statusCode: 403, statusMessage: 'Only administrators, managers and accountants can change billing preferences.' })
  const body = await readBody(event)
  let kind, value
  try { kind = billingDocumentKind(getQuery(event).document); value = normalizeBillingPreferences(body, kind) }
  catch (error: any) { throw createError({ statusCode: 400, statusMessage: error.message }) }
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    if (!(await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE', [companyId])).rows.length) throw createError({ statusCode: 404, statusMessage: 'Company not found.' })
    if (kind === 'invoice' && ![...invoicePaymentTerms, ...await readInvoicePaymentTerms(db, companyId)].some(term => term.id === value.paymentTermId)) throw createError({ statusCode: 400, statusMessage: 'Select a payment term belonging to this company.' })
    if (kind === 'sale' && (!Object.prototype.hasOwnProperty.call(body, 'billPolicy') || session.data.role !== 'admin')) {
      const current = (await readBillingPreferences(db, companyId, kind)).preferences.billPolicy
      if (Object.prototype.hasOwnProperty.call(body, 'billPolicy') && JSON.stringify(current) !== JSON.stringify(value.billPolicy))
        throw createError({ statusCode: 403, statusMessage: 'Only administrators can change bill controls.' })
      value.billPolicy = current
    }
    await saveBillingPreferences(db, companyId, kind, value)
    await db.query('COMMIT')
    return { preferences: value, canManage: true }
  } catch (error) { await db.query('ROLLBACK'); throw error }
  finally { db.release() }
})
