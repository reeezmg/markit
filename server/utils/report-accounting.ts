import { reportSections } from './report-query';
import { createError } from 'h3';

type Queryable = { query: (sql: string, args?: any[]) => Promise<any> };
export const reportNumber = (value: any) => Math.round(Number(value || 0) * 100) / 100 + 0;
export function reportWindow(query: Record<string, any>) {
  const parse = (value: any) => {
    if (typeof value === 'string' && value.startsWith('"')) {
      try {
        return JSON.parse(value);
      } catch {
        throw createError({ statusCode: 400, statusMessage: 'Invalid date' });
      }
    }
    return value;
  };
  const from = new Date(parse(query.startDate || query.from || 0)),
    to = new Date(parse(query.endDate || query.to || Date.now()));
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to)
    throw createError({ statusCode: 400, statusMessage: 'Select a valid date range' });
  return { from, to };
}

/** Read only. Posted journals are the sole source of financial totals. */
export async function accountingReport(db: Queryable, companyIds: string[], from: Date, to: Date, options: { balancesOnly?: boolean } = {}) {
  if (!companyIds.length)
    throw createError({ statusCode: 403, statusMessage: 'Company access required' });
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to)
    throw createError({ statusCode: 400, statusMessage: 'Invalid date range' });
  const args = [companyIds, from.toISOString(), to.toISOString()];
  const sections = await reportSections(
    db,
    [
      "SELECT id,name,COALESCE(currency,'INR') AS currency FROM companies WHERE id=ANY($1::text[])",
      `SELECT a.id,a.company_id,a.name,a.code,a.account_type::text AS type,a.category::text AS category,
  COALESCE(sum(CASE WHEN j.journal_date<$2 THEN CASE l.side WHEN 'DEBIT' THEN round(l.amount*j.exchange_rate,2) ELSE -round(l.amount*j.exchange_rate,2) END ELSE 0 END),0)::text AS opening,
  COALESCE(sum(CASE WHEN j.journal_date>=$2 AND l.side='DEBIT' THEN round(l.amount*j.exchange_rate,2) ELSE 0 END),0)::text AS debit,
  COALESCE(sum(CASE WHEN j.journal_date>=$2 AND l.side='CREDIT' THEN round(l.amount*j.exchange_rate,2) ELSE 0 END),0)::text AS credit
 FROM accountant_v2_manual_journal_lines l JOIN report_journals j ON j.id=l.journal_id AND j.company_id=l.company_id
 JOIN accountant_v2_accounting_accounts a ON a.id=l.account_id AND a.company_id=l.company_id
 WHERE l.company_id=ANY($1::text[]) AND j.company_id=ANY($1::text[]) AND j.status='PUBLISHED' AND j.deleted_at IS NULL AND l.deleted_at IS NULL AND j.journal_date<=$3
 ${options.balancesOnly ? "AND a.account_type IN ('CASH','BANK','ACCOUNTS_RECEIVABLE')" : ''}
 GROUP BY a.id,a.company_id,a.name,a.code,a.account_type,a.category ORDER BY a.code NULLS LAST,a.name,a.id`,
      options.balancesOnly ? 'SELECT NULL AS amount WHERE false' : `SELECT j.id,round(sum(CASE l.side WHEN 'DEBIT' THEN round(l.amount*j.exchange_rate,2) ELSE -round(l.amount*j.exchange_rate,2) END),2)::text AS amount
 FROM accountant_v2_manual_journal_lines l JOIN report_journals j ON j.id=l.journal_id AND j.company_id=l.company_id
 JOIN accountant_v2_accounting_accounts a ON a.id=l.account_id AND a.company_id=l.company_id
 WHERE l.company_id=ANY($1::text[]) AND j.company_id=ANY($1::text[]) AND j.status='PUBLISHED' AND j.deleted_at IS NULL AND l.deleted_at IS NULL AND a.account_type IN ('CASH','BANK') AND j.journal_date BETWEEN $2 AND $3 GROUP BY j.id`,
      options.balancesOnly ? 'SELECT NULL AS date WHERE false' : `SELECT j.journal_date::date::text AS date,
  COALESCE(sum(CASE WHEN a.account_type IN ('INCOME','OTHER_INCOME') THEN CASE l.side WHEN 'CREDIT' THEN round(l.amount*j.exchange_rate,2) ELSE -round(l.amount*j.exchange_rate,2) END ELSE 0 END),0)::text AS sales,
  COALESCE(sum(CASE WHEN a.account_type IN ('EXPENSE','OTHER_EXPENSE') THEN CASE l.side WHEN 'DEBIT' THEN round(l.amount*j.exchange_rate,2) ELSE -round(l.amount*j.exchange_rate,2) END ELSE 0 END),0)::text AS expenses,
  COALESCE(sum(CASE WHEN a.account_type='COST_OF_GOODS_SOLD' THEN CASE l.side WHEN 'DEBIT' THEN round(l.amount*j.exchange_rate,2) ELSE -round(l.amount*j.exchange_rate,2) END ELSE 0 END),0)::text AS cogs
 FROM accountant_v2_manual_journal_lines l JOIN report_journals j ON j.id=l.journal_id AND j.company_id=l.company_id
 JOIN accountant_v2_accounting_accounts a ON a.id=l.account_id AND a.company_id=l.company_id
 WHERE l.company_id=ANY($1::text[]) AND j.company_id=ANY($1::text[]) AND j.status='PUBLISHED' AND j.deleted_at IS NULL AND l.deleted_at IS NULL AND j.journal_date BETWEEN $2 AND $3
 AND a.category IN ('INCOME','EXPENSE') GROUP BY j.journal_date::date ORDER BY j.journal_date::date`,
    ],
    args,
    `WITH report_journals AS MATERIALIZED (
      SELECT id,company_id,journal_date,exchange_rate,status,deleted_at
      FROM accountant_v2_manual_journals
      WHERE company_id=ANY($1::text[]) AND status='PUBLISHED' AND deleted_at IS NULL AND journal_date<=$3
    ) `
  );
  const companies = sections[0].rows;
  if (companies.length !== new Set(companyIds).size)
    throw createError({ statusCode: 404, statusMessage: 'Company not found' });
  if (new Set(companies.map((c: any) => c.currency)).size !== 1)
    throw createError({
      statusCode: 400,
      statusMessage: 'Select companies with the same base currency',
    });

  const rows = sections[1].rows;
  const accounts = rows.map((r: any) => ({
    ...r,
    opening: reportNumber(r.opening),
    debit: reportNumber(r.debit),
    credit: reportNumber(r.credit),
    movement: reportNumber(Number(r.debit) - Number(r.credit)),
    closing: reportNumber(Number(r.opening) + Number(r.debit) - Number(r.credit)),
  }));
  const sum = (match: (r: any) => boolean, field: string) =>
    reportNumber(accounts.filter(match).reduce((n: number, r: any) => n + r[field], 0));
  const group = (types: string[]) => {
    const match = (r: any) => types.includes(r.type);
    return {
      opening: sum(match, 'opening'),
      debit: sum(match, 'debit'),
      credit: sum(match, 'credit'),
      delta: sum(match, 'movement'),
      closing: sum(match, 'closing'),
    };
  };
  const cash = group(['CASH']),
    bank = group(['BANK']),
    receivable = group(['ACCOUNTS_RECEIVABLE']),
    payable = group(['ACCOUNTS_PAYABLE']),
    stock = group(['STOCK']);
  const sales = -sum((r: any) => r.type === 'INCOME', 'movement'),
    otherIncome = -sum((r: any) => r.type === 'OTHER_INCOME', 'movement');
  const cogs = sum((r: any) => r.type === 'COST_OF_GOODS_SOLD', 'movement'),
    expenses = sum((r: any) => ['EXPENSE', 'OTHER_EXPENSE'].includes(r.type), 'movement');
  const gross = reportNumber(sales - cogs),
    net = reportNumber(gross + otherIncome - expenses);
  const pnl = {
    totalSales: sales,
    otherIncome,
    totalCOGS: cogs,
    totalProfitBeforeExpense: gross,
    netProfitBeforeExpense: gross,
    totalExpenses: expenses,
    netProfit: net,
    marginPct: sales ? reportNumber((net / sales) * 100) : 0,
    overallMarginPercent: sales ? reportNumber((gross / sales) * 100) : 0,
  };
  const assets = sum((r: any) => r.category === 'ASSET', 'closing'),
    liabilities = -sum((r: any) => r.category === 'LIABILITY', 'closing'),
    equity = -sum((r: any) => r.category === 'EQUITY', 'closing');
  const retainedResult = -sum((r: any) => ['INCOME', 'EXPENSE'].includes(r.category), 'closing');
  const moneyFlow = sections[2].rows;
  const received = reportNumber(
      moneyFlow.reduce((n: number, r: any) => n + Math.max(0, Number(r.amount)), 0)
    ),
    paid = reportNumber(
      moneyFlow.reduce((n: number, r: any) => n + Math.max(0, -Number(r.amount)), 0)
    );
  const series = sections[3].rows.map((r: any) => ({
    date: r.date,
    sales: reportNumber(r.sales),
    expenses: reportNumber(r.expenses),
    profit: reportNumber(Number(r.sales) - Number(r.expenses) - Number(r.cogs)),
  }));
  return {
    basis: 'posted-accounting',
    currency: companies[0].currency,
    companies,
    window: { from: from.toISOString(), to: to.toISOString() },
    accounts,
    pnl,
    balances: {
      cash,
      bank,
      receivable,
      payable,
      stock,
      total: {
        opening: reportNumber(cash.opening + bank.opening),
        closing: reportNumber(cash.closing + bank.closing),
        delta: reportNumber(cash.delta + bank.delta),
      },
    },
    balanceSheet: {
      assets,
      liabilities,
      equity,
      retainedResult,
      netAssets: reportNumber(assets - liabilities),
      difference: reportNumber(assets - liabilities - equity - retainedResult),
    },
    cashFlow: { received, paid, net: reportNumber(received - paid) },
    timeSeries: series,
  };
}

