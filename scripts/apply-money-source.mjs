// Default is READ ONLY. --apply is reserved for separately authorized installation.
import 'dotenv/config';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {Pool} from 'pg';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(arg=>arg!=='--apply'))throw Error('Usage: node scripts/apply-money-source.mjs [--apply]');
const name='20261201120000_accountant_money_sources';
const directory=new URL(`../prisma/migrations/${name}/`,import.meta.url);
const sql=await readFile(new URL('migration.sql',directory),'utf8');
const preview=await readFile(new URL('preview.sql',directory),'utf8');
const checksum=createHash('sha256').update(sql).digest('hex');
const schema=new URL(process.env.DATABASE_URL).searchParams.get('schema')||'public';
assert.match(schema,/^[A-Za-z_][A-Za-z0-9_]*$/);
const pool=new Pool({connectionString:process.env.DATABASE_URL}),db=await pool.connect();
try{
  await db.query(apply?'BEGIN':'BEGIN READ ONLY');
  await db.query(`SET LOCAL search_path TO "${schema}"`);
  await db.query('SET LOCAL lock_timeout=15000');await db.query('SET LOCAL statement_timeout=60000');
  if(apply){
    await db.query("SELECT pg_advisory_xact_lock(hashtext('accountant-v2-migration'))");
    // Match request/import locking before taking the schema-input locks. Key-share
    // company locks are compatible with posting FKs and exclude company deletion.
    const companies=(await db.query('SELECT id FROM companies ORDER BY id FOR KEY SHARE')).rows;
    for(const company of companies)await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`accountant-v2:${company.id}`]);
    // Freeze the financial inputs before backup and schema installation. These
    // locks are taken only in the explicit apply branch, never during preview.
    await db.query('LOCK TABLE accountant_v2_manual_journals,accountant_v2_manual_journal_lines,accountant_v2_accountant_audit IN SHARE ROW EXCLUSIVE MODE');
  }
  const tracking=(await db.query("SELECT to_regclass('_prisma_migrations') AS name")).rows[0].name;
  const existing=tracking?(await db.query('SELECT checksum FROM _prisma_migrations WHERE migration_name=$1 AND finished_at IS NOT NULL AND rolled_back_at IS NULL',[name])).rows:[];
  const installed=(await db.query("SELECT to_regclass('accountant_v2_money_sources') AS name")).rows[0].name;
  if(existing.length){assert.equal(existing[0].checksum,checksum);assert.ok(installed);console.log('Money source migration already applied with matching checksum.');}
  else{
    assert.ok(!installed,'Untracked money source table exists; inspect before applying');
    const rows=(await db.query(preview,[null])).rows;
    const active=rows.filter(row=>row.status==='PUBLISHED'&&!row.deleted_at);
    assert.ok(active.every(row=>row.supported),'Unsupported Receive/Pay journal shape; review before applying');
    console.log(JSON.stringify({mode:apply?'apply':'read-only preview',migration:name,currentDocuments:rows.length,postedSources:active.length,companies:new Set(rows.map(row=>row.company_id)).size}));
    if(apply){
      assert.ok(tracking,'Accountant migration tracking must exist before installation');
      const ids=rows.map(row=>row.id);
      const financialSnapshot=async()=>({journals:(await db.query('SELECT * FROM accountant_v2_manual_journals WHERE id=ANY($1::text[]) ORDER BY id',[ids])).rows,
        lines:(await db.query('SELECT * FROM accountant_v2_manual_journal_lines WHERE journal_id=ANY($1::text[]) ORDER BY id',[ids])).rows});
      const before=await financialSnapshot();
      const backup={migration:name,checksum,createdAt:new Date().toISOString(),...before,
        audit:(await db.query(`SELECT * FROM accountant_v2_accountant_audit WHERE resource='transaction-history-import' AND action='imported'
          AND "after"->>'journalId'=ANY($1::text[]) ORDER BY id`,[ids])).rows};
      const backupDir=new URL('../.data/money-source/backups/',import.meta.url);await mkdir(backupDir,{recursive:true});
      const backupPath=new URL(`${Date.now()}-${randomUUID()}.json`,backupDir),serialized=JSON.stringify(backup,null,2);
      await writeFile(backupPath,serialized,{flag:'wx'});assert.equal(await readFile(backupPath,'utf8'),serialized);
      await db.query(sql);
      const sources=(await db.query('SELECT id,company_id,money_account_id,purpose_account_id,amount::text,currency,exchange_rate::text,transaction_date,direction FROM accountant_v2_money_sources ORDER BY id')).rows;
      assert.equal(sources.length,active.length);
      for(const source of sources){const expected=active.find(row=>row.id===source.id);assert.ok(expected);
        for(const field of ['company_id','money_account_id','purpose_account_id','currency','direction'])assert.equal(source[field],expected[field]);
        assert.equal(Number(source.amount),Number(expected.amount));assert.equal(Number(source.exchange_rate),Number(expected.exchange_rate));
        assert.equal(source.transaction_date.getTime(),expected.transaction_date.getTime());}
      assert.deepEqual(await financialSnapshot(),before,'Migration must not modify existing journals or lines');
      await db.query('INSERT INTO _prisma_migrations(id,checksum,migration_name,finished_at,applied_steps_count) VALUES($1,$2,$3,now(),1)',[randomUUID(),checksum,name]);
      console.log(`Verified ${sources.length} source documents; existing financial records unchanged. Backup: ${backupPath.pathname}`);
    }
  }
  await db.query(apply?'COMMIT':'ROLLBACK');
}catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();await pool.end();}
