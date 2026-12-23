import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ref } from 'vue'
import { harness, billing, edit, pageState, row, plain, deferred } from './harness'

function setup(page: string, overrides: any = {}) {
  const requests: any[] = [], toasts: any[] = [], actions: string[] = []
  const state = pageState({ toast: { add: (x: any) => toasts.push(x) }, reset: () => actions.push('reset'), print: () => actions.push('print'), send: () => actions.push('send'), download: () => actions.push('download'),
    $fetch: async (url: string, options: any) => {
      requests.push({ url, ...options })
      if (url === '/api/bill/create') return { billId: 'saved', invoiceNumber: 100, generatedCoupons: ['gift'] }
      if (url === '/api/bill/update') return { generatedCoupons: ['gift'] }
      if (url === '/api/billEdit/findEntriesToDelete') return ['deleted-entry']
      if (url === '/api/bill/findUniqueClient') return { id: 'client' }
      throw new Error('Unmocked request: ' + url)
    }, ...overrides })
  const names = page === 'billing' ? ['validateBillEntries', 'validateBillState', 'buildEntriesData', 'computeBillPoints', 'parseCreditParty', 'buildBillPayload', 'buildPrintData', 'ensureClientExists', 'handleSave'] : ['parseCreditParty', 'fetchEntriesToDelete', 'handleEdit']
  const h = harness(page === 'billing' ? billing : edit, names, { ...state, ...(page === 'edit' && { canEdit: ref(true), computeBillPoints: (total: number) => Math.round(total / 10) }) })
  return { ...h, state: h.context, requests, toasts, actions, save: () => page === 'billing' ? h.context.handleSave() : h.context.handleEdit() }
}

