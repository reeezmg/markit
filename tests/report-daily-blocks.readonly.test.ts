import 'dotenv/config';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { dailyReport, dailyExportReport, type DailyReportContext } from '../apps/erp/server/features/reports/daily/report-daily';
import { dailyReportBlock, dailyReportBlocks } from '../apps/erp/server/features/reports/daily/report-daily-blocks';
import { accountingMoneyActivity } from '../apps/erp/server/features/reports/shared/report-accounting';

// No fixtures, writes, or schema application. Fail closed at the PostgreSQL session.
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8,
  connectionTimeoutMillis: 10000 });
const normalize = (value: any): any => Array.isArray(value)
  ? value.map(normalize).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  : value && typeof value === 'object' && !(value instanceof Date)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, normalize(item)]))
    : typeof value === 'number' ? Number(value.toFixed(6)) : value;
try {
  const db = await pool.connect();
  let companyId: string;
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await db.query('SET LOCAL statement_timeout=45000');
    assert.equal((await db.query('SHOW transaction_read_only')).rows[0].transaction_read_only, 'on');
    const companies = await db.query(`SELECT id FROM companies
      WHERE ($1::text IS NULL OR id=$1) ORDER BY (name ILIKE '%city%center%') DESC,id LIMIT 1`,
      [process.env.REPORT_COMPANY_ID || null]);
    assert.ok(companies.rows.length, 'A report company must exist');
    companyId = companies.rows[0].id;
    for (const [from, to] of (process.env.REPORT_BENCHMARK_ONLY ? [] : [
      ['2026-07-08T00:00:00Z', '2026-07-09T23:59:59.999Z'],
      ['2025-11-16T00:00:00Z', '2026-11-16T23:59:59.999Z'],
      ['2026-10-31T18:30:00.000Z', '2026-11-30T18:29:59.999Z'],
      ['1900-01-01T00:00:00Z', '1900-01-02T23:59:59.999Z'],
    ])) {
      for (const [useOriginalCleanupValues, includeCleanupPrecedence] of [[false, false], [true, true]]) {
        const context: DailyReportContext = { companyId, startDate: new Date(from), endDate: new Date(to),
          useOriginalCleanupValues, includeCleanupPrecedence };
        const full = await dailyReport(db, context);
        for (const block of dailyReportBlocks) {
          const part: any = await dailyReportBlock(db, context, block);
          if (block === 'print') {
            assert.deepEqual(normalize(part.creditBills), normalize(full.creditBills));
            const expected = (await db.query('SELECT COALESCE(SUM(total_amount),0) AS amount FROM expenses WHERE company_id=$1 AND expense_date BETWEEN $2 AND $3', [companyId, from, to])).rows[0];
            assert.equal(part.expenses.reduce((sum, row) => sum + row.totalAmount, 0), Number(expected.amount));
            assert.ok(part.expenses.every(row => !('createdAt' in row)));
            continue;
          }
          for (const [key, value] of Object.entries(part)) {
            if (key === 'salaryByPaymentMethod') {
              const expected: Record<string, number> = {};
              for (const row of full.salaryPayments) expected[row.paymentMode] = (expected[row.paymentMode] || 0) + row.amount;
              assert.deepEqual(normalize(value), normalize(expected));
            } else if (key === 'salaryPayments') {
              assert.deepEqual(normalize(value), normalize(full.salaryPayments.map(({ note, ...row }) => row)));
            } else if (key === 'financial') {
              const financial = value as any;
              if (block === 'movement') {
                for (const field of ['cash', 'bank']) for (const amount of ['debit', 'credit', 'delta'])
                  assert.equal(financial.balances[field][amount], full.financial.balances[field][amount]);
                assert.equal(financial.balances.total.delta, full.financial.balances.total.delta);
                assert.equal(financial.balances.total.opening, undefined);
                const expected = full.financial.accounts.filter(account => ['CASH', 'BANK'].includes(account.type))
                  .map(({ opening, closing, code, category, ...account }) => account);
                assert.deepEqual(normalize(financial.accounts), normalize(expected));
                continue;
              }
              for (const field of ['cash', 'bank', 'receivable', 'total'])
                assert.deepEqual(normalize(financial.balances[field]), normalize(full.financial.balances[field]), field);
              assert.deepEqual(normalize(financial.accounts), normalize(full.financial.accounts.filter(
                account => ['CASH', 'BANK', 'ACCOUNTS_RECEIVABLE'].includes(account.type))));
              assert.equal(financial.currency, full.financial.currency);
              assert.equal(financial.pnl, undefined);
            } else assert.deepEqual(normalize(value), normalize(full[key]), `${block}.${key}`);
          }
        }
        const exportQueries: string[] = [];
        const exported = await dailyExportReport({ query: (sql, args) => { exportQueries.push(sql); return db.query(sql, args); } }, context);
        assert.equal(exportQueries.length, 3);
        assert.ok(exportQueries.every(sql => !/daily_item_sales|JOIN brands|JOIN categories|AS "accountName"/.test(sql)), 'downloads do not fetch unused item or credit-bill sections');
        assert.equal(exported.sales.total_sales, full.totalSales);
        assert.equal(exported.totalCollections, full.totalCollections);
        assert.equal(exported.salaryGiven, full.salaryExpense);
        const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.000001);
        near(exported.dailySales.reduce((sum, row) => sum + row.amount, 0), full.totalSales);
        near(exported.dailyExpenses.reduce((sum, row) => sum + row.total, 0), full.totalExpenses);
        assert.deepEqual(normalize(exported.investments), normalize(full.investments));
        for (const [source, exportedRows] of [[full.transfers, exported.transfers], [full.transactions, exported.transactions]]) {
          assert.deepEqual(exportedRows, { cash_debit: source.cash.debit, cash_credit: source.cash.credit,
            bank_debit: source.bank.debit, bank_credit: source.bank.credit });
        }
        const { note: ignored, ...firstSalary } = full.salaryPayments[0] || {};
        assert.ok(!('type' in firstSalary) && !('userPhone' in firstSalary));
        // Compare SQL grouping with the previous per-line accumulation, including FX/reversals.
        const rawDb = { query: (sql: string, args?: any[]) => {
          const start = sql.indexOf('FROM (SELECT ');
          const end = sql.indexOf(') activity GROUP BY');
          // Retain the import CTE while removing only the final grouping.
          const aggregate = sql.indexOf('SELECT id,name,type,kind,party,side,SUM');
          return db.query(sql.slice(0, aggregate) + sql.slice(start + 6, end), args);
        } };
        assert.deepEqual(normalize(await accountingMoneyActivity(db, [companyId], context.startDate, context.endDate)),
          normalize(await accountingMoneyActivity(rawDb, [companyId], context.startDate, context.endDate)));
      }
      console.log('PASS daily block parity: ' + from.slice(0, 10) + ' to ' + to.slice(0, 10));
    }
    await db.query('ROLLBACK');
  } finally { db.release(); }
  const context: DailyReportContext = { companyId, startDate: new Date('2025-11-16T00:00:00Z'),
    endDate: new Date('2026-11-16T23:59:59.999Z'), useOriginalCleanupValues: false, includeCleanupPrecedence: false };
  const started = performance.now();
  const readOnlyDb = { query: async (sql: string, args?: any[]) => {
    const connection = await pool.connect();
    try {
      await connection.query('BEGIN READ ONLY');
      await connection.query('SET LOCAL statement_timeout=45000');
      return await connection.query(sql, args);
    } finally { await connection.query('ROLLBACK'); connection.release(); }
  } };
  const timings = await Promise.all(dailyReportBlocks.filter(block => block !== 'details' && block !== 'print' && block !== 'money' && block !== 'balances').map(async block => {
    const start = performance.now();
    await dailyReportBlock(readOnlyDb, context, block);
    return { block, ms: Math.round(performance.now() - start) };
  }));
  console.log(JSON.stringify({ range: 'one year', ms: Math.round(performance.now() - started), timings }));
  if (!process.env.REPORT_BENCHMARK_ONLY)
    console.log('PASS read-only daily block parity: short/year/empty ranges, cleanup modes, grouped movements.');
} finally { await pool.end(); }