/** Compare recorded tax movements, not eligibility or a statutory filing result. */
export async function taxAccountingReport(db: Queryable, companyId: string, from: Date, to: Date) {
  const { rows } = await db.query(
    `WITH roles AS (SELECT 'output' AS role,accounts->>'outputTax' AS id FROM accountant_v2_erp_settings WHERE company_id=$1
 UNION SELECT 'input',accounts->>'inputTax' FROM accountant_v2_erp_settings WHERE company_id=$1
 UNION SELECT 'output',accounts->>'outputTax' FROM accountant_v2_erp_sources WHERE company_id=$1
 UNION SELECT 'input',accounts->>'inputTax' FROM accountant_v2_erp_sources WHERE company_id=$1
 UNION SELECT 'input',account_id FROM accountant_v2_distributor_mappings WHERE company_id=$1 AND role='tax'
 UNION SELECT 'input',accounts->>'tax' FROM accountant_v2_distributor_sources WHERE company_id=$1), tax AS (
 SELECT r.role, SUM(CASE l.side WHEN 'DEBIT' THEN round(l.amount*j.exchange_rate,2) ELSE -round(l.amount*j.exchange_rate,2) END) AS amount
 FROM roles r JOIN accountant_v2_manual_journal_lines l ON l.account_id=r.id AND l.company_id=$1
 JOIN accountant_v2_manual_journals j ON j.id=l.journal_id AND j.company_id=l.company_id
 WHERE j.status='PUBLISHED' AND j.deleted_at IS NULL AND l.deleted_at IS NULL AND j.journal_date BETWEEN $2 AND $3
 GROUP BY r.role
 ) SELECT COALESCE(c.currency,'INR') AS currency,
 COALESCE((SELECT amount FROM tax WHERE role='input'),0)::text AS input,
 COALESCE((SELECT -amount FROM tax WHERE role='output'),0)::text AS output
 FROM companies c WHERE c.id=$1`,
    [companyId, from.toISOString(), to.toISOString()]
  );
  if (!rows.length) throw createError({ statusCode: 404, statusMessage: 'Company not found' });
  return {
    basis: 'posted-accounting',
    inputTax: reportNumber(rows[0].input),
    outputTax: reportNumber(rows[0].output),
    currency: rows[0].currency,
  };
}

