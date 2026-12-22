import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import { pool } from '~/server/db'
import { requireSalesAction } from '../../features/erp/billing/sales-access'
import type { SalesAction } from '../../../features/erp/shared/utils/sales-access'

const VALID_COUNTERS: Record<string, { column: string; sessionKey: string }> = {
  expense: { column: 'expense_counter', sessionKey: 'expenseCounter' },
  distributor: { column: 'distributor_counter', sessionKey: 'distributorCounter' },
  distributorPayment: { column: 'distributor_payment_counter', sessionKey: 'distributorPaymentCounter' },
  distributorCredit: { column: 'distributor_credit_counter', sessionKey: 'distributorCreditCounter' },
  client: { column: 'client_counter', sessionKey: 'clientCounter' },
  account: { column: 'account_counter', sessionKey: 'accountCounter' },
  user: { column: 'user_code_counter', sessionKey: 'userCodeCounter' },
}
const counterActions: Record<string, SalesAction> = {
  expense: 'createExpenses', distributor: 'editDistributors', distributorPayment: 'recordDistributorPayments',
  distributorCredit: 'manageDistributorCredits', account: 'editCredit',
}

export default eventHandler(async (event) => {
  const session = await useCompanyRequestSession(event)
  const body = await readBody(event)
  const { entity } = body

  const config = typeof entity === 'string' && Object.hasOwn(VALID_COUNTERS, entity) ? VALID_COUNTERS[entity] : undefined
  if (!config) {
    throw createError({ statusCode: 400, statusMessage: `Invalid entity: ${entity}` })
  }

  const companyId = session.data.companyId
  if (counterActions[entity]) await requireSalesAction(event, companyId, counterActions[entity]!)

  // Atomically increment and return the assigned number (counter - 1)
  const res = await pool.query(
    `UPDATE companies SET ${config.column} = ${config.column} + 1 WHERE id = $1 RETURNING ${config.column} - 1 AS num, ${config.column}`,
    [companyId]
  )

  const assignedNumber = res.rows[0]?.num
  return { number: assignedNumber }
})
