import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { dailyReportBlock, type DailyReportBlock } from '../apps/erp/server/features/reports/daily/report-daily-blocks';
import { dailyExportReport } from '../apps/erp/server/features/reports/daily/report-daily';

const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
const db = await pool.connect();
try {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await db.query('SET LOCAL statement_timeout=30000');
  const companies = (await db.query("SELECT id,name FROM companies WHERE name ILIKE '%city%center%' ORDER BY name")).rows;
  if (companies.length !== 1) throw new Error('City Center must match exactly one company');
  const company = companies[0];
  const context = { companyId: company.id, startDate: new Date('2026-11-01T00:00:00+05:30'),
    endDate: new Date('2026-11-30T23:59:59.999+05:30'), useOriginalCleanupValues: false, includeCleanupPrecedence: false };
  const plans: any[] = [];
  let label = '';
  const inspected = { query: async (sql: string, args?: any[]) => {
    const plan = (await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + sql, args)).rows[0]['QUERY PLAN'];
    const scans: any[] = [];
    function walk(node: any) {
      if (node['Relation Name'] || node['Subplan Name']) scans.push({ node: node['Node Type'],
        relation: node['Relation Name'], subplan: node['Subplan Name'], index: node['Index Name'],
        estimatedRows: node['Plan Rows'], actualRows: node['Actual Rows'], loops: node['Actual Loops'],
        totalMs: Math.round(node['Actual Total Time'] * node['Actual Loops'] * 100) / 100,
        removedRows: node['Rows Removed by Filter'], removedByJoin: node['Rows Removed by Join Filter'] });
      for (const child of node.Plans || []) walk(child);
    }
    walk(plan[0].Plan);
    const result = { label, executionMs: plan[0]['Execution Time'], planningMs: plan[0]['Planning Time'], scans, plan };
    plans.push(result);
    console.log(JSON.stringify({ label, executionMs: result.executionMs, scans }));
    return db.query(sql, args);
  } };
  for (const block of ['sales', 'expenses', 'transfers', 'transactions', 'investments', 'movement', 'balances', 'items', 'details', 'print'] as DailyReportBlock[]) {
    label = block;
    await dailyReportBlock(inspected, context, block);
  }
  label = 'complete/export';
  await dailyExportReport(inspected, context);
  await mkdir('output', { recursive: true });
  await writeFile('output/daily-query-plans-city-center-2026-11.json', JSON.stringify({ company, context, plans }, null, 2));
} finally { await db.query('ROLLBACK'); db.release(); await pool.end(); }
