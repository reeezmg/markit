import assert from 'node:assert/strict'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { deferred, harness, read } from './billing/harness'

const file = 'apps/erp/pages/erp/sales.vue'
const { descriptor, errors } = parse(read(file), { filename: file })
assert.deepEqual(errors, [])
compileScript(descriptor, { id: 'sales' })
assert.deepEqual(compileTemplate({ source: descriptor.template!.content, filename: file, id: 'sales' }).errors, [])
const modalFile = 'apps/erp/features/erp/shared/components/BillingCreditReceiptModal.vue'
const modal = parse(read(modalFile), { filename: modalFile })
assert.deepEqual(modal.errors, [])
compileScript(modal.descriptor, { id: 'credit-modal' })
assert.deepEqual(compileTemplate({ source: modal.descriptor.template!.content, filename: modalFile, id: 'credit-modal' }).errors, [])
const actions = harness(file, ['creditReceiptBill', 'creditReceiptMode', 'creditReceiptOpen', 'openCreditCollection'])
try {
  const bill = { id: 'credit-bill', companyId: 'store', paymentStatus: 'PENDING' }
  actions.context.openCreditCollection(bill, 'collect')
  assert.equal(actions.context.creditReceiptMode.value, 'collect')
  assert.equal(actions.context.creditReceiptBill.value.companyId, 'store')
  assert.equal(actions.context.creditReceiptOpen.value, true)
  actions.context.openCreditCollection({ ...bill, paymentStatus: 'PAID' }, 'reverse')
  assert.equal(actions.context.creditReceiptMode.value, 'reverse')
  assert.equal(actions.context.creditReceiptBill.value.paymentStatus, 'PAID', 'Opening Reverse does not change the bill status')
} finally { actions.stop() }

const menu = harness(file, ['action'], { invoiceBalance: () => ({ balanceDue: 100 }) })
try {
  for (const row of [
    { paymentMethod: 'Credit', payments: [{ id: 'receipt' }] },
    { paymentMethod: 'Cash', payments: [{ id: 'reversed-receipt' }] },
  ]) {
    const entries = menu.context.action(row).flat()
    assert.equal(entries.filter((entry: any) => entry.label === 'Payment history').length, 1, 'Merged actions expose payment history once')
    assert.equal(entries.filter((entry: any) => entry.label === 'Record payment').length, row.paymentMethod === 'Credit' ? 1 : 0)
  }
} finally { menu.stop() }

const pending: ReturnType<typeof deferred>[] = []
const h = harness(file, ['isLoading', 'lastFetchId', 'salesTotals', 'collectionsTotal', 'collectionsByMethod', 'fetchSales'], {
  $fetch: async () => { const request = deferred(); pending.push(request); return request.promise },
  useAuth: () => ({ session: { value: { companyId: 'store' } } }),
  loadError: { value: '' }, salesView: { value: 'all' }, dateFilter: { value: 'range' },
  search: { value: 'older invoice' }, selectedStatus: { value: [] }, selectedPaymentMethods: { value: [] },
  minGrandTotal: { value: null }, maxGrandTotal: { value: null },
  getUtcDateRangeForApi: () => ({ startDate: '2026-10-05', endDate: '2026-10-05' }),
  page: { value: 1 }, pageCount: { value: 5 }, sort: { value: { column: 'createdAt', direction: 'desc' } },
  canUseCleanupToggle: { value: false }, showCleanedValues: { value: false },
  sales: { value: [] }, pageTotal: { value: 0 }, detailRevision: { value: 0 },
})
try {
  const c = h.context
  const first = c.fetchSales(), second = c.fetchSales()
  const byMethod = { Cash: 80, UPI: 30, Card: 0, Bank: -10, Cheque: 0 }
  pending[1].resolve({ rows: [], total: 0, totals: { total: 100 }, collections: { total: 200, creditRepayments: 100, byMethod } })
  await second
  assert.equal(c.collectionsTotal.value, 100, 'Collections shows credit repayments only, excluding the direct cash sale')
  assert.equal(c.collectionsByMethod.value.Bank, -10, 'Dated reversals remain negative in the method breakdown')
  assert.equal(Object.values(c.collectionsByMethod.value).reduce((sum: number, amount: any) => sum + amount, 0), 100)
  assert.equal(c.salesTotals.value.total, 100, 'Repayments do not increase sales')
  pending[0].resolve({ rows: [], total: 0, collections: { total: 999, creditRepayments: 999 } })
  await first
  assert.equal(c.collectionsTotal.value, 100, 'Stale responses cannot replace the selected-date total')
  assert.equal(c.collectionsByMethod.value.Cash, 80, 'Stale responses cannot replace the method breakdown')
  const failed = c.fetchSales()
  assert.equal(c.isLoading.value, true)
  pending[2].reject(new Error('Request failed'))
  await failed
  assert.equal(c.collectionsTotal.value, null, 'Failure clears the previous total')
  assert.equal(c.collectionsByMethod.value, null, 'Failure clears the previous method breakdown')
  assert.equal(c.isLoading.value, false)
  console.log('Sales Vue compilation and collections loading, stale response, failure and separate sales checks passed')
} finally { h.stop() }
