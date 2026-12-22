import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {test} from 'node:test';
import ts from 'typescript';
import {parse} from '@vue/compiler-sfc';
import {ref} from 'vue';
const file=(path:string)=>process.env.READ_SETTINGS_SOURCE_DIR?resolve(process.env.READ_SETTINGS_SOURCE_DIR,path):path;
function evaluate(source:string,bindings:Record<string,any>){
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace(/export (async )?function /g,'$1function ');
  return new Function(...Object.keys(bindings),js)(...Object.values(bindings));
}
function route(path:string,router:string,url:string,bindings:Record<string,any>){
  const source=readFileSync(file(path),'utf8'),ast=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true);
  for(const node of ast.statements)if(ts.isExpressionStatement(node)&&ts.isCallExpression(node.expression)){
    const call=node.expression;if(call.expression.getText(ast)!==router+'.get'||(call.arguments[0] as any).text!==url)continue;
    return evaluate(`return (${call.arguments[1].getText(ast)});`,{asyncHandler:(fn:any)=>fn,...bindings});
  }
  throw Error('GET route not found: '+url);
}
for(const existing of [false,true])test(`accounting preference GET uses reads only (${existing?'saved':'default'} settings)`,async()=>{
  const saved={id:'fixture-preference',companyId:'branch',fyStartMonth:10,allowSelfApproval:true};let output:any;
  const handler=route('apps/finance/server/features/accountant/shared/management.ts','accountantManagementRouter','/preferences',{
    prisma:{accountantPreference:{findUnique:async({where}:any)=>{assert.equal(where.companyId,'branch');return existing?saved:null;},
      upsert:async()=>{throw Error('GET attempted a preference upsert');}}},
  });
  await handler({user:{companyId:'branch'}},{json:(value:any)=>{output=value;}});
  if(existing)assert.deepEqual(output,saved);
  else{assert.deepEqual(output,{companyId:'branch',fyStartMonth:4,recurringChildStatus:'DRAFT',allowThirteenthMonth:false,
    journalApprovalType:'NONE',allowSelfApproval:false,unrealizedGainAccountId:null,unrealizedLossAccountId:null,journalCustomFields:[]});assert.equal(output.id,undefined);}
});
for(const existing of [false,true])test(`investment settings GET never provisions an account (${existing?'configured':'unconfigured'})`,async()=>{
  const source=readFileSync(file('apps/finance/server/features/accountant/shared/investor-profits.ts'),'utf8'),ast=ts.createSourceFile('profit.ts',source,ts.ScriptTarget.Latest,true);
  const functions=ast.statements.filter(node=>ts.isFunctionDeclaration(node)&&['investmentSettings','readInvestmentSettings'].includes(node.name?.text||'')).map(node=>node.getText(ast)).join('\n');
  const account={id:'distribution',category:'EQUITY'};let excluded:any,output:any;
  const db={auditLog:{findFirst:async()=>existing?{after:{accountId:account.id}}:null},company:{findUnique:async()=>({currency:'INR'})},
    accountingAccount:{findFirst:async()=>null,create:async()=>{throw Error('GET attempted to provision an investment account');},
      findMany:async({where}:any)=>{excluded=where.id.notIn;return [account];}}};
  const helpers=evaluate(functions+`;return {investmentSettings,readInvestmentSettings:typeof readInvestmentSettings==='function'?readInvestmentSettings:undefined};`,{db,fundingAccount:async(id:string)=>{assert.equal(id,account.id);return account;}});
  const handler=route('apps/finance/server/features/accountant/shared/investor-profits.ts','investorProfitRouter','/settings',{
    ...helpers,db,query:async()=>[{accounts:null},{accounts:{capital:'individual-capital',profit:null}}],
  });
  await handler({}, {json:(value:any)=>{output=value;}});
  assert.deepEqual(output,{accountId:existing?account.id:null,accounts:[account]});assert.deepEqual(excluded,['individual-capital']);
});

function setupStatements(path: string) {
  const source = parse(readFileSync(file(path), 'utf8')).descriptor.scriptSetup!.content;
  const ast = ts.createSourceFile(path + '.ts', source, ts.ScriptTarget.Latest, true);
  return ast.statements.map(node => node.getText(ast));
}

test('A Finance settings viewer can load defaults without access to unrelated integrations', async () => {
  const statements = setupStatements('apps/finance/features/accountant/settings/components/FinanceAccountSettings.vue');
  const loadSource = statements.find(statement => statement.startsWith('async function load()'))!;
  const view = {
    api: { companyId: ref('branch') }, loading: ref(false), error: ref(''), supplier: ref(''),
    selectedInvestor: ref(''), editInvestor: ref(false), investors: ref([]),
    erp: ref(null), staff: ref(null), ecommerce: ref(null), data: ref<any>(null), profitSettings: ref(null),
  };
  const calls: string[] = [];
  const run = evaluate('let generation = 0;\n' + loadSource + '\nreturn load();', {
    ...view,
    accountDefaultGroups: { receive: {}, pay: {} },
    canFinance: (action: string) => action === 'finance.settings.view',
    selectedAccounts: { get: async () => ({ defaults: { receive: { moneyAccountId: 'saved-cash' } } }) },
    request: async (method: string, path: string, body: unknown, company: string) => {
      assert.equal(method, 'GET');
      assert.equal(company, 'branch');
      assert.equal(body, undefined);
      calls.push(path);
      assert.equal(path, '/account-settings', 'Unauthorized setup panels must not fetch their data');
      return { defaults: {}, accounts: [] };
    },
  });
  await run;
  assert.deepEqual(calls, ['/account-settings']);
  assert.equal(view.data.value.defaults.receive.moneyAccountId, 'saved-cash');
  assert.equal(view.error.value, '');
  assert.equal(view.loading.value, false);
});

for (const canConfigure of [false, true]) {
  test('Loan forms ' + (canConfigure ? 'can initialize defaults with setup access' : 'use saved defaults with transaction access only'), async () => {
    const statements = setupStatements('apps/finance/features/loans/shared/components/InvestmentsLoanForm.vue');
    const mounted = statements.find(statement => statement.startsWith('onMounted('))!;
    const calls: string[] = [];
    const form = { accounts: {} };
    const loading = ref(true), error = ref(''), options = ref<any>(null);
    const defaults = { bank: 'saved-bank' };
    let loaded: Promise<void> | undefined;
    evaluate(mounted, {
      form, loading, error, options, props: {}, onMounted: (load: () => Promise<void>) => { loaded = load(); },
      canManageDefaults: (action: string) => action === 'finance.loans.settings' && canConfigure,
      api: {
        get: async (path: string) => {
          calls.push('GET ' + path);
          return path === '/account-settings/defaults' ? { defaults: { loans: defaults } } : { accounts: [] };
        },
        post: async (path: string) => {
          calls.push('POST ' + path);
          assert.ok(canConfigure, 'Opening a form cannot initialize account defaults without setup access');
          return { defaults: { loans: defaults } };
        },
      },
    });
    await loaded;
    assert.deepEqual(calls, [
      canConfigure ? 'POST /account-settings/investment-defaults' : 'GET /account-settings/defaults',
      'GET /loans/options',
    ]);
    assert.deepEqual(form.accounts, defaults);
    assert.equal(loading.value, false);
    assert.equal(error.value, '');
  });
}
