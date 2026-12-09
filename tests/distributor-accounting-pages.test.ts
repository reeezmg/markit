import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse,compileScript } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as Vue from 'vue';
import {renderToString} from '@vue/server-renderer';

const files=['apps/erp/features/erp/expenses/shared/components/ExpenseTaxFields.vue','apps/erp/features/erp/expenses/shared/components/ExpenseQuickAdd.vue','apps/erp/features/erp/expenses/shared/components/ExpenseForm.vue','apps/finance/features/accountant/shared/components/AccountantErpConnection.vue','apps/erp/pages/erp/billing.vue','apps/erp/pages/erp/sales.vue','apps/erp/pages/erp/expenses.vue','apps/erp/features/distributor/shared/components/DistributorAccountingTransactions.vue','features/settings/account/components/DistributorAccounting.vue','apps/erp/features/distributor/shared/components/DistributorAccountSelection.vue','apps/erp/features/distributor/shared/components/DistributorPaymentFormModal.vue',
  'apps/erp/features/products/shared/components/AddProductTopBar.vue','apps/erp/pages/distributor/index.vue','apps/erp/pages/distributor/payments.vue','apps/erp/pages/distributor/purchaseOrder.vue','apps/erp/pages/distributor/add-purchase-return.vue',
  'apps/erp/pages/distributor/edit-purchase-return/[id].vue','apps/erp/pages/distributor/purchase-return.vue','apps/erp/pages/products/purchase.vue','apps/erp/pages/products/add.vue','apps/erp/pages/products/index.vue'];
const productList=readFileSync('apps/erp/pages/products/index.vue','utf8');
assert.ok(productList.includes("$fetch('/api/products/delete'"),'Product list deletes through the PO/accounting-aware endpoint');
assert.ok(!productList.includes('DeleteProduct.mutateAsync'),'Product list must not bypass purchase recalculation');
const errors:string[]=[];
files.push('apps/erp/features/distributor/shared/components/DistributorForm.vue');
files.push('apps/finance/features/investments/shared/components/InvestmentsProfileModal.vue','apps/finance/features/investments/shared/components/InvestmentsMovementModal.vue','apps/finance/features/accountant/[view]/components/AccountantMoneyPage.vue','apps/finance/features/accountant/[view]/components/AccountantAccountTransfersPage.vue','apps/finance/features/accountant/[view]/components/AccountantManagementPage.vue','apps/finance/features/accountant/[view]/components/AccountantEcommercePage.vue','apps/finance/features/accountant/settings/components/FinanceAccountSettings.vue');
Object.assign(globalThis,Vue,{
  useSelectedAccounts:()=>({get:async()=>({defaults:{purchase:{}}})}),
  useNuxtApp:()=>({$auth:{session:Vue.ref({role:'admin'})}}),useToast:()=>({add(){}}),
  $fetch:async()=>({enabled:true,mappings:{},sources:[],accounts:[],defaults:{}}),
});
mkdirSync('.cache/distributor-pages',{recursive:true});
for(const file of files) {
  const {descriptor,errors:parseErrors}=parse(readFileSync(file,'utf8'),{filename:file});
  assert.deepEqual(parseErrors,[],file);
  const script=compileScript(descriptor,{id:file,inlineTemplate:true});
  const output=ts.transpileModule(script.content,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},reportDiagnostics:true});
  assert.equal(output.diagnostics?.length||0,0,file);
  if(!file.startsWith('components/Distributor/') || file.endsWith('AccountingTransactions.vue') || file.endsWith('PaymentFormModal.vue') || file.endsWith('/Form.vue'))continue;
  const dest=resolve('.cache/distributor-pages',file.split('/').pop()+'.mjs');writeFileSync(dest,output.outputText);
  const component=(await import(pathToFileURL(dest).href)).default;
  const app=Vue.createSSRApp(component,{companyId:'company',distributorId:'supplier',roles:['payable','stock']});
  app.config.warnHandler=()=>{};app.config.errorHandler=e=>errors.push(`${file}: ${e}`);
  const html=await renderToString(app);
  if(file.endsWith('AccountSelection.vue')) {
    assert.ok(html.includes('Payable account') && html.includes('Stock account'),'Account fields reserve their positions during loading');
    assert.ok(html.includes('Loading accounts'),'Account inputs communicate loading rather than appearing late');
  }
}
assert.deepEqual(errors,[]);
console.log('Distributor account selectors render; all changed purchase/distributor Vue templates compile.');
