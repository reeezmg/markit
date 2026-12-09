import { createError } from 'h3';
import { reportSections, type ReportDatabase } from './report-query';
import { reportNumber as number } from './report-accounting';

/** Selected-period funds only; opening/closing amounts are deliberately absent. */
export async function accountingFundMovement(db: ReportDatabase, ids: string[], from: Date, to: Date) {
  if (!ids.length) throw createError({ statusCode: 403, statusMessage: 'Company access required' });
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to)
    throw createError({ statusCode: 400, statusMessage: 'Invalid date range' });
  const [companyResult, accountResult] = await reportSections(db, [
    "SELECT id,COALESCE(currency,'INR') AS currency FROM companies WHERE id=ANY($1::text[])",
    `SELECT a.id,a.company_id,a.name,a.account_type::text AS type,
      COALESCE(m.debit,0)::text AS debit,COALESCE(m.credit,0)::text AS credit
    FROM fund_accounts a LEFT JOIN fund_movements m ON m.account_id=a.id AND m.company_id=a.company_id
    ORDER BY a.code NULLS LAST,a.name,a.id`,
  ], [ids, from.toISOString(), to.toISOString()], `WITH fund_journal_ids AS MATERIALIZED (
    SELECT id,company_id FROM accountant_v2_manual_journals
    WHERE company_id=ANY($1::text[]) AND status='PUBLISHED' AND deleted_at IS NULL AND journal_date<=$3
  ), fund_accounts AS MATERIALIZED (
    SELECT a.id,a.company_id,a.name,a.code,a.account_type FROM accountant_v2_accounting_accounts a
    WHERE a.company_id=ANY($1::text[]) AND a.account_type IN ('CASH','BANK')
      AND EXISTS (SELECT 1 FROM accountant_v2_manual_journal_lines l
        JOIN fund_journal_ids j ON j.id=l.journal_id AND j.company_id=l.company_id
        WHERE l.company_id=a.company_id AND l.account_id=a.id AND l.deleted_at IS NULL
        )
  ), fund_movements AS (
    SELECT l.account_id,l.company_id,
      SUM(CASE WHEN l.side='DEBIT' THEN round(l.amount*j.exchange_rate,2) ELSE 0 END) AS debit,
      SUM(CASE WHEN l.side='CREDIT' THEN round(l.amount*j.exchange_rate,2) ELSE 0 END) AS credit
    FROM accountant_v2_manual_journals j
    JOIN accountant_v2_manual_journal_lines l ON l.journal_id=j.id AND l.company_id=j.company_id
    JOIN fund_accounts a ON a.id=l.account_id AND a.company_id=l.company_id
    WHERE j.company_id=ANY($1::text[]) AND l.company_id=ANY($1::text[])
      AND j.status='PUBLISHED' AND j.deleted_at IS NULL AND l.deleted_at IS NULL
      AND j.journal_date BETWEEN $2 AND $3 GROUP BY l.account_id,l.company_id
  ) `);
  const companies = companyResult.rows;
  if (companies.length !== new Set(ids).size) throw createError({ statusCode: 404, statusMessage: 'Company not found' });
  if (new Set(companies.map(row => row.currency)).size !== 1)
    throw createError({ statusCode: 400, statusMessage: 'Select companies with the same base currency' });
  const accounts = accountResult.rows.map(row => ({ ...row, debit: number(row.debit), credit: number(row.credit),
    movement: number(Number(row.debit) - Number(row.credit)) }));
  const group = (type: string) => {
    const rows = accounts.filter(row => row.type === type);
    return { debit: number(rows.reduce((sum, row) => sum + row.debit, 0)),
      credit: number(rows.reduce((sum, row) => sum + row.credit, 0)),
      delta: number(rows.reduce((sum, row) => sum + row.movement, 0)) };
  };
  const cash = group('CASH'), bank = group('BANK');
  return { basis: 'posted-accounting', currency: companies[0].currency, accounts,
    balances: { cash, bank, total: { delta: number(cash.delta + bank.delta) } } };
}
