import { accountActivityFromRows, reportNumber } from '../shared/report-accounting';
import { reportSections, type ReportDatabase } from '../shared/report-query';

export type DailyMoneyKind = 'transfer' | 'money' | 'investment';
const grouped = (sql: string) => `SELECT id,name,type,kind,side,SUM(amount)::text AS amount
  FROM (${sql}) activity GROUP BY id,name,type,kind,side ORDER BY id,kind,side`;

const transfersSql = grouped(`
  SELECT a.id,a.name,a.account_type::text AS type,'transfer' AS kind,leg.side,
    round(t.amount*t.exchange_rate,2) AS amount
  FROM accountant_v2_account_transfers t
  CROSS JOIN LATERAL (VALUES (t.from_account_id,'CREDIT'),(t.to_account_id,'DEBIT')) leg(account_id,side)
  JOIN accountant_v2_accounting_accounts a ON a.id=leg.account_id AND a.company_id=t.company_id
  WHERE t.company_id=$1 AND t.deleted_at IS NULL AND t.transfer_date BETWEEN $2 AND $3
`);

const investmentsSql = `WITH events AS MATERIALIZED (
  SELECT e.company_id,e.kind,e.amount,e.details,
    CASE WHEN e.kind='REVERSAL' THEN COALESCE(NULLIF(e.details->>'originalKind',''),original.kind) ELSE e.kind END AS source_kind,
    CASE WHEN e.kind='REVERSAL' THEN COALESCE(original.details,e.details) ELSE e.details END AS source_details
  FROM accountant_v2_investor_events e LEFT JOIN accountant_v2_investor_events original
    ON original.id=e.reversed_id AND original.company_id=e.company_id
  WHERE e.company_id=$1 AND e.event_date BETWEEN $2::timestamp AND $3::timestamp
), source_events AS (
  SELECT e.kind,e.amount,e.source_kind,a.id AS account_id,a.name AS account_name,a.account_type::text AS account_type,
    upper(COALESCE(e.source_details->>'paymentMode','')) AS payment_mode
  FROM events e LEFT JOIN accountant_v2_loans loan
    ON loan.id=COALESCE(e.source_details->>'loanId',e.details->>'loanId') AND loan.company_id=e.company_id
  LEFT JOIN accountant_v2_accounting_accounts a ON a.company_id=e.company_id AND a.id=COALESCE(
    NULLIF(e.source_details->>'counterAccountId',''),e.source_details->'mapping'->>'counterAccountId',loan.accounts->>'bank')
  WHERE e.source_kind IN ('CAPITAL_IN','CAPITAL_OUT','PROFIT_PAY','LOAN_IN','LOAN_OUT')
    AND COALESCE(e.source_details->>'legacyStatus','COMPLETED')='COMPLETED'
) ${grouped(`
  SELECT CASE WHEN account_type IN ('CASH','BANK') THEN account_id ELSE 'source-investment:'||
      CASE WHEN payment_mode='CASH' THEN 'cash' WHEN payment_mode IN ('BANK','UPI','CARD','CHEQUE') THEN 'bank' ELSE 'unassigned' END END AS id,
    CASE WHEN account_type IN ('CASH','BANK') THEN account_name WHEN payment_mode='CASH' THEN 'Cash'
      WHEN payment_mode IN ('BANK','UPI','CARD','CHEQUE') THEN 'Bank' ELSE 'Unassigned' END AS name,
    CASE WHEN account_type IN ('CASH','BANK') THEN account_type WHEN payment_mode='CASH' THEN 'CASH'
      WHEN payment_mode IN ('BANK','UPI','CARD','CHEQUE') THEN 'BANK' ELSE 'UNASSIGNED' END AS type,
    'investment' AS kind,
    CASE WHEN (source_kind IN ('CAPITAL_IN','LOAN_IN')) <> (kind='REVERSAL') THEN 'DEBIT' ELSE 'CREDIT' END AS side,amount
  FROM source_events
`)}`;

// Reads the money-source snapshot maintained atomically with current journals.
const transactionsSql = grouped(`
  SELECT a.id,a.name,a.account_type::text AS type,'money' AS kind,
    CASE s.direction WHEN 'RECEIVE' THEN 'DEBIT' ELSE 'CREDIT' END AS side,round(s.amount*s.exchange_rate,2) AS amount
  FROM accountant_v2_money_sources s JOIN accountant_v2_accounting_accounts a
    ON a.id=s.money_account_id AND a.company_id=s.company_id
  WHERE s.company_id=$1 AND s.status='PUBLISHED' AND s.deleted_at IS NULL
    AND a.account_type IN ('CASH','BANK') AND s.transaction_date BETWEEN $2 AND $3
`);

export async function dailyMoneyActivity(db: ReportDatabase, companyId: string, from: Date, to: Date, kind?: DailyMoneyKind) {
  const sql = { transfer: transfersSql, money: transactionsSql, investment: investmentsSql };
  const sections = await reportSections(db, kind ? [sql[kind]] : Object.values(sql),
    [companyId, from.toISOString(), to.toISOString()]);
  const rows = sections.flatMap(section => section.rows);
  const result: ReturnType<typeof accountActivityFromRows> & {
    investments: { unassigned?: { debit: number; credit: number; net: number } }
  } = accountActivityFromRows(rows.filter(row => row.type !== 'UNASSIGNED'));
  const unassigned = rows.filter(row => row.type === 'UNASSIGNED');
  if (unassigned.length) {
    const amount = { debit: 0, credit: 0, net: 0 };
    for (const row of unassigned) {
      amount[row.side === 'DEBIT' ? 'debit' : 'credit'] += Number(row.amount);
    }
    amount.debit = reportNumber(amount.debit); amount.credit = reportNumber(amount.credit);
    amount.net = reportNumber(amount.debit - amount.credit);
    result.investments.unassigned = amount;
    result.investmentsDisplay.push({ id: 'unassigned-investments', name: 'Unassigned', type: 'UNASSIGNED', ...amount });
  }
  return result;
}
