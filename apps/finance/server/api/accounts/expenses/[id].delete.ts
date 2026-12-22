import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { lockCompanyRequest } from '~/server/utils/lockCompanyRequest';
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import { defineEventHandler, createError } from 'h3'
import { pool } from '~/server/db'


export default defineEventHandler(async (event) => {
  const session = await useCompanyRequestSession(event)
  const companyId = session.data?.companyId as string | undefined
  if (!companyId) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  await requireSalesAction(event, companyId, 'viewExpenses', 'deleteExpenses')
  const id = event.context.params?.id
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Expense id is required' })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
      await lockCompanyRequest(event, client);
    const expense = await client.query('SELECT id FROM expenses WHERE company_id=$1 AND id=$2 FOR UPDATE', [companyId, id]);
    if (!expense.rowCount) throw createError({ statusCode: 404, statusMessage: 'Expense not found' })
    if ((await client.query('SELECT id FROM distributor_payments WHERE expense_id=$1 AND company_id=$2', [id, companyId])).rowCount) {
      throw createError({ statusCode: 409, statusMessage: 'Delete this linked expense through its distributor payment' });
    }

    if ((await client.query(`SELECT 1 FROM accountant_v2_manual_journals p WHERE p.company_id=$1 AND p.source_type='ERP_EXPENSE_PAYMENT'
      AND p.source_id=$2 AND p.deleted_at IS NULL AND NOT EXISTS (
        SELECT 1 FROM accountant_v2_manual_journals r WHERE r.company_id=p.company_id AND r.reversed_from_id=p.id
        AND r.source_type='ERP_EXPENSE_PAYMENT_REVERSAL' AND r.deleted_at IS NULL
      )`, [companyId, id])).rowCount)
      throw createError({statusCode:409,statusMessage:'Remove active expense payments before deleting the expense.'})
    await client.query(`DELETE FROM expenses WHERE id = $1 AND company_id = $2`, [id, companyId])
    await client.query('COMMIT')
    return { success: true }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
})
