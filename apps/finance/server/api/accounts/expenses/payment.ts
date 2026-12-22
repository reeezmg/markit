import { randomUUID } from 'node:crypto'
import { createError, defineEventHandler, getQuery, readBody } from 'h3'
import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { dateUnlocked } from '~/apps/erp/server/features/erp/billing/bill-receipts'
import { moneyCents, receiptInput } from '~/apps/erp/features/erp/billing/shared/utils/bill-credit'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope'
import { lockCompanyRequest } from '~/server/utils/lockCompanyRequest'
import { saveSourceRequest } from '~/server/utils/source-save-request'
import { syncExpensePartyLines } from '~/server/utils/expense-party'
import { pool } from '~/server/db'

const conflict = (message: string) => createError({ statusCode: 409, statusMessage: message })

export default defineEventHandler(async event => {
  const { data: session } = await useCompanyRequestSession(event)
  const { companyId, id: userId } = session
  await requireSalesAction(event, companyId, 'viewExpenses', 'settleExpenses')
  if (!['GET', 'POST'].includes(event.method)) throw createError({ statusCode: 405 })
  const body = event.method === 'POST' ? await readBody(event) : getQuery(event)
  const id = typeof body?.expenseId === 'string' ? body.expenseId : ''
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Select an expense.' })
  const client = await pool.connect()
  try {
    await client.query(event.method === 'GET' ? 'BEGIN READ ONLY' : 'BEGIN')
    if (event.method === 'POST') await lockCompanyRequest(event, client)
    const expense = (await client.query(`SELECT e.*, coalesce(e.currency,c.currency,'INR') AS posting_currency
      FROM expenses e JOIN companies c ON c.id=e.company_id WHERE e.company_id=$1 AND e.id=$2
      ${event.method === 'POST' ? 'FOR UPDATE OF e' : ''}`, [companyId, id])).rows[0]
    if (!expense) throw createError({ statusCode: 404, statusMessage: 'Expense not found.' })
    if (event.method === 'POST') await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['accountant-v2:' + companyId])
    if ((await client.query('SELECT 1 FROM distributor_payments WHERE company_id=$1 AND expense_id=$2', [companyId, id])).rowCount)
      throw conflict('Manage this expense through its distributor payment.')
    const payments = (await client.query(`SELECT j.id,j.entry_number AS number,j.total AS amount,j.reference_number AS reference,
      to_char(j.journal_date + interval '5 hours 30 minutes','YYYY-MM-DD') AS date,
      coalesce(r.journal_date,j.deleted_at) AS withdrawn,r.entry_number AS reversal
      FROM accountant_v2_manual_journals j LEFT JOIN accountant_v2_manual_journals r ON r.company_id=j.company_id
        AND r.reversed_from_id=j.id AND r.source_type='ERP_EXPENSE_PAYMENT_REVERSAL' AND r.status='PUBLISHED' AND r.deleted_at IS NULL
      WHERE j.company_id=$1 AND j.source_type='ERP_EXPENSE_PAYMENT'
      AND j.source_id=$2 AND j.status='PUBLISHED' ORDER BY j.journal_date,j.created_at`, [companyId, id])).rows
    const active = payments.filter(payment => !payment.withdrawn)
    const outstanding = moneyCents(expense.total_amount) - active.reduce((sum, payment) => sum + moneyCents(payment.amount), 0)
    if (event.method === 'GET') {
      const accounts = (await client.query(`SELECT id,name,account_type::text AS type FROM accountant_v2_accounting_accounts
        WHERE company_id=$1 AND currency=$2 AND is_active AND deleted_at IS NULL AND account_type IN ('CASH','BANK')
        ORDER BY name`, [companyId, expense.posting_currency])).rows
      await client.query('COMMIT')
      const canRecord = ['PENDING', 'UNPAID'].includes(expense.status?.toUpperCase())
      return { payments, accounts, outstanding: canRecord ? Math.max(0, outstanding) / 100 : 0 }
    }
    const result = await saveSourceRequest(client, companyId, userId, 'expense-payment:' + id, body.requestId, body, async () => {
      if (body.action === 'remove') {
        const payment = active.find(row => row.id === body.paymentId)
        if (!payment) throw conflict('No active payment voucher was found for this expense.')
        if (typeof body.paymentDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.paymentDate)) {
          throw createError({ statusCode: 400, statusMessage: 'Select a reversal date.' })
        }
        let reversalDate: string
        try {
          reversalDate = receiptInput({ billId: id, paymentDate: body.paymentDate, amount: 1, paymentMethod: 'Cash', accountId: payment.id }).paymentDate
        } catch (error: any) {
          throw createError({ statusCode: 400, statusMessage: error.message })
        }
        if (body.paymentDate < payment.date) throw conflict('Reversal date cannot precede the payment date.')
        await dateUnlocked(client, companyId, reversalDate)
        const reversalId = randomUUID()
        await client.query(`INSERT INTO accountant_v2_manual_journals
          (id,company_id,entry_number,journal_date,reference_number,notes,currency,total,status,published_at,is_system_generated,source_type,source_id,reversed_from_id,created_by_id,updated_at)
          SELECT $3,company_id,'EPR-'||substr(entry_number,4),$4,entry_number,'Expense payment reversal',currency,total,
            'PUBLISHED',now(),true,'ERP_EXPENSE_PAYMENT_REVERSAL',source_id,id,$5,now()
          FROM accountant_v2_manual_journals WHERE company_id=$1 AND id=$2`, [companyId, payment.id, reversalId, reversalDate, userId])
        const copied = await client.query(`INSERT INTO accountant_v2_manual_journal_lines
          (id,company_id,journal_id,account_id,side,amount,source_parties,distributor_id,updated_at)
          SELECT $3||':'||id,company_id,$3,account_id,
            (CASE side WHEN 'DEBIT' THEN 'CREDIT' ELSE 'DEBIT' END)::"AccountantJournalEntrySide",amount,source_parties,distributor_id,now()
          FROM accountant_v2_manual_journal_lines WHERE company_id=$1 AND journal_id=$2 AND deleted_at IS NULL`,
        [companyId, payment.id, reversalId])
        if (copied.rowCount !== 2) throw conflict('Review the original payment journal before removing it.')
        await client.query("UPDATE expenses SET status='Pending',updated_at=now() WHERE company_id=$1 AND id=$2", [companyId, id])
        await syncExpensePartyLines(client, companyId, [id])
        return { outstanding: (outstanding + moneyCents(payment.amount)) / 100, journalId: reversalId }
      }
      if (body.action !== 'record') throw createError({ statusCode: 400, statusMessage: 'Select a payment action.' })
      if (!['PENDING', 'UNPAID'].includes(expense.status?.toUpperCase())) throw conflict('Only pending expenses can receive payments.')
      let input
      try { input = receiptInput({ ...body, billId: id }) }
      catch (error: any) { throw createError({ statusCode: 400, statusMessage: error.message }) }
      const amount = moneyCents(input.amount)
      if (amount > outstanding) throw conflict('Payment exceeds the outstanding expense amount.')
      const ready = (await client.query(`SELECT strpos(pg_get_functiondef(
        to_regprocedure('accountant_v2_sync_erp(text,text,text,boolean)')),'expense-settlement-v1')>0 AS ready`)).rows[0].ready
      if (!ready) throw conflict('Expense settlement posting has not been configured for this database.')
      const accrued = (await client.query(`SELECT l.account_id,l.source_parties,l.distributor_id,l.amount,
        to_char(j.journal_date + interval '5 hours 30 minutes','YYYY-MM-DD') AS date
        FROM accountant_v2_erp_sources s JOIN accountant_v2_manual_journals j ON j.id=s.journal_id AND j.company_id=s.company_id
        JOIN accountant_v2_manual_journal_lines l ON l.journal_id=j.id AND l.company_id=j.company_id
        WHERE s.company_id=$1 AND s.source_key='expense:'||$2 AND j.status='PUBLISHED' AND j.deleted_at IS NULL
        AND l.deleted_at IS NULL AND l.side='CREDIT' AND l.account_id=s.accounts->>'expensePayable'`, [companyId, id])).rows
      if (accrued.length !== 1 || moneyCents(accrued[0].amount) !== moneyCents(expense.total_amount)) {
        throw conflict('Review the original accrued expense posting before recording a payment.')
      }
      const posting = accrued[0]
      const paymentDay = new Date(new Date(input.paymentDate).getTime() + 19800000).toISOString().slice(0, 10)
      if (paymentDay < posting.date) throw conflict('Payment date cannot precede the expense date.')
      await dateUnlocked(client, companyId, input.paymentDate)
      const account = await client.query(`SELECT 1 FROM accountant_v2_accounting_accounts
        WHERE company_id=$1 AND id=$2 AND currency=$3 AND account_type::text=$4 AND is_active AND deleted_at IS NULL FOR SHARE`,
      [companyId, input.accountId, expense.posting_currency, input.paymentMethod === 'Cash' ? 'CASH' : 'BANK'])
      if (!account.rowCount) throw conflict('Select an active cash or bank account matching the payment method.')
      const journalId = randomUUID()
      const sequence = (await client.query(`SELECT count(*)+1 AS next FROM accountant_v2_manual_journals
        WHERE company_id=$1 AND source_type='ERP_EXPENSE_PAYMENT'`, [companyId])).rows[0].next
      await client.query(`INSERT INTO accountant_v2_manual_journals
        (id,company_id,entry_number,journal_date,reference_number,notes,currency,total,status,published_at,is_system_generated,source_type,source_id,created_by_id,updated_at)
        VALUES($1,$2,$3,$4,$5,'Expense payment',$6,$7,'PUBLISHED',now(),true,'ERP_EXPENSE_PAYMENT',$8,$9,now())`,
      [journalId, companyId, 'EP-' + sequence, input.paymentDate, input.reference || null, expense.posting_currency, input.amount, id, userId])
      await client.query(`INSERT INTO accountant_v2_manual_journal_lines
        (id,company_id,journal_id,account_id,side,amount,source_parties,distributor_id,updated_at)
        VALUES($1,$2,$3,$4,'DEBIT',$6,$7::jsonb,$8,now()),($9,$2,$3,$5,'CREDIT',$6,$7::jsonb,$8,now())`,
      [randomUUID(), companyId, journalId, posting.account_id, input.accountId, input.amount,
        JSON.stringify(posting.source_parties || {}), posting.distributor_id, randomUUID()])
      if (amount === outstanding) {
        await client.query("UPDATE expenses SET status='Paid',updated_at=now() WHERE company_id=$1 AND id=$2", [companyId, id])
        await syncExpensePartyLines(client, companyId, [id])
      }
      return { outstanding: (outstanding - amount) / 100, journalId }
    })
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
})
