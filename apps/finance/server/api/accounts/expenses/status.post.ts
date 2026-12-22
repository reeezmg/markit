import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { lockCompanyRequest } from '~/server/utils/lockCompanyRequest';
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import { defineEventHandler, readBody, createError } from 'h3'
import { pool } from '~/server/db'
import { syncExpensePartyLines } from '~/server/utils/expense-party';


export default defineEventHandler(async (event) => {
  const session = await useCompanyRequestSession(event)
  const companyId = session.data?.companyId as string | undefined
  if (!companyId) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  await requireSalesAction(event, companyId, 'viewExpenses', 'settleExpenses')

  const body = await readBody<{ ids?: string[]; status?: string }>(event)
  const ids = (Array.isArray(body.ids) ? body.ids : []).map((v) => String(v)).filter(Boolean)
  const status = String(body.status || '').trim()
  if (!ids.length) throw createError({ statusCode: 400, statusMessage: 'No expenses selected' })
  if (!status) throw createError({ statusCode: 400, statusMessage: 'Status is required' })
  if (!['Pending','Approved','Rejected'].includes(status))
    throw createError({statusCode:409,statusMessage:'Use Record payment to pay an expense.'})

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
      await lockCompanyRequest(event, client);
    await client.query('SELECT id FROM expenses WHERE company_id=$1 AND id=ANY($2::text[]) ORDER BY id FOR UPDATE', [companyId, ids]);
    if ((await client.query('SELECT id FROM distributor_payments WHERE company_id=$1 AND expense_id=ANY($2::text[])', [companyId, ids])).rowCount) {
      throw createError({ statusCode: 409, statusMessage: 'Update linked expenses through their distributor payments' });
    }
    if ((await client.query(`SELECT 1 FROM expenses e WHERE e.company_id=$1 AND e.id=ANY($2::text[])
      AND (upper(e.status)='PAID' OR EXISTS (SELECT 1 FROM accountant_v2_manual_journals j
        WHERE j.company_id=e.company_id AND j.source_id=e.id AND j.source_type='ERP_EXPENSE_PAYMENT'
        AND j.deleted_at IS NULL AND NOT EXISTS (
          SELECT 1 FROM accountant_v2_manual_journals r WHERE r.company_id=j.company_id AND r.reversed_from_id=j.id
          AND r.source_type='ERP_EXPENSE_PAYMENT_REVERSAL' AND r.deleted_at IS NULL
        )))`, [companyId, ids])).rowCount)
      throw createError({statusCode:409,statusMessage:'Remove active payments from the expense payment history first.'})
    const updated = await client.query(
      `
      UPDATE expenses
      SET status = $1, updated_at = now()
      WHERE company_id = $2 AND id = ANY($3)
      RETURNING id, total_amount AS "totalAmount", payment_mode AS "paymentMode", status, expense_date AS "expenseDate", note
      `,
      [status, companyId, ids],
    )

    await syncExpensePartyLines(client, companyId, updated.rows.map(row => row.id));
    await client.query('COMMIT')
    return { success: true, count: updated.rowCount }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
})
