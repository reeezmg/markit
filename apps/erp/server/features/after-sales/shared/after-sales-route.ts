import { defineEventHandler, readBody, getQuery, setHeader, getRouterParam } from 'h3'
import { pool } from '../../../../../../server/db'
import { quoteCompany } from '../../erp/quotes/erp-quotes'
import { afterSalesAvailable, serviceLock, serviceError } from './after-sales-lifecycle'
import { assertSalesActions, requireSalesAction } from '../../erp/billing/sales-access'
import type { SalesAction } from '../../../../features/erp/shared/utils/sales-access'

export function afterSalesRoute(
  write: boolean,
  alternatives: readonly SalesAction[],
  run: (db: any, companyId: string, actor: string, input: any) => Promise<any>,
  ...required: SalesAction[]
) {
  return defineEventHandler(async event => {
    const { companyId } = await quoteCompany(event)
    const grant = await requireSalesAction(event, companyId)
    if (!alternatives.some(action => grant.actions.includes(action))) {
      throw serviceError('After-sales access is required for this action.', 403)
    }
    assertSalesActions(grant, ...required)
    const input = event.method === 'GET' ? getQuery(event) : await readBody(event)
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw serviceError('Enter valid after-sales details.', 400)
    const db = await pool.connect()
    setHeader(event, 'Cache-Control', 'no-store')
    try {
      await db.query('BEGIN')
      if (!await afterSalesAvailable(db)) throw serviceError('After-sales requires the prepared database migration before use.', 503)
      if (write) await serviceLock(db, companyId)
      const result = await run(db, companyId, grant.userId, { ...input, ...(getRouterParam(event, 'id') ? { id: getRouterParam(event, 'id') } : {}) })
      await db.query('COMMIT')
      return result
    } catch (error) { await db.query('ROLLBACK'); throw error } finally { db.release() }
  })
}
