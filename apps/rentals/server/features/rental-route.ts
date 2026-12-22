import { createError, defineEventHandler, getHeader, getQuery, getRequestURL, readBody, setHeader } from 'h3'
import type { PoolClient } from 'pg'
import { pool } from '../../../../server/db'
import { requireRequestCompanyId } from '../../../../server/utils/companyRequestScope'
import { readSalesGrants } from '../../../erp/server/features/erp/billing/sales-access'
import type { SalesAction } from '../../../erp/features/erp/shared/utils/sales-access'
import { rentalDressesAccess, rentalPermissionKeys, rentalReadPermissions, rentalReceiptAccess, rentalWritePermissions, type RentalPermission } from '../../utils/rental-permissions'

export type RentalContext = { companyId: string; userId: string; actions?: readonly SalesAction[] }

export function assertRentalRequestAccess(
  actions: readonly SalesAction[], write: boolean, input: any, required?: readonly RentalPermission[],
) {
  const key = write ? input.action : input.view
  const rules = write ? rentalWritePermissions : rentalReadPermissions
  if (!required && (typeof key !== 'string' || !Object.hasOwn(rules, key))) {
    throw createError({ statusCode: 400, statusMessage: 'Choose a valid Rentals request.' })
  }
  const allows = (action: RentalPermission) => actions.includes(action)
  const allowed = !required && !write && ['receipt', 'orders', 'order-dresses'].includes(key) ? rentalReceiptAccess(allows)
    : !required && !write && key === 'dress-list' ? rentalDressesAccess(allows)
    : !required && !write && key === 'options' ? rentalPermissionKeys.some(allows)
    : (required ?? rules[key]!).every(allows)
  if (!allowed || (!required && write && key === 'return' && input.refundNow === true && !allows('rentals.activity.refund'))) {
    throw createError({ statusCode: 403, statusMessage: 'Your Rentals access does not allow this action in this branch.' })
  }
}

export function rentalRoute(write: boolean, run: (db: PoolClient, ctx: RentalContext, input: any) => Promise<unknown>, required?: readonly RentalPermission[]) {
  return defineEventHandler(async event => {
    setHeader(event, 'Cache-Control', 'no-store')
    const companyId = await requireRequestCompanyId(event)
    if (write && getHeader(event, 'origin') !== getRequestURL(event).origin) {
      throw createError({ statusCode: 403, statusMessage: 'Open Rentals from this Storetools site.' })
    }
    const input = write ? await readBody(event) : getQuery(event)
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw createError({ statusCode: 400, statusMessage: 'Enter the rental details.' })
    }
    const db = await pool.connect()
    try {
      await db.query(write ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
      await db.query("SET LOCAL statement_timeout = '15s'")
      await db.query("SET LOCAL lock_timeout = '5s'")
      const grant = (await readSalesGrants(event, [companyId], db)).get(companyId)
      if (!grant) {
        throw createError({ statusCode: 403, statusMessage: 'Rentals access is required in this branch.' })
      }
      assertRentalRequestAccess(grant.actions, write, input, required)
      const result = await run(db, { companyId, userId: grant.userId, actions: grant.actions }, input)
      await db.query('COMMIT')
      return result
    } catch (error: any) {
      await db.query('ROLLBACK')
      if (error.code === '42P01' && /rental_(units|orders|lines|costs)/.test(error.message)) {
        throw createError({ statusCode: 503, statusMessage: 'Rentals requires its prepared database migration before use.' })
      }
      if (error.code === '23505' && /rental_/.test(error.constraint || '')) {
        throw createError({ statusCode: 409, statusMessage: 'This barcode or rental is already in use. Reload and try again.' })
      }
      throw error
    } finally {
      db.release()
    }
  })
}
