import 'dotenv/config';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Pool} from 'pg';
import {dailyMoneyActivity} from '../apps/erp/server/features/reports/daily/report-daily-money';
import {accountingMoneyActivity} from '../apps/erp/server/features/reports/shared/report-accounting';
// Validate both the SELECT-only projection and the installed source table when
// present. Every query runs in one read-only snapshot; no schema/data is changed.
const preview=readFileSync('prisma/migrations/20261201120000_accountant_money_sources/preview.sql','utf8');
const pool=new Pool({connectionString:process.env.DATABASE_URL}),db=await pool.connect();
try{
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await db.query('SET LOCAL statement_timeout=30000');
  const {rows}=await db.query(preview,[null]);
  assert.ok(rows.filter(row=>row.status==='PUBLISHED'&&!row.deleted_at).every(row=>row.supported===true),'Published money journals must backfill losslessly');
  const projected={query:(sql:string,args?:any[])=>db.query(`WITH accountant_v2_money_sources AS (${preview}) ${sql}`,args)};
  const installed=Boolean((await db.query("SELECT to_regclass('accountant_v2_money_sources') AS name")).rows[0].name);
  if(installed){
    const fields=['id','company_id','document_number','transaction_date','direction','money_account_id','purpose_account_id',
      'amount','currency','exchange_rate','status','deleted_at','reversed_from_id'];
    const expected=rows.filter(row=>row.status==='PUBLISHED'&&!row.deleted_at)
      .map(row=>Object.fromEntries(fields.map(field=>[field,row[field]]))).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
    const actual=(await db.query(`SELECT ${fields.join(',')} FROM accountant_v2_money_sources WHERE status='PUBLISHED' AND deleted_at IS NULL`)).rows
      .sort((a,b)=>a.id.localeCompare(b.id));
    assert.deepEqual(actual,expected,'Installed documents must exactly match current journal projections');
    assert.equal((await db.query(`SELECT count(*)::int AS mismatches FROM accountant_v2_money_sources s
      JOIN accountant_v2_manual_journals j ON j.id=s.id AND j.company_id=s.company_id
      WHERE s.status='PUBLISHED' AND s.deleted_at IS NULL
        AND (s.reference_number IS DISTINCT FROM j.reference_number OR s.note IS DISTINCT FROM j.notes)`)).rows[0].mismatches,0);
  }
  const companies=new Set(rows.map(row=>row.company_id));
  for(const {id} of (await db.query("SELECT id FROM companies WHERE name ILIKE '%city%center%'")).rows)companies.add(id);
  for(const companyId of companies){
    for(const [from,to] of [
      ['1900-01-01T00:00:00Z','2100-01-01T00:00:00Z'],
      ['2026-11-01T00:00:00+05:30','2026-11-30T23:59:59.999+05:30'],
      ['1900-01-01T00:00:00Z','1900-01-02T00:00:00Z'],
    ]){
      const start=new Date(from),end=new Date(to);
      const expected=await accountingMoneyActivity(db,[companyId],start,end,'money');
      for(const sourceDb of installed?[projected,db]:[projected]){
        const actual=await dailyMoneyActivity(sourceDb,companyId,start,end,'money');
        assert.deepEqual(actual.transactions,expected.transactions,`${companyId}: totals ${from}`);
        assert.deepEqual(actual.transactionsDisplay,expected.transactionsDisplay,`${companyId}: account breakdown ${from}`);
      }
    }
  }
  console.log(`PASS read-only backfill verification: ${rows.length} current documents; ${installed?'installed table and projection':'projection'} match posted Receive/Pay totals/accounts across all-time, November and empty ranges for ${companies.size} companies; no database changes.`);
}finally{await db.query('ROLLBACK');db.release();await pool.end();}