export async function accountingMoneyActivity(db: Queryable, ids: string[], from: Date, to: Date,
  kind?: 'transfer' | 'money' | 'investment') {
  // Keep the small import subset out of a correlated scan over the company's
  // entire audit history for every journal line, even with poor row estimates.
  const rows = (
    await db.query(
      `WITH money_import_audits AS MATERIALIZED (
 SELECT id,company_id,"after" FROM accountant_v2_accountant_audit
 WHERE company_id=ANY($1::text[]) AND resource='transaction-history-import' AND action='imported'
 ), activity_journals AS MATERIALIZED (
 SELECT j.id,j.company_id,j.exchange_rate,COALESCE(parent.source_type,j.source_type) AS activity_source,
   audit."after"->'sourceRow'->>'party_type' AS audit_party
 FROM accountant_v2_manual_journals j
 LEFT JOIN accountant_v2_manual_journals parent ON parent.id=j.reversed_from_id AND parent.company_id=j.company_id
 LEFT JOIN money_import_audits audit ON audit.company_id=j.company_id AND audit."after"->>'journalId'=COALESCE(parent.id,j.id)
 WHERE j.company_id=ANY($1::text[]) AND j.status='PUBLISHED' AND j.deleted_at IS NULL AND j.journal_date BETWEEN $2 AND $3
 AND (COALESCE(parent.source_type,j.source_type) IN ('ACCOUNT_TRANSFER','MONEY_RECEIVE','MONEY_PAY','LEGACY_MONEY_RECEIVE','LEGACY_MONEY_PAY','INVESTOR','LEGACY_INVESTOR','INVESTOR_REVERSAL') OR audit.id IS NOT NULL)
 ${kind ? `AND CASE WHEN COALESCE(parent.source_type,j.source_type)='ACCOUNT_TRANSFER' THEN 'transfer'
   WHEN COALESCE(parent.source_type,j.source_type) IN ('INVESTOR','LEGACY_INVESTOR','INVESTOR_REVERSAL') THEN 'investment' ELSE 'money' END=$4` : ''}
 )
 SELECT id,name,type,kind,party,side,SUM(amount)::text AS amount FROM (SELECT a.id,a.name,a.account_type::text AS type,
  CASE WHEN j.activity_source='ACCOUNT_TRANSFER' THEN 'transfer'
       WHEN j.activity_source IN ('INVESTOR','LEGACY_INVESTOR','INVESTOR_REVERSAL') THEN 'investment' ELSE 'money' END AS kind,
  CASE WHEN l.distributor_id IS NOT NULL THEN 'SUPPLIER' WHEN l.source_parties ? 'user' THEN 'EMPLOYEE' WHEN l.source_parties ? 'client' THEN 'CUSTOMER' ELSE COALESCE(j.audit_party,'OTHER') END AS party,
  l.side,round(l.amount*j.exchange_rate,2) AS amount
 FROM accountant_v2_manual_journal_lines l JOIN activity_journals j ON j.id=l.journal_id AND j.company_id=l.company_id
 JOIN accountant_v2_accounting_accounts a ON a.id=l.account_id AND a.company_id=l.company_id
 WHERE l.company_id=ANY($1::text[]) AND l.deleted_at IS NULL
 AND (a.account_type IN ('CASH','BANK') OR j.activity_source='ACCOUNT_TRANSFER')
 ) activity ${kind ? 'WHERE kind=$4 ' : ''}GROUP BY id,name,type,kind,party,side ORDER BY id,kind,party,side`,
      kind ? [ids, from.toISOString(), to.toISOString(), kind] : [ids, from.toISOString(), to.toISOString()]
    )
  ).rows;
  return moneyActivityFromRows(rows);
}