for (const page of ['billing', 'edit']) {
  for (const [method, credit] of [['Cash', false], ['UPI', false], ['Card', false], ['Credit', true], ['Split', true]] as const) test(`${page}: ${method} save payload and completion`, async t => {
    const h = setup(page); t.after(h.stop)
    h.state.paymentMethod.value = method
    h.state.bill.value.paymentStatus = credit ? 'PENDING' : 'PAID'
    h.state.splitPayments.value = [{ method: 'Cash', amount: 50 }, { method: 'Credit', amount: 50 }]
    h.state.selected.value = 'account:account-id'; h.state.clientId.value = 'client'; h.state.phoneNo.value = '9876543210'
    h.state.items.value[0].entryId = 'retained-entry'
    h.state.customerNotes.value = 'Please call before delivery.'
    h.state.termsAndConditions.value = 'Keep this receipt.'
    await h.save()
    assert.equal(h.toasts.at(-1)?.color, 'green', JSON.stringify(h.toasts))
    const req = h.requests.find(r => r.url === (page === 'billing' ? '/api/bill/create' : '/api/bill/update'))
    assert.ok(req)
    const payload = page === 'billing' ? req.body.payload : req.body.billData
    assert.equal(payload.notes, 'Please call before delivery.')
    assert.equal(payload.termsAndConditions, 'Keep this receipt.')
    assert.equal(h.state.printData.notes, payload.notes)
    assert.equal(h.state.printData.termsAndConditions, payload.termsAndConditions)
    assert.equal(payload.paymentStatus, credit ? 'PENDING' : 'PAID'); assert.equal(payload.companyId || payload.company.connect.id, 'company')
    assert.equal(req.body.items.length, 1); assert.equal(h.state.isSaving.value, false)
    assert.equal(h.state.printData.invoiceNumber, page === 'billing' ? 100 : 92)
    assert.deepEqual(plain(h.state.printData.generatedCoupons), ['gift'])
    if (page === 'billing') { assert.equal(payload.entries.create[0].category.connect.id, 'cat'); assert.equal(h.storage.get('recent'), 'saved'); assert.deepEqual(h.actions, ['reset']) }
    else { assert.deepEqual(plain(req.body.entriesToDelete), ['deleted-entry']); assert.equal(h.state.pastBillPoints.value, 10) }
  })
  const invalidCases: [string, any, RegExp][] = [
    ['empty', { items: ref([row({ name: '', category: [], barcode: '' })]) }, /at least one|No valid/],
    ['category', { items: ref([row({ category: [] })]) }, /category/],
    ['zero quantity', { items: ref([row({ qty: 0 })]) }, /qty.*greater/],
    ['negative rate', { items: ref([row({ rate: -1 })]) }, /rate.*negative/],
    ['NaN quantity', { items: ref([row({ qty: 'bad' })]) }, /qty.*valid/],
    ['infinite rate', { items: ref([row({ rate: Infinity })]) }, /rate.*valid/],
    ['total', { grandTotal: ref(NaN) }, /total.*invalid/],
    ['infinite total', { grandTotal: ref(Infinity) }, /total.*invalid/],
    ['loading', { currentRequestIds: ref({ 0: Symbol('loading') }) }, /finish loading/],
    ['payment', { paymentMethod: ref('') }, /payment method/],
    ['credit without an account', { paymentMethod: ref('Credit'), bill: ref({ accountId: 'removed-account' }) }, /select a credit account/i],
    ['credit split without an account', {
      paymentMethod: ref('Split'), bill: ref({ accountId: 'removed-account' }),
      splitPayments: ref([{ method: 'Cash', amount: 60 }, { method: 'Credit', amount: 40 }]),
    }, /select a credit account/i],
    ['split', { paymentMethod: ref('Split') }, /split payment/],
    ['date', { date: ref('invalid') }, /date.*invalid/],
    ['offline', { navigator: { onLine: false } }, page === 'billing' ? /Open the offline till/ : /No internet/],
    ['positive discount prefix', { discount: ref('+2') }, /Discount.*Do not use/],
    ['invalid adjustment', { adjustment: ref('2x') }, /Adjustment/],
  ]
  for (const [name, overrides, message] of invalidCases) test(`${page}: reject ${name} before any request`, async t => {
    const h = setup(page, overrides); t.after(h.stop); await h.save()
    assert.equal(h.requests.length, 0); assert.equal(h.toasts.at(-1)?.color, 'red'); assert.match(h.toasts.at(-1)?.description, message); assert.equal(h.state.isSaving.value, false)
  })
  for (const action of ['print', 'send', 'download']) test(`${page}: selected ${action} runs after save`, async t => {
    const h = setup(page, { selectedAction: ref(action) }); t.after(h.stop); await h.save()
    assert.equal(h.actions[0], action); assert.equal(h.toasts.at(-1)?.color, 'green')
  })
  test(`${page}: double submission sends one write`, async t => {
    const pending = deferred(), writes: string[] = []
    const h = setup(page, { $fetch: async (url: string) => { if (url.endsWith('findEntriesToDelete')) return []; writes.push(url); return pending.promise } }); t.after(h.stop)
    const first = h.save(); await Promise.resolve(); await Promise.resolve(); const second = h.save()
    pending.resolve({ invoiceNumber: 1 }); await Promise.all([first, second]); assert.equal(writes.length, 1)
  })
  test(`${page}: server failure retains inputs and hides technical text`, async t => {
    const h = setup(page, { $fetch: async () => { throw { statusCode: 500, message: 'Prisma SQL constraint violation /api/bill/create' } } }); t.after(h.stop)
    await h.save(); assert.equal(h.state.items.value[0].name, 'Manual item'); assert.equal(h.state.isSaving.value, false)
    assert.match(h.toasts.at(-1).description, /Unable to (save|update)/); assert.equal(h.actions.length, 0)
  })
}
test('creation retry preserves request UUID and manual category/staff links', async t => {
  const h = setup('billing', { uuid: ref('existing-request') }); t.after(h.stop)
  h.state.items.value[0].userId = 'salesperson'; h.state.items.value[0].user = 'Alice'
  await h.save(); const body = h.requests.find(r => r.url.endsWith('/create')).body
  assert.equal(body.uuid, 'existing-request'); assert.equal(body.payload.entries.create[0].companyUser.connect.companyId_userId.userId, 'salesperson')
  assert.equal(body.payload.entries.create[0].category.connect.id, 'cat')
})
for (const page of ['billing', 'edit']) for (const [discount, type, value] of [[10, 'percentage', 10], [-5, 'flat', -5]] as const) test(`${page}: persists ${type} discount and separate signed adjustment`, async t => {
  const h = setup(page, { discount: ref(discount), adjustment: ref(-2) }); t.after(h.stop); await h.save()
  const body = h.requests.find(r => r.url === (page === 'billing' ? '/api/bill/create' : '/api/bill/update')).body
  const payload = body.payload || body.billData
  assert.equal(payload.discountType, type); assert.equal(payload.discount, value)
  assert.equal(payload.adjustment, -2); assert.equal(h.state.printData.adjustment, -2)
})
test('edit deletion passes current bill and company and navigates only on success', async t => {
  const requests: any[] = [], navigation: string[] = []
  const h = harness(edit, ['handleDeleteBill'], { ...pageState(), canDelete: ref(true), $fetch: async (_url: string, options: any) => requests.push(options.body), router: { push: (path: string) => navigation.push(path) } }); t.after(h.stop)
  await h.context.handleDeleteBill(); assert.deepEqual(plain(requests[0]), { billId: 'test-bill', companyId: 'company' }); assert.deepEqual(navigation, ['/erp/sales'])
})

