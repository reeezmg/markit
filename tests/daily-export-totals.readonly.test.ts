import 'dotenv/config';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { dailyExportSections, dailyExportReport, dailySourceSections } from '../apps/erp/server/features/reports/daily/report-daily';

// SELECT-only fixtures: run real grouping SQL without creating records or schemas.
const table = (name: string, columns: string, rows: object[]) =>
  `${name} AS (SELECT * FROM jsonb_to_recordset('${JSON.stringify(rows).replaceAll("'", "''")}'::jsonb) AS r(${columns}))`;
const bill = (created_at: string, grand_total: number, extra = {}) => ({ company_id: 'a', created_at, grand_total,
  payment_method: 'Cash', deleted: false, is_markit: false, payment_status: 'PAID', ...extra });
const fixtures = 'WITH ' + [
  table('bills', 'company_id text,created_at timestamp,grand_total numeric,original_grand_total numeric,payment_method text,split_payments jsonb,deleted boolean,is_markit boolean,payment_status text,precedence boolean', [
    bill('2026-10-31T18:29:59', 1000), // Before local November 1.
    bill('2026-11-01T18:29:59', 100, { original_grand_total: 200 }),
    bill('2026-11-01T04:00:00', 25),
    bill('2026-11-01T18:30:00', 50, { payment_status: 'PENDING', payment_method: 'Credit' }), // Local November 2.
    bill('2026-11-02T07:00:00', 999, { payment_method: 'Split', split_payments: [{ method: 'Cash', amount: 10 }, { method: 'Credit', amount: 30 }] }),
    bill('2026-11-02T08:00:00', 7, { original_grand_total: 70, precedence: true }),
    bill('2026-11-03T00:00:00', 8, { original_grand_total: 0 }),
    bill('2026-11-03T18:30:00', 1000), // After local November 3.
    ...[{ company_id: 'b' }, { deleted: true }, { is_markit: true }, { payment_status: 'DRAFT' }]
      .map(extra => bill('2026-11-01T03:00:00', 1000, extra)),
  ]),
  table('expenses', 'company_id text,expense_date timestamp,total_amount numeric,status text,expense_category_id text,payment_mode text', [
    ...[10, 5].map(total_amount => ({ company_id: 'a', expense_date: '2026-11-01T18:29:59', total_amount, status: 'Paid', expense_category_id: 'c' })),
    { company_id: 'a', expense_date: '2026-11-03T00:00:00', total_amount: 11, status: 'PAID', expense_category_id: 'c' },
    { company_id: 'a', expense_date: '2026-11-02T00:00:00', total_amount: 9, status: 'Pending', expense_category_id: 'c' },
    { company_id: 'b', expense_date: '2026-11-01T00:00:00', total_amount: 1000, status: 'PAID', expense_category_id: 'c' },
    { company_id: 'a', expense_date: '2026-11-03T18:30:00', total_amount: 1000, status: 'PAID', expense_category_id: 'c' },
  ]),
  table('salary_payments', 'company_id text,payment_date timestamp,amount numeric', [
    { company_id: 'a', payment_date: '2026-11-01T04:00:00', amount: 20 },
    { company_id: 'a', payment_date: '2026-11-01T18:30:00', amount: 7 },
    { company_id: 'b', payment_date: '2026-11-01T04:00:00', amount: 1000 },
  ]),
  table('expense_categories', 'id text,name text', [{ id: 'c', name: 'Office' }]),
].join(',') + ' ';
const pool = new Pool({ connectionString: process.env.DATABASE_URL }), db = await pool.connect();
const sum = (rows: any[], field: string) => rows.reduce((total, row) => total + Number(row[field]), 0);
try {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await db.query('SET LOCAL statement_timeout=45000');
  const context = { companyId: 'a', startDate: new Date('2026-11-01T00:00:00+05:30'),
    endDate: new Date('2026-11-03T23:59:59.999+05:30'), useOriginalCleanupValues: false, includeCleanupPrecedence: false };
  for (const originals of [false, true]) {
    const mode = { ...context, useOriginalCleanupValues: originals, includeCleanupPrecedence: originals };
    const sql = dailyExportSections(mode), args = ['a', mode.startDate.toISOString(), mode.endDate.toISOString(), originals];
    const sales = (await db.query(fixtures + sql.sales, args)).rows;
    assert.deepEqual(sales.map(row => [row.date, Number(row.amount)]), [
      ['2026-11-01', originals ? 225 : 125], ['2026-11-02', originals ? 160 : 90], ['2026-11-03', 8],
    ]);
    const expenses = (await db.query(fixtures + sql.expenses, args.slice(0, 3))).rows;
    assert.deepEqual(expenses.map(row => [row.date, Number(row.expenses), Number(row.salary), Number(row.total)]), [
      ['2026-11-01', 15, 20, 35], ['2026-11-02', 0, 7, 7], ['2026-11-03', 11, 0, 11],
    ]);
    assert.equal(sum(expenses, 'expenses'), Number((await db.query(fixtures + dailySourceSections(mode).expenses, args.slice(0, 3))).rows[0].total_expense));
    assert.equal(sum(expenses, 'total'), 53);
  }
  const city = (await db.query("SELECT id FROM companies WHERE name ILIKE '%city%center%' ORDER BY id LIMIT 1")).rows[0];
  assert.ok(city, 'City Center report company exists');
  for (const originals of [false, true]) {
    const queries: string[] = [];
    const exported = await dailyExportReport({ query: (sql, args) => { queries.push(sql); return db.query(sql, args); } }, {
      ...context, companyId: city.id, endDate: new Date('2026-11-30T23:59:59.999+05:30'),
      useOriginalCleanupValues: originals, includeCleanupPrecedence: originals,
    });
    assert.equal(queries.length, 3);
    assert.ok(queries.every(sql => !/invoice_number|original_subtotal|e\.note|sp\.note/.test(sql)), 'Downloads fetch grouped totals instead of individual details');
    for (const key of ['billsRes', 'expenseRows', 'salaryPayments']) assert.ok(!(key in exported));
    const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} != ${expected}`);
    near(sum(exported.dailySales, 'amount'), exported.sales.total_sales);
    near(sum(exported.dailyExpenses, 'expenses'), exported.expenses.total_expense || 0);
    near(sum(exported.dailyExpenses, 'salary'), exported.salaryGiven);
    near(sum(exported.dailyExpenses, 'total'), (exported.expenses.total_expense || 0) + exported.salaryGiven);
    for (const rows of [exported.dailySales, exported.dailyExpenses]) {
      assert.ok(rows.length <= 30);
      assert.deepEqual(rows.map(row => row.date), [...new Set(rows.map(row => row.date))].sort());
      assert.ok(rows.every(row => row.date >= '2026-11-01' && row.date <= '2026-11-30'));
    }
    console.log(`PASS City Center November daily export totals (${originals ? 'cleanup originals' : 'normal/cleaned'}): ${exported.dailySales.length} sales dates, ${exported.dailyExpenses.length} expense dates; three data queries.`);
  }
  const empty = await dailyExportReport(db, { ...context, companyId: city.id,
    startDate: new Date('1900-01-01T00:00:00Z'), endDate: new Date('1900-01-02T00:00:00Z') });
  assert.deepEqual(empty.dailySales, []);
  assert.deepEqual(empty.dailyExpenses, []);
  assert.equal(empty.sales.total_sales, 0);
  assert.equal(empty.salaryGiven, 0);
  console.log('PASS daily export grouping: split sales, cleanup originals/fallbacks, India midnight, paid expenses, salary-only days and company/date filters. Read-only database transaction.');
} finally { await db.query('ROLLBACK'); db.release(); await pool.end(); }
