import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import ts from 'typescript';
import {parse,compileScript,compileTemplate} from '@vue/compiler-sfc';
import * as Vue from 'vue';
import {renderToString} from '@vue/server-renderer';

test('Receive/Pay page edits/deletes source records and retains input on failure',async()=>{
  const descriptor=parse(readFileSync('apps/finance/features/accountant/[view]/components/AccountantMoneyPage.vue','utf8')).descriptor;
  const compiled=compileScript(descriptor,{id:'money-source'});
  assert.deepEqual(compileTemplate({source:descriptor.template!.content,filename:'MoneyPage.vue',id:'money-source',compilerOptions:{bindingMetadata:compiled.bindings}}).errors,[]);
  const requests:any[]=[], mounted: (()=>void)[]=[];
  let fail=false;
  const row={id:'source-1',entryNumber:'RCV-000001',transactionDate:'2026-11-01T00:00:00Z',direction:'PAY',moneyAccountId:'bank',purposeAccountId:'purpose',moneyAccountName:'Bank',amount:100,currency:'INR',partyKind:'user',partyId:'staff',partyName:'Staff',referenceNumber:'ref',note:'note',status:'PUBLISHED',imported:false,reversals:[]};
  const api={companyId:Vue.ref('company'),get:async(path:string,options?:any)=>{
    if(path==='/money/options'){
      assert.equal(options.query.includePeople,'false');
      return {accounts:[{id:'cash',accountType:'CASH',name:'Cash'},{id:'bank',accountType:'BANK',name:'Bank'}],currency:'INR'};
    }
    if(path==='/money/people'){
      requests.push({method:'GET',path,query:options.query});
      const investor={id:'investor-1',name:'Investor One',detail:'investor@example.test'};
      return {data:options.query.kind==='investor' && options.query.search!== 'no match' ? [investor] : [],more:false};
    }
    return {data:[row],total:1};
  },
    post:async(path:string,data:any)=>{requests.push({method:'POST',path,data});return row;},
    patch:async(path:string,data:any)=>{requests.push({method:'PATCH',path,data});if(fail)throw Error('No write');return row;},
    delete:async(path:string)=>{requests.push({method:'DELETE',path});return {ok:true};}};
  const bindings={...Vue,onMounted:(fn:()=>void)=>mounted.push(fn),useAccountantApi:()=>api,useSelectedAccounts:()=>({get:async()=>({defaults:{}})}),useToast:()=>({add(){}})};
  const js=ts.transpileModule(compiled.content,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const require=createRequire(import.meta.url),module={exports:{} as any};
  new Function('require','exports','module',...Object.keys(bindings),js)((name:string)=>name==='vue'?Vue:require(name),module.exports,module,...Object.values(bindings));
  let state:any;const component=module.exports.default;
  component.render=function(this:any){state=this.$.setupState;return Vue.h('div');};
  await renderToString(Vue.createSSRApp(component));await state.load();
  state.edit(row);await Vue.nextTick();
  assert.equal(state.form.moneyAccountId,'bank','Editing preserves the stored account rather than applying new-entry defaults');
  assert.equal(state.partyKind,'user');assert.equal(state.partyId,'staff');
  assert.deepEqual(state.partyOptions,[{value:'staff',label:'Staff'}]);
  state.form.amount='125';fail=true;await state.save();
  assert.equal(state.form.amount,'125');assert.equal(state.editing.id,row.id);
  fail=false;await state.save();assert.equal(requests.at(-1).method,'PATCH');assert.equal(requests.at(-1).path,'/money/source-1');
  assert.equal(requests.at(-1).data.amount,125);assert.equal(requests.at(-1).data.purposeAccountId,'purpose');assert.equal(state.editing,null);
  state.edit({...row,imported:true});assert.equal(state.editing,null,'Imported history cannot enter edit mode');
  state.edit(row);state.deleting=row;await state.remove();assert.deepEqual(requests.at(-1),{method:'POST',path:'/money/source-1/withdraw',data:{}});
  assert.equal(state.editing,null);assert.equal(state.deleting,null);

  const scope=Vue.effectScope();
  scope.run(mounted[0]);
  try {
    const loaded=async()=>{
      await Vue.nextTick();
      for(let attempt=0;state.partyLoading && attempt<100;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
      assert.equal(state.partyLoading,false,'Party search completes');
    };
    state.changePartyKind('investor');
    await loaded();
    assert.equal(state.partyOptions[0].label,'Investor One (investor@example.test)');
    state.partyId='investor-1';
    state.partySearch='no match';
    await loaded();
    assert.deepEqual(requests.at(-1).query,{kind:'investor',search:'no match'});
    assert.equal(state.partyOptions[0].value,'investor-1','Search keeps the selected investor available');
    state.form.amount='100';
    await state.save();
    assert.deepEqual(requests.at(-1).data.party,{kind:'investor',id:'investor-1'});
    state.edit({...row,partyKind:'investor',partyId:'investor-1',partyName:'Investor One'});
    assert.equal(state.partyId,'investor-1');
    state.changePartyKind('distributor');
    assert.equal(state.partyId,'','Changing type clears the previous selection');
  } finally {
    scope.stop();
  }
});
