import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {Client} from 'pg';

// Exercise the migration's actual PL/pgSQL string transformations using an
// explicitly configured PostgreSQL test connection in a read-only transaction.
// Only anonymous blocks/string operations run: no tables, schemas, stored
// functions, migrations or source data are created or changed.
const connectionString=process.env.SOURCE_POSTING_TEST_DATABASE_URL;
test('source posting migration transforms preserve accounting contracts', {
 skip: connectionString ? false : 'Set SOURCE_POSTING_TEST_DATABASE_URL to run the read-only PostgreSQL check',
}, async()=>{
const migration=readFileSync('prisma/migrations/20261022180000_source_posting_edits/migration.sql','utf8');
const fixtures=[
 ['accountant_v2_sync_erp', 'prisma/migrations/20261001130000_ecommerce_accounting/migration.sql','prev.journal_id','erp-post'],
 ['accountant_v2_sync_distributor','prisma/migrations/20260927120000_distributor_accounting/migration.sql','prev.journal_id','posting'],
 ['accountant_v2_sync_user','prisma/migrations/20260930130000_user_accounting/migration.sql','prev.journal_id','user-post'],
 ['accountant_v2_post_ecommerce','prisma/migrations/20261001130000_ecommerce_accounting/migration.sql','prior.journal_id','ecommerce-post'],
 ['accountant_v2_sync_unassigned_purchase','tests/fixtures/unassigned-purchase-before-source-edits.sql',"prev->>'journalId'",'source-po-post'],
];
function extract(name,path){
 const sql=readFileSync(path,'utf8').replaceAll('\r\n','\n');
 const start=sql.search(new RegExp('CREATE (?:OR REPLACE )?FUNCTION '+name+'\\('));
 assert.ok(start>=0,name);
 const end=sql.indexOf('END $$;',start);assert.ok(end>start);
 return sql.slice(start,end+7);
}
const inputs=fixtures.map(([name,path,pointer,suffix])=>({name,previous_journal:pointer,posting_suffix:suffix,optional:false,definition:extract(name,path)}));
// Mimic installed account-selection/baseline patches: the migration must keep
// arbitrary surrounding financial logic, rather than loading stale functions.
for(const x of inputs)x.definition=x.definition.replace('BEGIN\n',"BEGIN\n PERFORM pg_advisory_xact_lock(hashtext('keep-native-account-mapping'));\n");
const output=[];
const db=new Client({connectionString,connectionTimeoutMillis:5000,query_timeout:30000});
let connected=false;
db.on('notice',notice=>output.push(notice.message));
const run=sql=>db.query(sql);
function instrument(rows){
 let sql=migration.replace(/FOR spec IN SELECT \* FROM \(VALUES[\s\S]+?AS functions\([^\n]+\)\n LOOP/,
  ()=>`FOR spec IN SELECT * FROM jsonb_to_recordset('${JSON.stringify(rows).replaceAll("'","''")}'::jsonb) AS functions(name text,previous_journal text,posting_suffix text,optional boolean,definition text)\n LOOP`);
 const start=sql.indexOf('  signature:=to_regprocedure(spec.name);');
 const end=sql.indexOf("  IF strpos(definition,'source-posting-edits-v1')",start);
 assert.ok(start>=0&&end>start);
 sql=sql.slice(0,start)+"  definition:=replace(spec.definition, E'\\r\\n', E'\\n');\n"+sql.slice(end);
 sql=sql.replace('  EXECUTE definition;',"  RAISE NOTICE '%',definition;");
 assert.ok(!sql.includes('EXECUTE definition'));assert.ok(!sql.includes('pg_get_functiondef('));
 return sql;
}
try{
 await db.connect();
 connected=true;
 await db.query('BEGIN READ ONLY');
 await run("DO $$ BEGIN RAISE NOTICE 'engine-ready'; END $$;");assert.equal(output.pop(),'engine-ready');
 const pattern="rid:='c'\\|\\|substr\\(md5\\([^;]+?;(.|\\n)*?(?=\\n[ ]*END IF;)";
 for(const x of inputs){const v=await db.query("SELECT count(*)::int AS n FROM regexp_matches($1,$2,'g')",[x.definition,pattern]);assert.equal(v.rows[0].n,1,x.name+' reversal match');}
 for(const input of inputs)await run(instrument([input]));assert.equal(output.length,5);
 for(let i=0;i<inputs.length;i++){
  const updated=output[i],input=inputs[i];
  assert.ok(updated.includes('source-posting-edits-v1'),input.name);
  assert.ok(updated.includes(`jid:=COALESCE(${input.previous_journal},`),input.name);
  assert.ok(updated.includes(`jid:=${input.previous_journal};`),input.name+' keeps withdrawn pointer');
  assert.ok(!/rid:='c'/.test(updated),input.name+' removes automatic reversal');
  assert.equal((updated.match(/ON CONFLICT\(id\) DO UPDATE SET/g)||[]).length,2);
  assert.equal((updated.match(/deleted_at=NULL/g)||[]).length,2);
  assert.ok(updated.includes('WHERE accountant_v2_manual_journals.company_id=EXCLUDED.company_id'));
  assert.ok(updated.includes('WHERE accountant_v2_manual_journal_lines.company_id=EXCLUDED.company_id'));
  assert.ok(!/entry_number=EXCLUDED|created_at=EXCLUDED|company_id=EXCLUDED.*SET/.test(updated));
  assert.ok(updated.includes('Missing or foreign current source journal'));
  assert.ok(updated.includes('accountant_v2_distributor_check_date(c,oldj.journal_date'));
  assert.ok(updated.includes("keep-native-account-mapping"));
  assert.ok(updated.includes((input.name.includes('post_ecommerce')?'prior':'prev')+(input.name.includes('unassigned')?"->'signature'=sig":".signature=sig")));
  // Compile the transformed PL/pgSQL as an anonymous, unreachable block. This
  // checks syntax without creating stored functions or resolving/executing any
  // financial SQL. Composite table types become RECORD for this syntax probe.
  const begin=updated.indexOf('\nBEGIN\n');
  const declarations=updated.slice(updated.indexOf('DECLARE')+7,begin)
   .replace(/\b(?:accountant_v2_[a-z_]+|purchase_orders|user_ledger_entries|salary_payments|money_transactions)\b/g,'record');
  const body=updated.slice(begin+7,updated.lastIndexOf('END $$;'))
   .replace(/RETURN [^;]+;/g,'RETURN;');
  const parameters=input.name.includes('post_ecommerce')
   ? 'c text;k text;d timestamp;rows jsonb;mappings jsonb;metadata jsonb;'
   : input.name.includes('unassigned') ? 'c text;pid text;'
   : input.name.includes('distributor') ? 'c text;supplier text;'
   : input.name.includes('sync_erp') ? 'c text;kind text;sid text;force_import boolean;'
   : 'c text;sid text;';
  await run(`DO $syntax$ DECLARE ${parameters}\n${declarations}\nBEGIN IF false THEN\n${body}\nEND IF;END $syntax$;`);
 }
 const first=output.splice(0);
 await run(instrument(inputs.map((x,i)=>({...x,definition:first[i]}))));assert.equal(output.length,0,'repeat upgrade is a no-op');
 // Observe the fail-closed branches without aborting the read-only transaction.
 for(const bad of [inputs[0].definition.replace("':erp-post'","':unknown-post'"),inputs[0].definition.replace('rid:=','unexpected:=')]){
  const probe=instrument([{...inputs[0],definition:bad}]).replace(/RAISE EXCEPTION ('Unknown [^;]+);/g,'RAISE NOTICE $1; RETURN;');
  await run(probe);assert.match(output.pop(),/^Unknown /);assert.equal(output.length,0);
 }
 // Older ERP definitions remain upgradeable when ecommerce is not installed.
 const older={...inputs[0],definition:extract('accountant_v2_sync_erp','prisma/migrations/20260927170000_erp_party_links/migration.sql')};
 await run(instrument([older]));assert.equal(output.length,1);
 assert.ok(output[0].includes("'sourceNote'"));
 output.length=0;
 await run(instrument([{...inputs[4],definition:extract('accountant_v2_sync_unassigned_purchase','scripts/production-accounting/lib/purchase-order-authority.sql')}]));
 assert.equal(output.length,0,'purchase authority reinstalls the new policy, not the old reversal behavior');
 console.log('Source posting edits: 5 posting families, older ERP, stable identity, withdrawal/restore pointers, tenant guards, retained locks/custom logic, idempotency and unknown-body rejection passed. No schema/data changes.');
}finally{
 try{if(connected)await db.query('ROLLBACK');}finally{await db.end();}
}
});

test('expense rebuilds retain the saved party and distributor dimension', {
 skip: connectionString ? false : 'Set SOURCE_POSTING_TEST_DATABASE_URL to run the read-only PostgreSQL check',
}, async () => {
 const migration=readFileSync('prisma/migrations/20261221130000_expense_posting_party/migration.sql','utf8');
 const probe=migration.slice(migration.indexOf('DO $expense_posting$'))
  .replace('EXECUTE definition;', "RAISE NOTICE '%',definition;");
 assert.ok(probe.startsWith('DO $expense_posting$') && !probe.includes('EXECUTE'));
 const literal=value=>"convert_from(decode('"+Buffer.from(value).toString('hex')+"','hex'),'UTF8')";
 const db=new Client({connectionString,connectionTimeoutMillis:5000,query_timeout:15000});
 const notices=[];
 db.on('notice',notice=>notices.push(notice.message));
 await db.connect();
 try {
  await db.query('BEGIN READ ONLY');
  await db.query(probe);
  const updated=notices.pop();
  // A previously installed patch is a no-op. Verify its stored text in that case.
  const definition=updated ?? (await db.query(
   "SELECT pg_get_functiondef('accountant_v2_sync_erp(text,text,text,boolean)'::regprocedure) AS definition"
  )).rows[0].definition;
  assert.match(definition,/source_parties,distributor_id,updated_at\)/);
  assert.match(definition,/parties,parties->'distributor'->>'id',now\(\)/);
  assert.match(definition,/distributor_id=EXCLUDED.distributor_id/);
  assert.match(definition,/expense-posting-party-v1/);
  assert.match(definition,/WHERE accountant_v2_manual_journal_lines.company_id=EXCLUDED.company_id/);

  const helper=migration.split('$parties$')[1].replace('RETURN result;', "RAISE NOTICE '%',result;");
  assert.ok(helper && !helper.includes('RETURN result;'));
  async function tags(company,kind,doc,previous={}) {
   const parameters=[
    `c text:=${literal(company)};`, `kind text:=${literal(kind)};`,
    `doc jsonb:=${literal(JSON.stringify(doc))}::jsonb;`,
    `previous jsonb:=${literal(JSON.stringify(previous))}::jsonb;`,
   ].join('\n');
   await db.query(`DO $fixture$ ${helper.replace('DECLARE', 'DECLARE\n'+parameters)} $fixture$;`);
   return JSON.parse(notices.pop());
  }
  // Supply labels as saved snapshots, then exercise a real company lookup when
  // that role exists in the database. The query returns IDs to the test only.
  const linked=await db.query(`
   (SELECT 'client' AS role,company_id,client_id AS id FROM company_clients LIMIT 1)
   UNION ALL (SELECT 'distributor',company_id,distributor_id FROM distributor_companies LIMIT 1)
   UNION ALL (SELECT 'user',company_id,user_id FROM company_users LIMIT 1)
  `);
  for(const [role,field] of [['client','client_id'],['distributor','distributor_id'],['user','from_id']]) {
   const existing=linked.rows.find(row=>row.role===role);
   const id=existing?.id ?? 'fixture-party';
   const company=existing?.company_id ?? 'fixture-company';
   const saved={[role]:{id,name:'Saved label'}};
   assert.deepEqual(await tags(company,'EXPENSE',{[field]:id},saved),saved);
   if(existing) {
    const resolved=await tags(company,'EXPENSE',{[field]:id});
    assert.equal(resolved[role].id,id);
    assert.deepEqual(Object.keys(resolved),[role]);
   }
   assert.deepEqual(await tags(company,'EXPENSE',{},saved),{});
  }
  const client={client:{id:'client',name:'Customer'}};
  assert.deepEqual(await tags('fixture-company','BILL',{client_id:'client',distributor_id:'ignore'},client),client);
 } finally {
  await db.query('ROLLBACK');
  await db.end();
 }
});

test('Receive / Pay projects the investor from the cash or bank journal line', {
 skip: connectionString ? false : 'Set SOURCE_POSTING_TEST_DATABASE_URL to run the read-only PostgreSQL check',
}, async () => {
 const base=readFileSync('prisma/migrations/20261201120000_accountant_money_sources/migration.sql','utf8').replaceAll('\r\n','\n');
 const start=base.indexOf('CREATE FUNCTION accountant_v2_sync_money_source(');
 const end=base.indexOf('END;\n$$;',start);
 assert.ok(start>=0&&end>start);
 const migration=readFileSync('prisma/migrations/20261221140000_money_source_investor_party/migration.sql','utf8');
 const literal=value=>"convert_from(decode('"+Buffer.from(value).toString('hex')+"','hex'),'UTF8')";
 const probe=migration.replace(/^  definition text := .*;$/m,`  definition text := ${literal(base.slice(start,end+8))};`)
   .replace('EXECUTE definition;', "RAISE NOTICE '%',definition;");
 assert.ok(!probe.includes('EXECUTE') && !probe.includes('pg_get_functiondef'));
 const db=new Client({connectionString,connectionTimeoutMillis:5000,query_timeout:15000});
 const notices=[];
 db.on('notice',notice=>notices.push(notice.message));
 await db.connect();
 try {
  await db.query('BEGIN READ ONLY');
  await db.query(probe);
  const projected=notices.pop();
  assert.match(projected,/money-source-investor-party-v1/);
  assert.match(projected,/party_kind=EXCLUDED.party_kind/);
  assert.match(projected,/party_id=EXCLUDED.party_id/);
  const partyStart=projected.indexOf('  IF m.distributor_id IS NOT NULL THEN');
  const partyEnd=projected.indexOf('  INSERT INTO accountant_v2_money_sources',partyStart);
  assert.ok(partyStart>=0&&partyEnd>partyStart);
  const cases=[
   [{investor:{id:'i',name:'Investor'}},['investor','i','Investor']],
   [{investor:{id:'i',name:'Investor'},user:{id:'u',name:'User'}},['user','u','User']],
   [{client:{id:'c',name:'Client'}},['client','c','Client']],
   [{investor:{name:'Incomplete'}},[null,null,null]],
  ];
  for(const [tags,expected] of cases) {
   await db.query(`DO $fixture$ DECLARE m record; j record; v_kind text; v_person_id text; v_name text;
    BEGIN
      SELECT NULL::text AS distributor_id,NULL::text AS party_id,${literal(JSON.stringify(tags))}::jsonb AS source_parties INTO m;
      ${projected.slice(partyStart,partyEnd)}
      RAISE NOTICE '%',jsonb_build_array(v_kind,v_person_id,v_name);
    END $fixture$;`);
   assert.deepEqual(JSON.parse(notices.pop()),expected);
  }
 } finally {
  await db.query('ROLLBACK');
  await db.end();
 }
});