/** Shared formatting for already grouped activity, independent of its source. */
export function moneyActivityFromRows(rows: any[]) {
  const byPartyIn: Record<string, number> = {}, byPartyOut: Record<string, number> = {};
  for (const row of rows) {
    if (row.kind !== 'money') continue;
    const parties = row.side === 'DEBIT' ? byPartyIn : byPartyOut;
    parties[row.party] = reportNumber((parties[row.party] || 0) + reportNumber(row.amount));
  }
  const incoming = reportNumber(Object.values(byPartyIn).reduce((a, b) => a + b, 0));
  const outgoing = reportNumber(Object.values(byPartyOut).reduce((a, b) => a + b, 0));
  return { ...accountActivityFromRows(rows), moneyTransactions: {
    in: { total: incoming, byParty: byPartyIn }, out: { total: outgoing, byParty: byPartyOut },
    net: reportNumber(incoming - outgoing),
  } };
}

/** Daily needs account activity only; financial callers additionally group parties. */
export function accountActivityFromRows(rows: any[]) {
  const transfers = new Map<string, any>(),
    transactionAccounts = new Map<string, any>(),
    investmentAccounts = new Map<string, any>(),
    transactions = { cash: { debit: 0, credit: 0, net: 0 }, bank: { debit: 0, credit: 0, net: 0 } },
    investments = { cash: { debit: 0, credit: 0, net: 0 }, bank: { debit: 0, credit: 0, net: 0 } };
  for (const r of rows) {
    const amount = reportNumber(r.amount),
      sign = r.side === 'DEBIT' ? 1 : -1;
    if (r.kind === 'transfer') {
      const item = transfers.get(r.id) || {
        name: r.name,
        type: r.type,
        debit: 0,
        credit: 0,
        net: 0,
      };
      item[r.side === 'DEBIT' ? 'debit' : 'credit'] = reportNumber(
        item[r.side === 'DEBIT' ? 'debit' : 'credit'] + amount
      );
      item.net = reportNumber(item.net + sign * amount);
      transfers.set(r.id, item);
    } else {
      const activity = r.kind === 'investment' ? investments : transactions;
      const group = r.type === 'CASH' ? activity.cash : activity.bank;
      group[r.side === 'DEBIT' ? 'debit' : 'credit'] = reportNumber(
        group[r.side === 'DEBIT' ? 'debit' : 'credit'] + amount
      );
      group.net = reportNumber(group.net + sign * amount);
      const details = r.kind === 'investment' ? investmentAccounts : transactionAccounts;
      const item = details.get(r.id) || { id: r.id, name: r.name, type: r.type, debit: 0, credit: 0, net: 0 };
      item[r.side === 'DEBIT' ? 'debit' : 'credit'] = reportNumber(
        item[r.side === 'DEBIT' ? 'debit' : 'credit'] + amount
      );
      item.net = reportNumber(item.net + sign * amount);
      details.set(r.id, item);
    }
  }
  const transferTotal = (type: string) =>
    [...transfers.values()]
      .filter((r) => r.type === type)
      .reduce(
        (n, r) => ({
          debit: reportNumber(n.debit + r.debit),
          credit: reportNumber(n.credit + r.credit),
          net: reportNumber(n.net + r.net),
        }),
        { debit: 0, credit: 0, net: 0 }
      );
  return {
    transfers: { cash: transferTotal('CASH'), bank: transferTotal('BANK') },
    transfersDisplay: [...transfers.values()],
    transactions,
    investments,
    transactionsDisplay: [...transactionAccounts.values()],
    investmentsDisplay: [...investmentAccounts.values()],
  };
}
