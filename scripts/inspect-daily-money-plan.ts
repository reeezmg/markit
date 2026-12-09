import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { accountingMoneyActivity } from '../apps/erp/server/features/reports/shared/report-accounting';

const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
const db = await pool.connect();
try {
  await db.query('BEGIN READ ONLY');
  await db.query('SET LOCAL statement_timeout=20000');
  const companies = (await db.query("SELECT id,name FROM companies WHERE name ILIKE '%city%center%' ORDER BY name")).rows;
  if (companies.length !== 1) throw new Error('City Center must match exactly one company');
  const company = companies[0];
  let sql = '', args: any[] = [];
  const captured = new Error('captured');
  try {
    await accountingMoneyActivity({ query: async (query, values) => {
      sql = query; args = values || []; throw captured;
    } }, [company.id], new Date('2026-11-01T00:00:00+05:30'), new Date('2026-11-30T23:59:59.999+05:30'), 'money');
  } catch (error) { if (error !== captured) throw error; }
  const indexes = (await db.query(`SELECT tablename,indexname,indexdef FROM pg_indexes
    WHERE schemaname='public' AND tablename IN ('accountant_v2_manual_journal_lines',
      'accountant_v2_manual_journals','accountant_v2_accounting_accounts','accountant_v2_accountant_audit')
    ORDER BY tablename,indexname`)).rows;
  const stats = (await db.query(`SELECT relname,n_live_tup,last_analyze,last_autoanalyze FROM pg_stat_user_tables
    WHERE schemaname='public' AND relname IN ('accountant_v2_manual_journal_lines','accountant_v2_manual_journals',
      'accountant_v2_accounting_accounts','accountant_v2_accountant_audit') ORDER BY relname`)).rows;
  const plan = (await db.query('EXPLAIN (FORMAT JSON) ' + sql, args)).rows[0]['QUERY PLAN'];
  const counts = (await db.query(`SELECT
    (SELECT count(*) FROM accountant_v2_accountant_audit WHERE company_id=$1 AND resource='transaction-history-import' AND action='imported') AS import_audits,
    (SELECT count(*) FROM accountant_v2_manual_journals WHERE company_id=$1 AND status='PUBLISHED' AND deleted_at IS NULL AND journal_date BETWEEN $2 AND $3) AS period_journals`,
    [company.id, args[1], args[2]])).rows[0];
  const nodes: any[] = [];
  function walk(node: any, depth = 0) {
    nodes.push({ depth, node: node['Node Type'], join: node['Join Type'], relation: node['Relation Name'],
      index: node['Index Name'], rows: node['Plan Rows'], cost: node['Total Cost'],
      indexCondition: node['Index Cond'], filter: node.Filter, joinFilter: node['Join Filter'], hash: node['Hash Cond'] });
    for (const child of node.Plans || []) walk(child, depth + 1);
  }
  walk(plan[0].Plan);
  const variantSql = sql;
  const start = performance.now();
  const variantPlan = (await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + variantSql, args)).rows[0]['QUERY PLAN'];
  const variantMs = Math.round(performance.now() - start);
  const output = { company, counts, indexes, stats, nodes, plan, variantMs, variantPlan,
    note: 'Current production query estimates and EXPLAIN ANALYZE in a read-only transaction.' };
  await mkdir('output', { recursive: true });
  await writeFile('output/daily-money-query-plan-2026-11.json', JSON.stringify(output, null, 2));
  console.log(JSON.stringify({ company, counts, stats, variantMs,
    variantExecutionMs: variantPlan[0]['Execution Time'], variantPlanningMs: variantPlan[0]['Planning Time'] }, null, 2));
} finally {
  await db.query('ROLLBACK'); db.release(); await pool.end();
}
