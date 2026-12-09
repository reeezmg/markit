import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {runAccountant} from '../apps/finance/server/features/accountant/shared/context';
import {prisma} from '../server/prisma';
import {moneyRouter} from '../apps/finance/server/features/accountant/shared/money';
const accounts:any[]=[{id:'cash',companyId:'a',accountType:'CASH',isActive:true,deletedAt:null},{id:'bank',companyId:'a',accountType:'BANK',isActive:true,deletedAt:null},{id:'foreign',companyId:'b',accountType:'CASH',isActive:true,deletedAt:null}];
const journals:any[]=[],audits:any[]=[];
const sourceRows=new Map<string,any>();let syncFailure=false;let locked=false;
const people=['client','user','distributor','contact'].map(kind=>({kind,id:`${kind}-1`,name:`${kind} name`}));
const matches=(row:any,where:any):boolean=>Object.entries(where).every(([key,value]:any)=>key==='OR'?value.some((v:any)=>matches(row,v)):key==='AND'?value.every((v:any)=>matches(row,v)):value?.path?value.path.reduce((part:any,name:string)=>part?.[name],row[key])===value.equals:value?.in?value.in.includes(row[key]):row[key]===value);
let creations=0;
const db:any={
  accountantAccountingAccount:{
    findMany:async({where}:any)=>accounts.filter(a=>matches(a,where)),
    findFirst:async({where}:any)=>accounts.find(a=>matches(a,where)),
    count:async({where}:any)=>accounts.filter(a=>matches(a,where)).length,
    create:async({data}:any)=>{creations++;const row={id:'clearing',isActive:true,deletedAt:null,...data};accounts.push(row);return row;},
  },
  accountantAudit:{findMany:async({where}:any)=>audits.filter(a=>matches(a,where)),findFirst:async({where}:any)=>audits.find(a=>matches(a,where)),create:async({data}:any)=>{const row={deletedAt:null,...data};audits.push(row);return row;}},
  accountantTransactionLock:{findFirst:async()=>locked?{lockDate:new Date('2099-01-01'),reason:'Closed'}:null},
  accountantContact:{count:async({where}:any)=>[{id:'contact-1',companyId:'a',deletedAt:null}].filter(p=>matches(p,where)).length},
  accountantPreference:{findUnique:async()=>null},company:{findUnique:async()=>({currency:'INR'})},
  accountantManualJournal:{
    count:async()=>journals.length,
    findFirst:async({where}:any)=>journals.find(j=>matches(j,where)),
    create:async({data}:any)=>{const row={id:`j${journals.length}`,deletedAt:null,reversals:[],...data,lines:data.lines.create.map((line:any)=>({...line,account:accounts.find(a=>a.id===line.accountId)}))};journals.push(row);if(row.reversedFromId)journals.find(j=>j.id===row.reversedFromId).reversals.push({id:row.id,entryNumber:row.entryNumber});return row;},
    update:async({where,data}:any)=>{const row=journals.find(j=>matches(j,where));Object.assign(row,{...data,...(data.lines?{lines:data.lines.create.map((line:any)=>({...line,account:accounts.find(a=>a.id===line.accountId)}))}:{})});return row;},
  },
  accountantManualJournalLine:{deleteMany:async({where}:any)=>{const row=journals.find(j=>j.id===where.journalId&&j.companyId===where.companyId);if(row)row.lines=[];return {count:2};}},
  $executeRawUnsafe:async()=>0,$executeRaw:async()=>0,
  $queryRawUnsafe:async(sql:string,company:string,journalId?:string)=>{
    if(sql.includes('accountant_v2_sync_money_source')){
      if(syncFailure)throw Error('Source synchronization failed');
      const j=journals.find(row=>row.id===journalId&&row.companyId===company);
      const money=j.lines.find((line:any)=>['CASH','BANK'].includes(line.account.accountType));
      sourceRows.set(j.id,{id:j.id,companyId:company,amount:Number(money.amount),direction:money.side==='DEBIT'?'RECEIVE':'PAY',deletedAt:j.deletedAt,moneyAccountId:money.accountId});return [];
    }
    assert.ok(sql.includes('company_users'));return company==='a'?people:[];
  },
};
// Exercise the production transaction wrapper with an in-memory adapter. Never
// connect to a database or create schemas; failure restores every written record.
const originalTransaction=prisma.$transaction;
(prisma as any).$transaction=async(fn:any)=>{const snapshot=structuredClone({accounts,journals,audits,sources:[...sourceRows]});try{return await fn(db);}catch(error){accounts.splice(0,accounts.length,...snapshot.accounts);journals.splice(0,journals.length,...snapshot.journals);audits.splice(0,audits.length,...snapshot.audits);sourceRows.clear();for(const [id,row] of snapshot.sources)sourceRows.set(id,row);throw error;}};
async function call(method:string,path:string,body:any){let result:any;const res:any={json:(r:any)=>{result=r;return res;},status:()=>res};await runAccountant({companyId:'a',userId:'tester',role:'manager'},()=>moneyRouter.dispatch(method,path,{user:{companyId:'a',userId:'tester',role:'manager'},body,query:{},params:{}},res));return result;}
const input=(kind='user',direction='RECEIVE')=>({requestId:randomUUID(),direction,date:'2026-10-06',moneyAccountId:'cash',amount:100,reference:'Reference only',note:'',party:{kind,id:`${kind}-1`}});
await assert.rejects(call('POST','/',{...input(),party:null}));
await assert.rejects(call('POST','/',{...input(),party:{kind:'user',id:'foreign-person'}}));
await assert.rejects(call('POST','/',{...input(),moneyAccountId:'foreign'}));
assert.equal(creations,0,'Invalid links and foreign accounts must not create clearing records');
for(const kind of ['client','user','distributor','contact'])for(const direction of ['RECEIVE','PAY']){
  const payload=input(kind,direction),row=await call('POST','/',payload);
  assert.equal(row.lines.length,2);assert.equal(row.lines[0].accountId,'cash');assert.equal(row.lines[1].accountId,'clearing');
  assert.equal(row.lines[0].side,direction==='RECEIVE'?'DEBIT':'CREDIT');assert.notEqual(row.lines[0].side,row.lines[1].side);
  assert.equal(row.referenceNumber,'Reference only');
  assert.equal(sourceRows.get(row.id).amount,100);assert.equal(sourceRows.get(row.id).direction,direction);
  for(const line of row.lines){assert.equal(line.amount,100);assert.equal(line.companyId,'a');if(kind==='distributor')assert.equal(line.distributorId,'distributor-1');else if(kind==='contact')assert.equal(line.partyId,'contact-1');else assert.deepEqual(line.sourceParties,{[kind]:{id:`${kind}-1`,name:`${kind} name`}});}
  assert.equal((await call('POST','/',payload)).id,row.id,'Identical retry must reuse journal');
  await assert.rejects(call('POST','/',{...payload,reference:'Changed reference'}),/already used/);
}
assert.equal(creations,1,'A single company clearing account is shared');
assert.equal(accounts.find(a=>a.id==='clearing').name,'Receive / Pay clearing');
assert.equal(journals.length,8,'Retries must not post extra rows');
const original=journals[0],reversal=await call('POST',`/${original.id}/reverse`,{date:'2026-10-06'});
for(let i=0;i<2;i++){assert.equal(reversal.lines[i].accountId,original.lines[i].accountId);assert.notEqual(reversal.lines[i].side,original.lines[i].side);assert.deepEqual(reversal.lines[i].sourceParties,original.lines[i].sourceParties);}
assert.equal(sourceRows.get(reversal.id).direction,'PAY');
assert.equal((await call('POST',`/${original.id}/reverse`,{date:'2026-10-06'})).id,reversal.id,'Reversal retries keep one opposite document');
await assert.rejects(call('PATCH',`/${original.id}`,input()),/Reversed/);
const toEdit=journals[2],edited=await call('PATCH',`/${toEdit.id}`,{...input(),direction:'PAY',amount:125,moneyAccountId:'bank'});
assert.equal(edited.id,toEdit.id);assert.equal(sourceRows.get(edited.id).amount,125);assert.equal(sourceRows.get(edited.id).direction,'PAY');assert.equal(sourceRows.get(edited.id).moneyAccountId,'bank');
assert.equal(edited.reversals.length,0,'An edit keeps one current posting without a reversal');
const beforeFailure=structuredClone({journals,audits,sources:[...sourceRows]});syncFailure=true;
await assert.rejects(call('PATCH',`/${edited.id}`,{...input(),amount:300}),/synchronization failed/);
assert.deepEqual({journals,audits,sources:[...sourceRows]},beforeFailure,'Failed source updates roll back journal/line changes');
await assert.rejects(call('POST','/',input()),/synchronization failed/);
assert.deepEqual({journals,audits,sources:[...sourceRows]},beforeFailure,'Failed source creation rolls back journal and audit inserts');
syncFailure=false;locked=true;
await assert.rejects(call('DELETE',`/${edited.id}`,{}),/locked/);locked=false;
syncFailure=true;await assert.rejects(call('DELETE',`/${edited.id}`,{}),/synchronization failed/);
assert.equal(journals.find(j=>j.id===edited.id).deletedAt,null);syncFailure=false;
await call('DELETE',`/${edited.id}`,{});assert.ok(journals.find(j=>j.id===edited.id).deletedAt);assert.ok(sourceRows.get(edited.id).deletedAt);
await assert.rejects(call('PATCH',`/${edited.id}`,input()),/not found/);
await assert.rejects(call('DELETE','/foreign-id',{}),/not found/);
const reverseTarget=journals[4],beforeReverse=structuredClone({journals,audits,sources:[...sourceRows]});syncFailure=true;
await assert.rejects(call('POST',`/${reverseTarget.id}/reverse`,{date:'2026-10-06'}),/synchronization failed/);
assert.deepEqual({journals,audits,sources:[...sourceRows]},beforeReverse,'Failed reversal synchronization rolls back both documents and audit');syncFailure=false;
const imported=journals[6];audits.push({companyId:'a',deletedAt:null,resource:'transaction-history-import',action:'imported',after:{journalId:imported.id}});
await assert.rejects(call('PATCH',`/${imported.id}`,input()),/Imported/);
await assert.rejects(call('DELETE',`/${imported.id}`,{}),/Imported/);
await assert.rejects(call('POST','/',{...input(),amount:1.001}),/decimal places/);
accounts.find(a=>a.id==='clearing').isActive=false;
await assert.rejects(call('POST','/',input()),/clearing account must be active/);
console.log('Linked-person money entries passed: balanced Receive/Pay, all person types, references, shared clearing, tenant checks, retries and reversal attribution.');
(prisma as any).$transaction=originalTransaction;
