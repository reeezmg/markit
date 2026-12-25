import { pool } from '~/server/db'
import type { SalesAction } from '~/apps/erp/features/erp/shared/utils/sales-access'
import { salesBillVisibility, type SalesGrant } from '~/apps/erp/server/features/erp/billing/sales-access'
import { canReadPartyFinance, type ErpDirectoryPartyKind } from './activity-access'

type Filters = {
  kind: ErpDirectoryPartyKind
  id: string
  source: string
  from?: string
  to?: string
  page: number
  size: number
}

const membership: Record<ErpDirectoryPartyKind, string> = {
  client: 'SELECT 1 FROM company_clients WHERE company_id=$1 AND client_id=$2',
  user: 'SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2 AND NOT deleted',
  distributor: 'SELECT 1 FROM distributor_companies WHERE company_id=$1 AND distributor_id=$2',
  other: "SELECT 1 FROM accountant_v2_accountant_contact WHERE company_id=$1 AND id=$2 AND type='OTHER' AND deleted_at IS NULL",
  investor: 'SELECT 1 FROM accountant_v2_investors WHERE company_id=$1 AND id=$2',
}

export async function partyExists(companyId: string, kind: ErpDirectoryPartyKind, id: string) {
  const { rowCount } = await pool.query(membership[kind], [companyId, id])
  return !!rowCount
}

