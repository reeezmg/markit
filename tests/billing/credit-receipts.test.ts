import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ref, nextTick } from 'vue'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { harness } from './harness'
import { billOutstanding, billCreditCents, receiptStatus } from '../../apps/erp/features/erp/billing/shared/utils/bill-credit'
import { invoiceBalance } from '../../apps/erp/features/erp/billing/shared/utils/invoice-flow'
import { assertNoBillReceipts } from '../../apps/erp/server/features/erp/billing/bill-receipts'
import { createError } from 'h3'
import ts from 'typescript'
import vm from 'node:vm'

// Execute the endpoint with an in-memory transaction adapter; no database access.
function methodCorrection(overrides: any = {}, receipts: string[] = []) {
  const bill = {id:'bill',company_id:'company',grand_total:100,payment_method:'Credit',payment_status:'PENDING',...overrides}
  const calls: any[] = []
  const client = {release(){},async query(sql:string,args:any[] = []) {
    calls.push({sql,args})
    if(sql.startsWith('SELECT * FROM bills')) return {rows:[bill]}
    if(sql.startsWith('SELECT id FROM payments')) return {rows:receipts.filter(status=>args[2].includes(status)).map(id=>({id}))}
    if(sql.includes('UPDATE bills')) return {rowCount:1,rows:[{invoice_number:791,payment_method:args[2]}]}
    if(['BEGIN','COMMIT','ROLLBACK'].includes(sql)) return {rows:[]}
    throw Error('Unexpected SQL: '+sql)
  }}
  const file = 'apps/erp/server/api/billSale/updatePaymentMethod.post.ts'
  const source = ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
  const body = source.statements.filter(s=>!ts.isImportDeclaration(s)).map(s=>s.getText(source)).join('\n').replace('export default ', 'globalThis.handler = ')
  const context:any = {lockCompanyRequest:async()=>{},requireBillEdit:async()=>{},pool:{connect:async()=>client},defineEventHandler:(fn:any)=>fn,readBody:async()=>({billId:'bill',companyId:'company',paymentMethod:'UPI'}),useCompanyRequestSession:async()=>({data:{companyId:'company'}}),createError,assertNoBillReceipts,billCreditCents}
  vm.runInNewContext(ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,context)
  return {calls,run:()=>context.handler({})}
}

test('unpaid credit can be corrected to UPI and marked paid in one transaction',async()=>{
  const f=methodCorrection()
  const result=await f.run()
  assert.equal(result.paymentMethod,'UPI')
  const update=f.calls.find(c=>c.sql.includes('UPDATE bills'))
  assert.deepEqual(Array.from(update.args),['bill','company','UPI',null,'PAID'])
  assert.equal(f.calls.at(-1).sql,'COMMIT')
})

test('method corrections block active receipts and staff debt',async()=>{
  for(const f of [methodCorrection({},['POS_CREDIT_RECEIPT']),methodCorrection({credit_user_id:'staff'})]) {
    await assert.rejects(f.run(),(error:any)=>error.statusCode===409)
    assert.equal(f.calls.some(c=>c.sql.includes('UPDATE bills')),false)
    assert.equal(f.calls.at(-1).sql,'ROLLBACK')
  }
})

test('method correction succeeds after reversal or for paid credit without collections',async()=>{
  for(const f of [methodCorrection({},['POS_CREDIT_REVERSED']),methodCorrection({payment_status:'PAID'})]) {
    assert.equal((await f.run()).paymentMethod,'UPI')
    assert.equal(f.calls.at(-1).sql,'COMMIT')
    assert.equal(f.calls.filter(c=>/^\s*(UPDATE|DELETE|INSERT)\b/.test(c.sql)).length,1)
  }
})

test('sales method correction sends the bill company and displays server conflicts',async t=>{
  const sent:any[] = [], toasts:any[] = []
  const h=harness('apps/erp/pages/erp/sales.vue',['updateBillPaymentMethod'],{
    changePaymentMethodBill:ref({id:'bill',companyId:'branch',paymentMethod:'Credit'}),changePaymentMethodDraft:ref('UPI'),
    useAuth:()=>({session:ref({companyId:'head-office'})}),toast:{add:(value:any)=>toasts.push(value)},
    requireReceiptReversal:()=>false,
    $fetch:async(url:string,options:any)=>{sent.push({url,...options});throw {statusCode:409,data:{statusMessage:'This bill has receipt history.'}}},
  });t.after(h.stop)
  await h.context.updateBillPaymentMethod()
  assert.equal(sent[0].headers['x-company-id'],'branch')
  assert.equal(sent[0].body.companyId,'branch')
  assert.equal(sent[0].body.paymentMethod,'UPI')
  assert.equal(toasts[0].description,'This bill has receipt history.')
})

