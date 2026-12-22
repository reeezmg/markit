import { createError, defineEventHandler, getRouterParam, setHeader } from 'h3'
import { pool } from '../../../../../../server/db'
import { salesDocumentActor, readQuote } from '../../../features/erp/quotes/erp-quotes'
import { createQuoteShare } from '../../../features/erp/quotes/quote-share'
import { enqueueQuoteNotification } from '../../../../../connect/server/features/connect/whatsapp/whatsapp-notifications'
export default defineEventHandler(async event => {
  const { companyId } = await salesDocumentActor(event, 'viewQuotes', 'shareQuotes')
  const id = getRouterParam(event, 'quoteId')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Select a quote.' })
  const db = await pool.connect()
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ')
    const quote = await readQuote(db, companyId, id)
    const token = createQuoteShare(id, companyId, quote.revision)
    await enqueueQuoteNotification(db, companyId, quote)
    await db.query('COMMIT')
    setHeader(event, 'Cache-Control', 'no-store')
    return { path: `/quote/${token}`, quoteNumber: quote.quoteNumber, phone: quote.clientPhone }
  } catch (error) { await db.query('ROLLBACK'); throw error }
  finally { db.release() }
})
