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
  const requests:any[]=[];let fail=false;
  const row={id:'source-1',entryNumber:'RCV-000001',transactionDate:'2026-11-01T00:00:00Z',direction:'PAY',moneyAccountId:'bank',purposeAccountId:'purpose',moneyAccountName:'Bank',amount:100,currency:'INR',partyKind:'user',partyId:'staff',partyName:'Staff',referenceNumber:'ref',note:'note',status:'PUBLISHED',imported:false,reversals:[]};
  const api={companyId:Vue.ref('company'),get:async(path:string)=>path==='/money/options'?{accounts:[{id:'cash',accountType:'CASH',name:'Cash'},{id:'bank',accountType:'BANK',name:'Bank'}],people:[{id:'staff',kind:'user',name:'Staff'}],currency:'INR'}:{data:[row],total:1},
    post:async(path:string,data:any)=>{requests.push({method:'POST',path,data});return row;},
    patch:async(path:string,data:any)=>{requests.push({method:'PATCH',path,data});if(fail)throw Error('No write');return row;},
    delete:async(path:string)=>{requests.push({method:'DELETE',path});return {ok:true};}};
  const bindings={...Vue,useAccountantApi:()=>api,useSelectedAccounts:()=>({get:async()=>({defaults:{}})}),useToast:()=>({add(){}})};
  const js=ts.transpileModule(compiled.content,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const require=createRequire(import.meta.url),module={exports:{} as any};
  new Function('require','exports','module',...Object.keys(bindings),js)((name:string)=>name==='vue'?Vue:require(name),module.exports,module,...Object.values(bindings));
  let state:any;const component=module.exports.default;
  component.render=function(this:any){state=this.$.setupState;return Vue.h('div');};
  await renderToString(Vue.createSSRApp(component));await state.load();
  state.edit(row);await Vue.nextTick();
  assert.equal(state.form.moneyAccountId,'bank','Editing preserves the stored account rather than applying new-entry defaults');
  assert.equal(state.form.person,'user:staff');state.form.amount='125';fail=true;await state.save();
  assert.equal(state.form.amount,'125');assert.equal(state.editing.id,row.id);
  fail=false;await state.save();assert.equal(requests.at(-1).method,'PATCH');assert.equal(requests.at(-1).path,'/money/source-1');
  assert.equal(requests.at(-1).data.amount,125);assert.equal(requests.at(-1).data.purposeAccountId,'purpose');assert.equal(state.editing,null);
  state.edit({...row,imported:true});assert.equal(state.editing,null,'Imported history cannot enter edit mode');
  state.edit(row);state.deleting=row;await state.remove();assert.deepEqual(requests.at(-1),{method:'DELETE',path:'/money/source-1'});
  assert.equal(state.editing,null);assert.equal(state.deleting,null);
});