test('Delete and Change method open reversal first for full or partial collections',t=>{
  const toasts:any[] = []
  const h=harness('apps/erp/pages/erp/sales.vue',['openCreditCollection','showRequiredReversal','requireReceiptReversal','openDeleteBill','openChangePaymentMethod'],{
    receiptStatus:'POS_CREDIT_RECEIPT',creditReceiptBill:ref(null),creditReceiptMode:ref('collect'),creditReceiptOpen:ref(false),
    isDeleteModalOpen:ref(false),isChangePaymentMethodOpen:ref(false),isSplitModalOpen:ref(false),deletingRowIdentity:ref({}),
    changePaymentMethodBill:ref(null),changePaymentMethodDraft:ref(''),toast:{add:(value:any)=>toasts.push(value)},
    useAuth:()=>({session:ref({companyId:'company'})}),
  });t.after(h.stop)
  for(const status of ['PAID','PENDING']) for(const action of ['openDeleteBill','openChangePaymentMethod']) {
    h.context.creditReceiptOpen.value=false
    h.context[action]({id:'bill',companyId:'branch',paymentMethod:'Credit',paymentStatus:status,payments:[{status:'POS_CREDIT_RECEIPT',amount:50}]})
    assert.equal(h.context.creditReceiptOpen.value,true)
    assert.equal(h.context.creditReceiptMode.value,'reverse')
    assert.equal(h.context.creditReceiptBill.value.companyId,'branch')
    assert.equal(h.context.isDeleteModalOpen.value,false)
    assert.equal(h.context.isChangePaymentMethodOpen.value,false)
  }
  assert.equal(toasts.length,4)
  for(const payments of [[],[{status:'POS_CREDIT_REVERSED'}]]) {
    const uncollected={id:'bill',paymentMethod:'Credit',paymentStatus:'PAID',payments}
    h.context.openDeleteBill(uncollected)
    assert.equal(h.context.isDeleteModalOpen.value,true)
    h.context.openChangePaymentMethod(uncollected)
    assert.equal(h.context.isChangePaymentMethodOpen.value,true)
  }
})

test('concurrent collection conflict opens reversal from Delete without mutating again',async t=>{
  const calls:any[] = []
  const row={id:'bill',companyId:'branch',paymentMethod:'Credit',payments:[]}
  const h=harness('apps/erp/pages/erp/sales.vue',['deleteBill','requireReceiptReversal'],{
    receiptStatus:'POS_CREDIT_RECEIPT',deletingRowIdentity:ref(row),isDeleteModalOpen:ref(true),
    useAuth:()=>({session:ref({companyId:'head-office'})}),showRequiredReversal:(bill:any)=>calls.push(bill),
    $fetch:async(url:string,options:any)=>{assert.equal(options.body.companyId,'branch');throw {data:{data:{code:'BILL_RECEIPTS_REQUIRE_REVERSAL'}}}},
  });t.after(h.stop)
  await h.context.deleteBill()
  assert.equal(calls.length,1)
  assert.equal(calls[0].id,'bill')
  assert.equal(h.context.isDeleteModalOpen.value,false)
})

test('credit receipt component and owning pages compile',()=>{
  for(const file of ['apps/erp/features/erp/shared/components/BillingCreditReceiptModal.vue','apps/erp/pages/erp/accounts.vue','apps/erp/pages/erp/sales.vue','apps/erp/features/reports/daily/components/ReportsStandardDailyReport.vue','apps/erp/pages/reports/daily.vue']) {
    const {descriptor,errors}=parse(readFileSync(file,'utf8'),{filename:file})
    assert.deepEqual(errors,[])
    compileScript(descriptor,{id:file})
    const template=compileTemplate({source:descriptor.template!.content,filename:file,id:file})
    assert.deepEqual(template.errors,[])
  }
})