test('edit payment dropdown respects correction access and applies split changes only after confirmation', t => {
  const canEdit = ref(true), allowed = ref(false), isSaving = ref(false)
  const h = harness(edit, [
    'paymentOptions', 'parseCreditParty', 'creditPartySelected', 'canCorrectPayment', 'hasSavedCredit', 'editPaymentOptions', 'paymentSelection',
    'openPaymentSplit', 'totalSplitAmount', 'canConfirmSplit', 'submitSplitPayment',
  ], {
    canEdit, isSaving, allows: (action: string, company: string) => action === 'correctPayment' && company === 'company' && allowed.value,
    bill: ref({ paymentMethod: 'Cash', paymentStatus: 'PAID', companyId: 'company', splitPayments: [] }),
    selected: ref(null), paymentMethod: ref('Cash'), splitPayments: ref([]), tempSplits: ref({}), showSplitModal: ref(false), grandTotal: ref(100),
  })
  t.after(h.stop)
  const state = h.context
  state.paymentSelection.value = 'Card'
  assert.equal(state.paymentMethod.value, 'Cash')
  allowed.value = true
  state.paymentSelection.value = 'Card'
  assert.equal(state.paymentMethod.value, 'Card')
  state.paymentSelection.value = 'Credit'
  assert.equal(state.paymentMethod.value, 'Card')
  state.selected.value = 'account:customer'
  state.paymentSelection.value = 'Credit'
  assert.equal(state.paymentMethod.value, 'Card', 'A paid sale keeps its settlement state')
  state.paymentSelection.value = 'Split'
  assert.equal(state.showSplitModal.value, true)
  assert.equal(state.tempSplits.value.Credit, undefined)
  state.tempSplits.value.Cash.amount = 40
  state.showSplitModal.value = false
  assert.equal(state.paymentSelection.value, 'Card')
  assert.deepEqual(plain(state.splitPayments.value), [])
  state.paymentSelection.value = 'Split'
  state.tempSplits.value.Cash.amount = 40.01
  state.tempSplits.value.UPI.amount = 59.99
  state.submitSplitPayment()
  assert.equal(state.paymentMethod.value, 'Split')
  assert.equal(state.bill.value.paymentStatus, 'PAID')
  assert.deepEqual(plain(state.splitPayments.value), [{ method: 'Cash', amount: 40.01 }, { method: 'UPI', amount: 59.99 }])
  isSaving.value = true
  state.paymentSelection.value = 'UPI'
  assert.equal(state.paymentMethod.value, 'Split')
  isSaving.value = false
  state.bill.value = { paymentMethod: 'Credit', paymentStatus: 'PENDING', companyId: 'company' }
  assert.equal(state.editPaymentOptions.value.find(option => option.value === 'Credit').disabled, false)
  state.selected.value = null
  assert.equal(state.editPaymentOptions.value.find(option => option.value === 'Credit').disabled, true)
})

