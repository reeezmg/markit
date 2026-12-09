import 'dotenv/config';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { accountingReport } from '../apps/erp/server/features/reports/shared/report-accounting';
import { dailySourceSections, type DailyReportContext } from '../apps/erp/server/features/reports/daily/report-daily';
import { dailyReportBlock } from '../apps/erp/server/features/reports/daily/report-daily-blocks';
import { reportSections } from '../apps/erp/server/features/reports/shared/report-query';
import { accountingFundMovement } from '../apps/erp/server/features/reports/shared/report-fund-movement';

// Compare optimized SELECTs with the previous joins on the same database snapshot.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = await pool.connect();
const normalize = (value: any): any => Array.isArray(value)
  ? value.map(normalize).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, normalize(v)]))
    : typeof value === 'number' ? Number(value.toFixed(6)) : value;
try {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await db.query('SET LOCAL statement_timeout=30000');
  assert.equal((await db.query('SHOW transaction_read_only')).rows[0].transaction_read_only, 'on');
  const companies = (await db.query(`SELECT id,COALESCE(currency,'INR') AS currency FROM companies
    ORDER BY (name ILIKE '%city%center%') DESC,id`)).rows;
  const company = companies[0];
  const other = companies.find(row => row.id !== company.id && row.currency === company.currency);
  const legacyAccounting = { query: (sql: string, args?: any[]) => db.query(
    sql.slice(sql.indexOf('SELECT (SELECT COALESCE(json_agg(section)'))
      .replaceAll('JOIN report_journals j', 'JOIN accountant_v2_manual_journals j'), args) };
  for (const ids of [[company.id], ...(other ? [[company.id, other.id]] : [])]) {
    for (const [from, to] of [
      ['2026-11-01T00:00:00+05:30', '2026-11-30T23:59:59.999+05:30'],
      ['1900-01-01T00:00:00Z', '1900-01-02T23:59:59.999Z'],
    ]) {
      for (const balancesOnly of [false, true]) {
        assert.deepEqual(normalize(await accountingReport(db, ids, new Date(from), new Date(to), { balancesOnly })),
          normalize(await accountingReport(legacyAccounting, ids, new Date(from), new Date(to), { balancesOnly })),
          `Accounting parity: ${ids.length} companies, ${from}, balancesOnly=${balancesOnly}`);
      }
      const financial = await accountingReport(db, ids, new Date(from), new Date(to), { balancesOnly: true });
      const movement = await accountingFundMovement(db, ids, new Date(from), new Date(to));
      const expected = financial.accounts.filter(row => ['CASH', 'BANK'].includes(row.type))
        .map(({ opening, closing, code, category, ...account }) => account);
      assert.deepEqual(normalize(movement.accounts), normalize(expected));
      assert.equal(movement.balances.total.delta, financial.balances.total.delta);
      for (const type of ['cash', 'bank']) for (const amount of ['debit', 'credit', 'delta'])
        assert.equal(movement.balances[type][amount], financial.balances[type][amount]);
      assert.equal('opening' in movement.balances.cash, false);
      assert.equal('closing' in movement.balances.total, false);
    }
  }
  for (const useOriginalCleanupValues of [false, true]) {
    for (const [from, to] of [
      ['2026-11-01T00:00:00+05:30', '2026-11-30T23:59:59.999+05:30'],
      ['1900-01-01T00:00:00Z', '1900-01-02T23:59:59.999Z'],
    ]) {
      const context: DailyReportContext = { companyId: company.id, startDate: new Date(from), endDate: new Date(to),
        useOriginalCleanupValues, includeCleanupPrecedence: useOriginalCleanupValues };
      const sections = dailySourceSections(context);
      const legacySections = [sections.brands, sections.categories].map(sql => sql
        .replace('FROM daily_item_sales e', 'FROM entries e JOIN bills b ON e.bill_id=b.id')
        .replace('SUM(e.value)', `SUM(${useOriginalCleanupValues ? 'COALESCE(NULLIF(e.original_value,0),e.value)' : 'e.value'})`)
        .replace('GROUP BY', `WHERE b.company_id=$1 AND b.deleted=false AND b.payment_status IN ('PAID','PENDING')
          AND b.is_markit=false AND b.created_at BETWEEN $2 AND $3 AND ($4=true OR b.precedence IS NOT TRUE) GROUP BY`));
      const [brands, categories] = await reportSections(db, legacySections,
        [company.id, context.startDate.toISOString(), context.endDate.toISOString(), context.includeCleanupPrecedence]);
      const items = await dailyReportBlock(db, context, 'items');
      const project = (rows: any[]) => rows.map(row => ({ name: row.name, qty: Number(row.qty), sales: Number(row.total) }));
      assert.deepEqual(normalize(items.brandSales), normalize(project(brands.rows)));
      assert.deepEqual(normalize(items.categorySales), normalize(project(categories.rows)));
    }
  }
  console.log('PASS optimized/previous query parity: full accounting, balances-only, combined companies, opening history, empty periods and item cleanup modes');
} finally { await db.query('ROLLBACK'); db.release(); await pool.end(); }