test('customer pending totals subtract partial receipts and preserve split cash',t=>{
  const h=harness('apps/erp/pages/erp/accounts.vue',['getPendingAmount'],{billOutstanding});t.after(h.stop)
  const amount=h.context.getPendingAmount({bill:[
    {paymentStatus:'PENDING',paymentMethod:'Credit',grandTotal:1000,payments:[{status:'POS_CREDIT_RECEIPT',amount:400}]},
    {paymentStatus:'PENDING',paymentMethod:'Split',grandTotal:1000,splitPayments:[{method:'Cash',amount:400},{method:'Credit',amount:600}],payments:[{status:'POS_CREDIT_RECEIPT',amount:200}]},
    {paymentStatus:'PAID',paymentMethod:'Credit',grandTotal:1000,payments:[{status:'POS_CREDIT_RECEIPT',amount:1000}]},
  ]})
  assert.equal(amount,1000)
})

test('Credit Accounts bill rows expose the same scoped collect and removal actions as Sales', t => {
  const grants = new Set(['viewPayments', 'collectPayment', 'reversePayment'])
  const h = harness('apps/erp/pages/erp/accounts.vue', [
    'accountBillRows', 'openBillPayments', 'receiptBillRow', 'receiptMode', 'isPaymentMethodModalOpen',
    'billExpand', 'billIsExpanded', 'toggleBillEntries',
  ], {
    allowsCreditAction: (companyId: string, action: string) => companyId === 'branch' && grants.has(action),
    invoiceBalance, receiptStatus,
  })
  t.after(h.stop)
  const sale = {
    id: 'bill', invoiceNumber: 42, invoiceCode: 'INV-42', grandTotal: 500,
    paymentMethod: 'Split', paymentStatus: 'PENDING',
    splitPayments: [{ method: 'Cash', amount: 100 }, { method: 'Credit', amount: 400 }],
    payments: [{ status: receiptStatus, deleted: false, amount: 150 }],
    entries: [{ name: 'Item' }],
  }
  const account = { companyId: 'branch', company: { billPrefix: 'SALE' }, bill: [sale] }
  const [row] = h.context.accountBillRows(account)
  assert.equal(row.saleNumber, 'INV-42')
  assert.equal(row.invoicePayment.amountReceived, 250)
  assert.equal(row.invoicePayment.balanceDue, 250)
  assert.equal(row.canCollect, true)
  assert.equal(row.canReverse, true)
  assert.equal(row.disabledExpand, false)
  h.context.toggleBillEntries(row)
  assert.equal(h.context.billIsExpanded(row), true)
  h.context.toggleBillEntries(row)
  assert.equal(h.context.billIsExpanded(row), false)
  h.context.openBillPayments(row, 'reverse')
  assert.equal(h.context.receiptMode.value, 'reverse')
  assert.equal(h.context.receiptBillRow.value.companyId, 'branch')
  assert.equal(h.context.isPaymentMethodModalOpen.value, true)

  const [paid] = h.context.accountBillRows({ ...account, bill: [{ ...sale, invoiceCode: null, paymentStatus: 'PAID' }] })
  assert.equal(paid.saleNumber, 'SALE-42')
  assert.equal(paid.canCollect, false)
  assert.equal(paid.canReverse, true)

  grants.delete('reversePayment')
  const [readOnly] = h.context.accountBillRows({ ...account, bill: [{ ...sale, paymentStatus: 'PAID' }] })
  assert.equal(readOnly.canReadHistory, true)
  assert.equal(readOnly.canReverse, false)
  const [otherBranch] = h.context.accountBillRows({ ...account, companyId: 'other-branch' })
  assert.equal(otherBranch.canCollect, false)
  assert.equal(otherBranch.canReadHistory, false)
  assert.equal(otherBranch.invoicePayment, null)
})

test('sales opens dated receipts for credit without calling status mutation',t=>{
  const h=harness('apps/erp/pages/erp/sales.vue',['openCreditCollection','handleEnterPayment'],{sales:ref([{id:'bill',paymentMethod:'Credit'}]),creditReceiptBill:ref(null),creditReceiptMode:ref('collect'),creditReceiptOpen:ref(false),isOpen:ref(false),activeBillInfo:ref(null),onPaymentStatusChange:()=>{throw Error('Unexpected status mutation')}});t.after(h.stop)
  h.context.handleEnterPayment('bill','PAID','1','owner')
  assert.equal(h.context.creditReceiptOpen.value,true)
  assert.equal(h.context.creditReceiptBill.value.companyId,'owner')
  assert.equal(h.context.isOpen.value,false)
})