test('Billing offers Credit and Credit split amounts only after a permitted party is selected', t => {
  const selected = ref<string | null>(null), allowed = ref(true)
  const h = harness(billing, ['parseCreditParty', 'canSelectCredit', 'paymentOptionsInsplit', 'paymentOptions'], {
    selected, paymentMethod: ref('Cash'), allows: () => allowed.value,
  })
  t.after(h.stop)
  const state = h.context
  const credit = () => state.paymentOptions.value.find(option => option.value === 'Credit')
  assert.equal(credit().disabled, true)
  assert.equal(state.paymentOptionsInsplit.value.includes('Credit'), false)
  selected.value = 'account:customer'
  assert.equal(credit().disabled, false)
  assert.equal(state.paymentOptionsInsplit.value.includes('Credit'), true)
  selected.value = '__account_heading'
  assert.equal(credit().disabled, true)
  selected.value = 'user:staff'
  assert.equal(credit().disabled, false)
  allowed.value = false
  assert.equal(credit(), undefined)
  assert.equal(state.paymentOptionsInsplit.value.includes('Credit'), false)
})

test('edit waits for registration reads and preserves staged unit details and removal selections', async t => {
  const lookup = deferred()
  const details = [{ itemId: 'stock', entryId: 'retained-entry', lineKey: 'line', unit: 0, serialNumber: 'SN-1', deliveredOn: '2026-11-18', installedOn: '2026-11-19' }]
  const h = setup('edit', {
    clientId: ref('client'), serviceUnits: ref(details), removedServiceUnitIds: ref(['removed-unit']), returnedServiceUnitIds: ref(['returned-unit']),
    serialRegistration: { waitUntilReady: () => lookup.promise },
  }); t.after(h.stop)
  const saving = h.save()
  await Promise.resolve(); await Promise.resolve()
  assert.equal(h.requests.some(r => r.url === '/api/bill/update'), false)
  lookup.resolve(); await saving
  const body = h.requests.find(r => r.url === '/api/bill/update')?.body
  assert.ok(body)
  assert.deepEqual(plain(body.serviceUnits), details)
  assert.deepEqual(plain(body.removedServiceUnitIds), ['removed-unit'])
  assert.deepEqual(plain(body.returnedServiceUnitIds), ['returned-unit'])
})

test('edit keeps the bill unsaved when the registration lookup fails', async t => {
  const h = setup('edit', { serialRegistration: { waitUntilReady: async () => { throw new Error('Could not load serial-number options. Please retry before saving covered items.') } } }); t.after(h.stop)
  await h.save()
  assert.equal(h.requests.some(r => r.url === '/api/bill/update'), false)
  assert.equal(h.state.isSaving.value, false)
  assert.notEqual(h.toasts.at(-1)?.color, 'green')
})

for (const first of ['entries', 'serials'] as const) test(`edit starts both reads and waits when ${first} finishes first`, async t => {
  const gates = { entries: deferred(), serials: deferred() }
  const started: string[] = []
  const h = setup('edit', {
    serialRegistration: { waitUntilReady: () => { started.push('serials'); return gates.serials.promise } },
    $fetch: async (url: string) => {
      if (url.endsWith('findEntriesToDelete')) { started.push('entries'); return gates.entries.promise }
      assert.equal(url, '/api/bill/update')
      started.push('update')
      return {}
    },
  })
  t.after(h.stop)
  const saving = h.save()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual([...started].sort(), ['entries', 'serials'])
  gates[first].resolve([])
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(!started.includes('update'))
  gates[first === 'entries' ? 'serials' : 'entries'].resolve([])
  await saving
  assert.equal(started.filter(step => step === 'update').length, 1)
})
