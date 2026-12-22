import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { pool } from '../../../../../server/db'
import { salesDocumentActor, writeQuote } from '../../features/erp/quotes/erp-quotes'
import { deliverQuoteInvoiceEmail } from '../../features/erp/quotes/quote-invoice-email'

export default defineEventHandler(async event => {
  const context = await salesDocumentActor(event, 'viewQuotes', 'editQuotes')
  const id = getRouterParam(event, 'quoteId')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Select a quote.' })
  const body = await readBody(event)
  const db = await pool.connect()
  let result
  try {
    await db.query('BEGIN')
    result = await writeQuote(db, context, body, id)
    await db.query('COMMIT')
  } catch (error) { await db.query('ROLLBACK'); throw error }
  finally { db.release() }
  if (result.workflow?.emailStatus === 'Pending' && context.grant.actions.includes('shareQuotes')) {
    try { result.workflow = await deliverQuoteInvoiceEmail(pool, context.companyId, result.id) }
    catch { result.workflow = { ...result.workflow, emailError: 'Invoice created; retry email from the quote list.' } }
  }
  return result
})