test('receipt modal retains entered values and request ID after failure, then offers bill actions',async t=>{
  const sent:any[]=[],emitted:any[]=[],key='bill-credit-receipt:owner:bill'
  const h=harness('apps/erp/features/erp/shared/components/BillingCreditReceiptModal.vue',['key','accounts','save'],{
    props:{bill:{id:'bill',companyId:'owner'},offerReceiptActions:true},state:ref({outstanding:1000,accounts:[{id:'bank',type:'BANK',name:'Bank'}]}),method:ref('UPI'),accountId:ref('bank'),amount:ref(400),date:ref('2026-10-05'),reference:ref('ABC'),saving:ref(false),error:ref(''),collectionSaved:ref(false),
    crypto:{randomUUID:()=> 'stable-request'},emit:(...a:any[])=>emitted.push(a),
    $fetch:async(url:string,options:any)=>{sent.push({url,...options});if(sent.length===1)throw {data:{statusMessage:'Connection lost'}}},
  });t.after(h.stop)
  await h.context.save();await nextTick()
  assert.equal(h.context.collectionSaved.value,false)
  assert.equal(h.context.saving.value,false);assert.equal(h.context.amount.value,400)
  assert.equal(h.context.error.value,'Connection lost');assert.ok(h.storage.get(key))
  await h.context.save()
  assert.equal(sent[0].body.requestId,sent[1].body.requestId)
  assert.equal(sent[1].headers['x-company-id'],'owner')
  assert.equal(h.storage.has(key),false);assert.deepEqual(emitted,[['saved']])
  assert.equal(h.context.collectionSaved.value,true)
  await h.context.save()
  assert.equal(sent.length,2)
})

test('collection bill actions use the saved bill and keep failed output retryable', async t => {
  const receipt = { companyId: 'owner', invoiceCode: 'INV-1', canShareReceipt: true, accountContact: { name: 'Account', phone: '9999999999' } }
  const requests: any[] = []
  const downloaded: any[] = []
  const sent: any[] = []
  let printAttempts = 0
  const h = harness('apps/erp/features/erp/shared/components/BillingCreditReceiptModal.vue', ['useCollectedBill'], {
    props: { bill: { id: 'bill', companyId: 'owner' }, canSend: false },
    collectionSaved: ref(false), receiptAction: ref(null), receiptError: ref(''), open: ref(true),
    toast: { add() {} },
    $fetch: async (url: string, options: any) => { requests.push({ url, ...options }); return receipt },
    printBill: async (data: any) => {
      assert.equal(data, receipt)
      if (++printAttempts === 1) throw new Error('Printer disconnected')
    },
    testImport: async (path: string) => {
      if (path === '~/utils/thermal-receipt.client') return { generateThermalReceiptPDF: async (...args: any[]) => downloaded.push(args) }
      if (path === '~/utils/share-receipt.client') return { sendReceiptPDF: async (...args: any[]) => { sent.push(args); return {} } }
      throw new Error('Unexpected import')
    },
  })
  t.after(h.stop)
  const { context } = h
  await context.useCollectedBill('print')
  assert.equal(requests.length, 0)
  context.collectionSaved.value = true
  await context.useCollectedBill('send')
  assert.equal(requests.length, 0)
  await context.useCollectedBill('print')
  assert.equal(context.open.value, true)
  assert.equal(context.receiptError.value, 'Printer disconnected')
  await context.useCollectedBill('print')
  assert.equal(context.open.value, false)
  assert.equal(context.receiptError.value, '')
  await context.useCollectedBill('download')
  assert.deepEqual(downloaded, [[receipt, 'INV-1.pdf']])
  context.props.canSend = true
  await context.useCollectedBill('send')
  assert.deepEqual(sent, [[receipt, 'bill', receipt.accountContact]])
  assert.equal(requests.length, 4)
  for (const request of requests) {
    assert.equal(request.url, '/api/billSale/receipt')
    assert.equal(request.query.id, 'bill')
    assert.equal(request.headers['x-company-id'], 'owner')
    assert.equal(request.headers['x-company-filter'], 'owner')
  }
})