/** Source records are permission-gated before building the UNION. */
export function partyActivityQuery(companyId: string, grant: SalesGrant, filters: Filters) {
  const { kind, id, source, from, to, page, size } = filters
  const values: unknown[] = [companyId, id, from ?? null, to ?? null, size, (page - 1) * size, kind === 'other' ? 'contact' : kind, source]
  const allows = (action: SalesAction) => grant.actions.includes(action)
  const finance = (action: SalesAction) => canReadPartyFinance(grant, action)
  const sources: { category: string; label: string; sql: string }[] = []
  const add = (category: string, label: string, sql: string) => sources.push({ category, label, sql })

  if ((kind === 'client' || kind === 'user') && grant.sales !== 'none') {
    const visible = salesBillVisibility(new Map([[companyId, grant]]), values)
    const linkedBill = kind === 'client' ? 'b.client_id=$2' : '(b.credit_user_id=$2 OR b.user_id=$2)'
    add('sale', 'Sales', `
      SELECT 'sale', b.id, b.created_at::date,
        CASE WHEN b.is_markit THEN 'Online sale' WHEN b.invoice_code IS NULL THEN 'Sale' ELSE 'Sales invoice' END,
        COALESCE(b.invoice_code, 'Bill '||b.invoice_number), COALESCE(b.subject,b.payment_method),
        b.grand_total, NULL, CASE WHEN b.deleted THEN 'Deleted' ELSE b.payment_status::text END
      FROM bills b WHERE b.company_id=$1 AND ${linkedBill} AND ${visible}
        AND COALESCE(b.type::text,'BILL')='BILL' AND b.precedence IS NOT TRUE`)
    if (allows('viewPayments') || allows('reversePayment')) {
      const linkedPayment = kind === 'client' ? 'COALESCE(p.client_id,b.client_id)=$2' : 'b.credit_user_id=$2'
      add('receipt', 'Customer payments', `
        SELECT 'receipt', p.id, p.payment_date::date, 'Customer payment',
          COALESCE(NULLIF(p.payment_reference,''), 'Payment '||p.payment_number, b.invoice_code, 'Bill '||b.invoice_number),
          p.payment_mode, p.amount, p.currency,
          CASE WHEN p.deleted THEN 'Deleted' WHEN p.status='POS_CREDIT_RECEIPT' THEN 'Received'
            WHEN p.status='POS_CREDIT_REVERSED' THEN 'Reversed' ELSE p.status END
        FROM payments p LEFT JOIN bills b ON b.company_id=p.company_id AND b.id=p.bill_id
        WHERE p.company_id=$1 AND ${linkedPayment} AND (p.bill_id IS NULL OR
          (b.id IS NOT NULL AND b.precedence IS NOT TRUE AND ${visible}))
          ${kind === 'client' && allows('viewRetainers') ? "AND p.payment_mode IS DISTINCT FROM 'Retainer'" : ''}
          ${kind === 'user' || grant.sales !== 'branch' ? 'AND b.id IS NOT NULL' : ''}`)
    }
  }
  if (kind === 'client' && grant.sales === 'branch' && allows('viewOnlineSales')) {
    add('online-order', 'Online orders', `
      SELECT 'online-order', id, created_at::date, 'Online order', 'ORD-'||order_number,
        payment_method, grand_total, NULL, status
      FROM ecomm_orders WHERE company_id=$1 AND client_id=$2`)
  }
  if (kind === 'client' && allows('viewSalesOrders')) {
    add('sales-order', 'Sales orders', `
      SELECT 'sales-order', id, order_date::date, 'Sales order', order_number, reference_number,
        total, NULL, CASE WHEN deleted THEN 'Deleted' ELSE status::text END
      FROM sales_orders WHERE company_id=$1 AND client_id=$2`)
  }
  if (kind === 'client' && allows('viewQuotes')) {
    add('quote', 'Quotes', `
      SELECT 'quote', id, quote_date::date, 'Quote', quote_number, COALESCE(subject,reference_number),
        total, NULL, status::text FROM quotes WHERE company_id=$1 AND client_id=$2`)
  }
  if (kind === 'client' && allows('viewRetainers')) {
    add('advance', 'Customer advances', `
      SELECT 'advance', r.id, r.retainer_date, 'Retainer invoice', 'Retainer '||r.number,
        r.description, r.amount, r.currency, r.status
      FROM retainer_invoices r WHERE r.company_id=$1 AND r.client_id=$2
      UNION ALL
      SELECT 'advance', ev.id, ev.event_date, CASE ev.kind WHEN 'COLLECTION' THEN 'Advance received'
        WHEN 'APPLY' THEN 'Advance applied' WHEN 'REFUND' THEN 'Advance refund'
        WHEN 'UNAPPLY' THEN 'Advance application reversed' ELSE ev.kind END,
        'Retainer '||r.number, NULLIF(ev.reference,''), ev.amount, r.currency, NULL
      FROM retainer_events ev JOIN retainer_invoices r ON r.company_id=ev.company_id AND r.id=ev.retainer_id
      WHERE ev.company_id=$1 AND r.client_id=$2`)
  }
  if ((kind === 'client' || kind === 'user' || kind === 'distributor') && allows('viewExpenses')) {
    const link = kind === 'client' ? 'e.client_id=$2' : kind === 'user' ? 'e.from_id=$2' : `(e.distributor_id=$2 OR EXISTS (
      SELECT 1 FROM distributor_payments p WHERE p.company_id=e.company_id AND p.expense_id=e.id AND p.distributor_id=$2))`
    add('expense', 'Expenses', `
      SELECT 'expense', e.id, e.expense_date::date, 'Expense', 'EXP-'||e.expense_number,
        e.note, e.total_amount, e.currency, e.status
      FROM expenses e WHERE e.company_id=$1 AND ${link}
      UNION ALL
      SELECT 'expense', j.id, j.journal_date::date, CASE WHEN j.source_type='ERP_EXPENSE_PAYMENT'
        THEN 'Expense payment' ELSE 'Expense payment reversal' END, j.entry_number,
        'EXP-'||e.expense_number, j.total, j.currency, j.status::text
      FROM accountant_v2_manual_journals j JOIN expenses e ON e.company_id=j.company_id AND e.id=j.source_id
      WHERE j.company_id=$1 AND j.deleted_at IS NULL
        AND j.source_type IN ('ERP_EXPENSE_PAYMENT','ERP_EXPENSE_PAYMENT_REVERSAL') AND ${link}`)
  }
  if (kind === 'distributor') {
    if (allows('viewPurchaseOrders')) add('purchase', 'Purchase orders', `
      SELECT 'purchase', id, created_at::date, 'Purchase order', 'PO-'||purchase_order_no, bill_no,
        total_amount, NULL, CASE WHEN due_cleared THEN 'Due cleared' ELSE payment_type::text END
      FROM purchase_orders WHERE company_id=$1 AND distributor_id=$2`)
    if (allows('viewPurchaseReturns')) add('purchase-return', 'Purchase returns', `
      SELECT 'purchase-return', id, created_at::date, 'Purchase return', 'PR-'||return_no, remarks,
        total_amount, NULL, NULL FROM purchase_returns WHERE company_id=$1 AND distributor_id=$2`)
    if (allows('viewDistributorPayments')) add('supplier-payment', 'Distributor payments', `
      SELECT 'supplier-payment', id, created_at::date, CASE WHEN purchase_return_id IS NULL
        THEN 'Distributor payment' ELSE 'Purchase return refund' END, 'DP-'||payment_no, remarks, amount, NULL, payment_type::text
      FROM distributor_payments WHERE company_id=$1 AND distributor_id=$2`)
    add('supplier-credit', 'Distributor credits', `
      SELECT 'supplier-credit', id, created_at::date, 'Distributor credit', 'DC-'||credit_no, remarks,
        amount, NULL, NULL FROM distributor_credits WHERE company_id=$1 AND distributor_id=$2`)
  }
  if (kind === 'user') {
    add('payroll', 'Staff activity', `
      SELECT 'payroll', id, payment_date::date, CASE WHEN type::text='SALARY' THEN 'Salary payment' ELSE 'Staff '||lower(type::text) END,
        NULL, COALESCE(NULLIF(note,''),payment_mode::text), amount, NULL, NULL
      FROM salary_payments WHERE company_id=$1 AND user_id=$2
      UNION ALL
      SELECT 'payroll', id, created_at::date, CASE type::text WHEN 'OPENING' THEN 'Staff opening balance'
        WHEN 'PAYROLL_ACCRUAL' THEN 'Payroll accrual' WHEN 'CREDIT_BILL_PAYMENT' THEN 'Staff credit payment'
        ELSE 'Staff adjustment' END, NULL, note, amount, NULL, NULL
      FROM user_ledger_entries WHERE company_id=$1 AND user_id=$2
        AND type IN ('OPENING','PAYROLL_ACCRUAL','CREDIT_BILL_PAYMENT','ADJUSTMENT')`)
  }
  if ((kind === 'investor' || kind === 'user') && finance('finance.investments.view')) {
    add('investment', 'Investments', `
      SELECT 'investment', ev.id, ev.event_date, CASE ev.kind
        WHEN 'CAPITAL_IN' THEN 'Capital in' WHEN 'CAPITAL_OUT' THEN 'Capital out'
        WHEN 'SHARE_BUY' THEN 'Share purchase' WHEN 'SHARE_REDEEM' THEN 'Share redemption'
        WHEN 'PROFIT_ALLOCATE' THEN 'Profit allocation' WHEN 'PROFIT_PAY' THEN 'Profit payout'
        WHEN 'LOAN_IN' THEN 'Loan received' WHEN 'LOAN_OUT' THEN 'Loan repayment'
        WHEN 'REVERSAL' THEN 'Investment reversal' ELSE initcap(replace(ev.kind,'_',' ')) END,
        NULL, i.name, ev.amount, NULL, NULLIF(ev.details->>'paymentStatus','')
      FROM accountant_v2_investor_events ev
      JOIN accountant_v2_investors i ON i.company_id=ev.company_id AND i.id=ev.investor_id
      WHERE ev.company_id=$1 AND ${kind === 'investor' ? 'ev.investor_id=$2' : 'i.legacy_user_id=$2'}`)
  }
  if (finance('finance.money.view')) {
    add('money', 'Finance receipts and payments', `
      SELECT 'money', m.id, m.transaction_date::date, CASE WHEN m.reversed_from_id IS NOT NULL THEN 'Money reversal'
        WHEN m.direction='RECEIVE' THEN 'Receive money' ELSE 'Pay money' END,
        m.document_number, COALESCE(NULLIF(m.note,''),m.reference_number), m.amount, m.currency, m.status::text
      FROM accountant_v2_money_sources m
      WHERE m.company_id=$1 AND m.deleted_at IS NULL AND m.party_kind=$7 AND m.party_id=$2`)
  }
  if (finance('finance.journals.view')) {
    add('journal', 'Manual and party journals', `
      SELECT 'journal', j.id, j.journal_date::date, CASE j.source_type WHEN 'PARTY_BALANCE' THEN 'Party balance journal'
        WHEN 'PARTY_PAY' THEN 'Party payment' WHEN 'PARTY_RECEIVE' THEN 'Party receipt' ELSE 'Manual journal' END,
        j.entry_number, COALESCE(NULLIF(j.notes,''),j.reference_number), j.total, j.currency, j.status::text
      FROM accountant_v2_manual_journals j WHERE j.company_id=$1 AND j.deleted_at IS NULL AND
        (NOT j.is_system_generated OR j.source_type IN ('PARTY_BALANCE','PARTY_RECEIVE','PARTY_PAY'))
        AND NOT EXISTS (SELECT 1 FROM accountant_v2_money_sources m WHERE m.company_id=j.company_id AND m.id=j.id)
        AND EXISTS (SELECT 1 FROM accountant_v2_manual_journal_lines l
          WHERE l.company_id=j.company_id AND l.journal_id=j.id AND l.deleted_at IS NULL AND
            (($7='contact' AND l.party_id=$2) OR ($7='distributor' AND l.distributor_id=$2)
              OR l.source_parties->$7::text->>'id'=$2))`)
  }

  const categories = [...new Map(sources.map(({ category, label }) => [category, { value: category, label }])).values()]
  // The same query returns filter options even when the selected category has no rows.
  const raw = sources.map(entry => entry.sql).join('\nUNION ALL\n')
  return {
    categories,
    values,
    sql: `WITH params AS (SELECT $2::text AS party, $7::text AS kind),
      activity(category,id,activity_date,label,reference,detail,amount,currency,status) AS (
        SELECT NULL::text,NULL::text,NULL::date,NULL::text,NULL::text,NULL::text,NULL::numeric,NULL::text,NULL::text WHERE false
        ${raw ? 'UNION ALL ' + raw : ''}
      ), filtered AS (
        SELECT * FROM activity WHERE ($8='all' OR category=$8)
          AND ($3::date IS NULL OR activity_date >= $3::date) AND ($4::date IS NULL OR activity_date <= $4::date)
      ), paged AS (
        SELECT * FROM filtered ORDER BY activity_date DESC,category,id LIMIT $5 OFFSET $6
      )
      SELECT (SELECT count(*)::int FROM filtered) AS total,
        COALESCE(json_agg(json_build_object('id',id,'category',category,'date',activity_date,'label',label,'reference',reference,
          'detail',detail,'amount',amount,'currency',COALESCE(paged.currency,(SELECT currency FROM companies WHERE id=$1),'INR'),'status',status)
          ORDER BY activity_date DESC,category,id),'[]'::json) AS rows
      FROM paged`,
  }
}
