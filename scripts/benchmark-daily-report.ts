import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { dailyReportBlock, type DailyReportBlock } from '../apps/erp/server/features/reports/daily/report-daily-blocks';
import { dailyReport, dailyExportReport } from '../apps/erp/server/features/reports/daily/report-daily';

// SELECT-only benchmark of the production loaders. No business records are saved.
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10,
  connectionTimeoutMillis: 15000,
});
const readOnlyDb = { query: async (sql: string, args?: any[]) => {
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN READ ONLY');
    await connection.query('SET LOCAL statement_timeout=60000');
    return await connection.query(sql, args);
  } finally {
    try { await connection.query('ROLLBACK'); } finally { connection.release(); }
  }
} };
const initial: DailyReportBlock[] = ['sales', 'expenses', 'transfers', 'transactions', 'investments', 'movement', 'items'];
const round = (n: number) => Math.round(n);
try {
  const companies = (await readOnlyDb.query(`SELECT id,name FROM companies
    WHERE name ILIKE '%city%center%' ORDER BY name`)).rows;
  if (companies.length !== 1) throw new Error(`Expected exactly one City Center company; found ${companies.length}`);
  const company = companies[0];
  const context = { companyId: company.id,
    startDate: new Date('2026-11-01T00:00:00+05:30'),
    endDate: new Date('2026-11-30T23:59:59.999+05:30'),
    useOriginalCleanupValues: false, includeCleanupPrecedence: false };
  console.log(JSON.stringify({ company, from: context.startDate, to: context.endDate, mode: 'normal, read-only',
    scope: 'Production API loaders; HTTP authorization, browser rendering and export file formatting excluded' }));
  const measure = async (name: string, run: (db: any) => Promise<any>) => {
    const start = performance.now();
    let sqlMs = 0, queryCount = 0;
    const db = { query: async (sql: string, args?: any[]) => {
      const t = performance.now();
      try { return await readOnlyDb.query(sql, args); }
      finally { sqlMs += performance.now() - t; queryCount++; }
    } };
    try {
      const result = await run(db);
      return { name, ms: round(performance.now() - start), queryMs: round(sqlMs), queryCount,
        bytes: Buffer.byteLength(JSON.stringify(result)) };
    } catch (error: any) {
      return { name, ms: round(performance.now() - start), queryMs: round(sqlMs), queryCount,
        error: error.code || error.name };
    }
  };
  const individual = [];
  for (const block of [...initial, 'balances', 'details', 'print', 'money'] as DailyReportBlock[]) {
    const result = await measure(block, db => dailyReportBlock(db, context, block));
    individual.push(result);
    console.log(JSON.stringify({ phase: 'individual', ...result }));
  }
  const parallel = [];
  for (let run = 1; run <= 3; run++) {
    const start = performance.now();
    const results = await Promise.all(initial.map(block => measure(block, db => dailyReportBlock(db, context, block))));
    const ms = round(performance.now() - start);
    const otherTransactionsMs = Math.max(...results.filter(r =>
      ['sales', 'expenses', 'transfers', 'transactions', 'investments'].includes(r.name)).map(r => r.ms));
    parallel.push({ run, ms, otherTransactionsMs, results });
    console.log(JSON.stringify({ phase: 'parallel', run, ms, otherTransactionsMs, results }));
  }
  const complete = await measure('complete report', db => dailyReport(db, context));
  console.log(JSON.stringify({ phase: 'complete', ...complete }));
  const exports = await measure('export data loader', db => dailyExportReport(db, context));
  console.log(JSON.stringify({ phase: 'export data', ...exports }));
  const output = process.env.REPORT_BENCHMARK_OUTPUT || 'output/daily-report-benchmark-city-center-2026-11.json';
  await mkdir('output', { recursive: true });
  await writeFile(output, JSON.stringify({ measuredAt: new Date().toISOString(), company,
    from: context.startDate, to: context.endDate, cleanup: false,
    scope: 'API loader timing, includes database network/pool wait and read-only transaction setup/rollback; excludes HTTP authorization, browser rendering, PDF/Excel formatting',
    individual, parallel, complete, exports }, null, 2));
  console.log(`Saved ${output}`);
} finally { await pool.end(); }
