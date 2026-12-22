import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PoolClient } from 'pg'
import { rentalCents, rentalDue } from '../apps/rentals/server/features/rental-input'
import { postRentalJournal } from '../apps/rentals/server/features/rental-posting'
import { insertRentalPieces, prepareRentalProduct } from '../apps/rentals/server/features/rental-catalog-save'
import { formatRentalBarcode, reserveRentalBarcodes } from '../apps/rentals/server/features/rental-barcode-sequence'
import { resolveRentalDepreciation } from '../apps/rentals/server/features/rental-fee-policy'
import { rentalWrite } from '../apps/rentals/server/features/rental-writes'
import { rentalRead } from '../apps/rentals/server/features/rental-reads'
import { rentalTableSettings } from '../apps/rentals/utils/rental-table-settings'
import { rentalHistory } from '../apps/rentals/features/rentals/index/utils/rental-detail'
import { rentalWritePermissions } from '../apps/rentals/utils/rental-permissions'
import { netRentalFees } from '../apps/rentals/server/features/rental-checkout-payment'
import { readRentalPreferences, saveRentalPreferences } from '../apps/rentals/server/features/rental-preferences'
import { nextRentalFeeCents, rentalDepreciationDraftResult } from '../apps/rentals/utils/rental-fee-depreciation'
import { fieldValue } from '../apps/erp/features/print-design/shared/utils/print-templates'
import { buildSidebarMenu } from '../utils/sidebar-menu'
import { defaultSidebarPreferences, normalizeSidebarPreferences } from '../utils/sidebar-navigation'

test('Daily rental reports require a valid calendar date and bind the branch and date', async () => {
  const db = { query: async (_sql: string, params: unknown[]) => {
    assert.deepEqual(params, ['branch', '2028-02-29'])
    return { rows: [] }
  } } as unknown as PoolClient
  const context = { companyId: 'branch', userId: 'staff' }
  for (const date of [undefined, ['2028-02-29'], '2027-02-29', '0000-01-01', '2028-2-29']) {
    await assert.rejects(rentalRead(db, context, { view: 'daily-report', date }), { statusCode: 400 })
  }
  assert.deepEqual(await rentalRead(db, context, { view: 'daily-report', date: '2028-02-29' }),
    { date: '2028-02-29', rows: [] })
})

test('Rentals preferences validate branch accounts, back up defaults and ignore unavailable accounts on read', async () => {
  const context = { companyId: 'branch', userId: 'manager' }
  const accounts = [{ id: 'cash', type: 'CASH' }, { id: 'bank', type: 'BANK' }, { id: 'deposit', type: 'OTHER_CURRENT_LIABILITY' }]
  const writes: unknown[][] = []
  let saved: Awaited<ReturnType<typeof saveRentalPreferences>> | undefined
  const db = { query: async (sql: string, params: any[]) => {
    if (sql.includes('FROM companies')) return { rows: [{ currency: 'INR' }] }
    if (sql.includes('FROM accountant_v2_accounting_accounts')) {
      assert.deepEqual(params.slice(0, 2), ['branch', 'INR'])
      const account = accounts.find(row => row.id === params[2] && params[3].includes(row.type))
      return { rowCount: account ? 1 : 0 }
    }
    if (sql.includes('SELECT preference_value')) {
      assert.deepEqual(params, ['branch', 'rentals'])
      return { rows: saved ? [{ preference_value: saved }] : [] }
    }
    if (sql.includes('INSERT INTO general_preferences')) writes.push(params)
    return { rows: [] }
  } } as unknown as PoolClient
  const input = { version: 1, accounts: { Cash: 'cash', UPI: 'bank', refund: 'bank', deposit: 'deposit' },
    customerNotes: 'Use the garment bag.', termsAndConditions: 'Return by the stated date.' }
  assert.equal((await readRentalPreferences(db, 'branch', accounts)).accounts.Cash, '')
  await assert.rejects(saveRentalPreferences(db, context, { ...input, accounts: { Cash: 'bank' } }), /active cash account/)
  await assert.rejects(saveRentalPreferences(db, context, { ...input, accounts: { deposit: 'deposit', tax: 'deposit' } }), /separate default accounts/)
  assert.equal(writes.length, 0)
  saved = await saveRentalPreferences(db, context, input)
  assert.deepEqual(writes[0]?.slice(0, 2), ['branch', 'rentals'])
  assert.deepEqual(writes[1]?.slice(1, 3), ['branch', 'rentals'])
  assert.deepEqual(JSON.parse(String(writes[1]?.[3])), saved)
  const restored = await readRentalPreferences(db, 'branch', accounts.filter(account => account.id !== 'bank'))
  assert.equal(restored.accounts.Cash, 'cash')
  assert.equal(restored.accounts.UPI, '')
  assert.equal(restored.accounts.refund, '')
  assert.equal(restored.customerNotes, input.customerNotes)
  assert.equal(restored.termsAndConditions, input.termsAndConditions)
})

test('rental amounts and return deadlines validate before writing', () => {
  assert.equal(rentalCents('150.05', 'deposit'), 15005)
  for (const value of ['', null, -1, '0.001', '1e2']) {
    assert.throws(() => rentalCents(value, 'deposit'), /valid deposit/)
  }
  const now = new Date('2026-12-15T09:00:00.000Z')
  assert.equal(rentalDue('2026-12-16T09:00:00.000Z', now).getTime() - now.getTime(), 86400000)
  assert.throws(() => rentalDue(now.toISOString(), now), /after checkout/)
  assert.throws(() => rentalDue('2027-02-30T09:00:00.000Z', now), /after checkout/)
})

test('checkout posting keeps the deposit and tax outside rental income', async () => {
  const calls: { sql: string; params: unknown[] }[] = []
  const db = { query: async (sql: string, params: unknown[]) => {
    calls.push({ sql, params })
    return { rows: [] }
  } } as unknown as PoolClient
  const context = { companyId: 'store', userId: 'manager' }
  await postRentalJournal(db, context, { id: 'order', date: '2026-12-15', currency: 'INR',
    type: 'CHECKOUT', reference: 'RENT-1', lines: [
      { account: 'cash', side: 'DEBIT', cents: 172500 },
      { account: 'rent', side: 'CREDIT', cents: 100000 },
      { account: 'deposit', side: 'CREDIT', cents: 67500 },
      { account: 'tax', side: 'CREDIT', cents: 5000 },
    ] })
  assert.match(calls[0]!.sql, /transaction_locks/)
  assert.equal(calls[1]!.params[8], 'RENTAL_CHECKOUT')
  assert.deepEqual(calls.slice(2).map(call => call.params.slice(3, 6)), [
    ['cash', 'DEBIT', 1725], ['rent', 'CREDIT', 1000], ['deposit', 'CREDIT', 675], ['tax', 'CREDIT', 50],
  ])
  calls.length = 0
  await assert.rejects(postRentalJournal(db, context, { id: 'line', date: '2026-12-15', currency: 'INR',
    type: 'REFUND', reference: 'RENT-1', lines: [{ account: 'deposit', side: 'DEBIT', cents: 100 }] }), /balance/)
  assert.equal(calls.length, 0)
})

test('pending rental refunds pay, reverse and repay against the same deposit without undoing check-in', async () => {
  const ctx = { companyId: 'branch', userId: 'manager' }
  const returned = new Date('2026-12-15T06:00:00Z')
  const line = { id: 'line', order_id: 'order', number: 4, currency: 'INR', client_id: 'client',
    customer_name: 'Customer', returned_at: returned, refunded_at: null as Date | null,
    deposit: '100.00', retained: '20.00', deposit_account_id: 'deposit', refund_account_id: null,
    refund_reference: '' }
  const journals: { id: string; type: string; reversedFrom: string | null; legs: any[][] }[] = []
  const receipts = new Map<string, unknown>()
  let clock = 7
  let locked = false
  const db = { query: async (sql: string, params: any[] = []) => {
    if (sql.includes('FROM companies WHERE')) return { rows: [{ currency: 'INR' }] }
    if (sql.includes('pg_advisory_xact_lock')) return { rows: [] }
    if (sql.includes('SELECT "after"')) return { rows: receipts.has(params[0]) ? [{ after: receipts.get(params[0]) }] : [] }
    if (sql.includes('INSERT INTO accountant_v2_accountant_audit')) { receipts.set(params[0], JSON.parse(params[5])); return { rows: [] } }
    if (sql.includes('statement_timestamp()')) return { rows: [{ instant: new Date(Date.UTC(2026, 11, 15, clock++)), date: '2026-12-15' }] }
    if (sql.includes('FOR UPDATE OF l')) return { rows: params[0] === 'branch' && params[1] === line.id ? [{ ...line }] : [] }
    if (sql.includes('FROM accountant_v2_accounting_accounts')) return { rowCount: Number(['cash', 'deposit'].includes(params[2])) }
    if (sql.includes('accountant_v2_transaction_locks')) return { rows: locked ? [{ reason: 'Closing' }] : [] }
    if (sql.includes('SELECT j.id FROM accountant_v2_manual_journals')) {
      return { rows: journals.filter(j => j.type === 'RENTAL_REFUND' && !journals.some(r => r.reversedFrom === j.id)) }
    }
    if (sql.includes('SELECT account_id,side,amount')) {
      return { rows: journals.find(j => j.id === params[1])!.legs.map(([account_id, side, amount]) => ({ account_id, side, amount })) }
    }
    if (sql.includes('INSERT INTO accountant_v2_manual_journals')) {
      journals.push({ id: params[0], type: params[8], reversedFrom: params[11], legs: [] }); return { rows: [] }
    }
    if (sql.includes('INSERT INTO accountant_v2_manual_journal_lines')) {
      assert.deepEqual(JSON.parse(params[7]), { client: { id: 'client', name: 'Customer' } })
      journals.find(j => j.id === params[2])!.legs.push(params.slice(3, 6)); return { rows: [] }
    }
    if (sql.includes('SET refunded_at=$3')) {
      [line.refunded_at, line.refund_account_id, line.refund_reference] = [params[2], params[4], params[5]]; return { rows: [] }
    }
    if (sql.includes('SET refunded_at=NULL')) {
      line.refunded_at = null; line.refund_account_id = null; line.refund_reference = ''; return { rows: [] }
    }
    throw Error('Unhandled Rental SQL: ' + sql)
  } } as unknown as PoolClient
  assert.deepEqual(rentalWritePermissions['reverse-refund'], rentalWritePermissions.refund)
  const payment = { id: line.id, action: 'refund', requestId: 'refund-1', refundAccountId: 'cash', refundReference: 'RECEIPT-4' }
  await rentalWrite(db, ctx, payment)
  assert.equal(journals.length, 1)
  assert.deepEqual(journals[0]!.legs, [['deposit', 'DEBIT', 80], ['cash', 'CREDIT', 80]])
  const removal = { id: line.id, action: 'reverse-refund', requestId: 'reverse-1', refundedAt: line.refunded_at!.toISOString(), reason: 'Wrong till entry' }
  locked = true
  await assert.rejects(rentalWrite(db, ctx, removal), /locked/)
  assert.ok(line.refunded_at)
  assert.equal(journals.length, 1)
  locked = false
  await rentalWrite(db, ctx, removal)
  await rentalWrite(db, ctx, removal)
  assert.equal(line.refunded_at, null)
  assert.equal(line.returned_at, returned)
  assert.equal(line.retained, '20.00')
  assert.equal(journals[1]!.reversedFrom, journals[0]!.id)
  assert.deepEqual(journals[1]!.legs, [['deposit', 'CREDIT', 80], ['cash', 'DEBIT', 80]])
  await rentalWrite(db, ctx, { ...payment, requestId: 'refund-2' })
  assert.ok(line.refunded_at)
  assert.equal(journals.length, 3)
  await assert.rejects(rentalWrite(db, ctx, { ...removal, requestId: 'stale' }), /changed/)
  assert.equal(journals.length, 3)
})

test('Rentals is an opt-in tab and older preferences normalize without losing settings', () => {
  const { rentals, ...oldSections } = defaultSidebarPreferences().sections
  assert.equal(rentals.enabled, false)
  const preferences = normalizeSidebarPreferences({ version: 1, revision: 2, sections: oldSections })
  assert.deepEqual(preferences.sections.rentals, rentals)
  assert.equal(preferences.revision, 2)
  const workflow = { includeInvoicing: true, includeAfterSales: false }
  assert.deepEqual(buildSidebarMenu('rentals', { role: 'manager' }, workflow).map(page => page.to), [
    '/rentals', '/rentals/dresses', '/rentals/reports', '/rentals/settings',
  ])
  assert.deepEqual(buildSidebarMenu('rentals', { role: 'member' }, workflow), [])
})

test('Dress detail history requests filter by the exact rental unit inside the selected branch', async () => {
  const db = { query: async (sql: string, params: unknown[]) => {
    assert.match(sql, /WHERE l\.company_id=\$1 AND \(\$5='' OR u\.id::text=\$5\)/)
    assert.deepEqual(params, ['branch', '', 25, 'all', 'dress-id'])
    return { rows: [{ id: 'visit-2' }] }
  } } as unknown as PoolClient
  const result = await rentalRead(db, { companyId: 'branch', userId: 'staff' }, { view: 'activity', page: 2, filter: 'all', unitId: 'dress-id' })
  assert.deepEqual(result, { rows: [{ id: 'visit-2' }], hasMore: false })
})

test('Dress list counts filtered pieces before paging and scopes selected performance to a single piece', async () => {
  const calls: { sql: string; params: unknown[] }[] = []
  const db = { query: async (sql: string, params: unknown[]) => {
    calls.push({ sql, params })
    return { rows: sql.includes('WITH units') && sql.includes('matched AS') ? [{ rows: [{ id: 'dress-6' }], total: 6 }] : [{ id: 'dress-6', uses: 0 }] }
  } } as unknown as PoolClient
  const performance = { companyId: 'branch', userId: 'staff', actions: ['rentals.performance.view'] as const }
  assert.deepEqual(await rentalRead(db, performance, { view: 'dress-list', page: 2, pageSize: 5, q: 'barcode' }),
    { rows: [{ id: 'dress-6' }], total: 6, hasMore: false })
  assert.deepEqual(calls[0]?.params, ['branch', 'barcode', 5, 5, '', false])
  assert.match(calls[0]!.sql, /CASE WHEN \$6 THEN rental_fee END AS rental_fee/)
  await assert.rejects(rentalRead(db, performance, { view: 'dress-list', filter: 'OUT' }), { statusCode: 403 })
  await assert.rejects(rentalRead(db, performance, { view: 'dress-list', sort: 'constructor' }), { statusCode: 400 })
  await rentalRead(db, performance, { view: 'performance', group: 'dress', unitId: 'dress-6' })
  assert.deepEqual(calls[1]?.params, ['branch', '', 0, 'dress', 'dress-6'])
  assert.match(calls[1]!.sql, /WHERE company_id=\$1[\s\S]*AND \(\$5='' OR id::text=\$5\)/)
})

test('Combined rentals page applies status and barcode filters before paging and protects payment data', async () => {
  const calls: { sql: string; params: unknown[] }[] = []
  const db = { query: async (sql: string, params: unknown[]) => {
    calls.push({ sql, params })
    return { rows: [{ rows: Array.from({ length: Number(params[9]) }, (_, index) => ({ id: 'rental-' + index })),
      total: 76, deposit_held: '1250.00', deposits: '2500.00', refunds_pending: 2, payments: null }] }
  } } as unknown as PoolClient
  const activity = { companyId: 'branch', userId: 'clerk', actions: ['rentals.activity.view'] as const }
  await assert.rejects(rentalRead(db, activity, { view: 'orders', method: 'Cash' }), { statusCode: 403 })
  await assert.rejects(rentalRead(db, activity, { view: 'orders', filter: 'invalid' }), { statusCode: 400 })
  const result = await rentalRead(db, activity, { view: 'orders', q: '1A000001', filter: 'refund', page: 2 })
  const call = calls[0]!
  assert.deepEqual(call.params, ['branch', '1A000001', 25, '', null, null, 'refund', false, true, 25])
  assert.match(call.sql, /u\.label,u\.barcode[\s\S]*WHEN 'refund' THEN totals\.refund_pending>0[\s\S]*OFFSET/)
  assert.match(call.sql, /CASE WHEN \$8::boolean THEN totals\.paid END AS paid/)
  assert.match(call.sql, /count\(\*\) FILTER \(WHERE .*\)::int AS total/)
  assert.match(call.sql, /CASE WHEN \$8::boolean THEN jsonb_build_object/)
  assert.equal(result.rows.length, 25)
  assert.equal(result.hasMore, true)
  assert.equal('total' in result && result.total, 76)
  assert.equal('payments' in result && result.payments, null)
  await rentalRead(db, { ...activity, actions: ['rentals.sales.view'] }, {
    view: 'orders', filter: 'returned', method: 'Cash', from: '2026-12-01', to: '2026-12-31',
  })
  assert.deepEqual(calls[1]!.params, ['branch', '', 0, 'Cash', '2026-12-01', '2026-12-31', 'returned', true, true, 25])
  await rentalRead(db, activity, { view: 'order-dresses', id: 'rental-1' })
  assert.deepEqual(calls[2]!.params, ['branch', 'rental-1', true])
  await rentalRead(db, { ...activity, actions: ['rentals.sales.view'] }, { view: 'order-dresses', id: 'rental-1' })
  assert.deepEqual(calls[3]!.params, ['branch', 'rental-1', false])
  await assert.rejects(rentalRead(db, activity, { view: 'orders', sort: 'paid' }), { statusCode: 403 })
  await assert.rejects(rentalRead(db, activity, { view: 'orders', sort: 'receipt; SELECT' }), { statusCode: 400 })
  const smaller = await rentalRead(db, activity, { view: 'orders', page: 2, pageSize: '5', sort: 'due', direction: 'asc' })
  assert.equal(smaller.rows.length, 5)
  assert.equal(smaller.hasMore, true)
  assert.equal(calls[4]!.params[2], 5)
  assert.equal(calls[4]!.params[9], 5)
  assert.match(calls[4]!.sql, /ORDER BY o\.due_at ASC,\s*o\.issued_at DESC,o\.id OFFSET/)
})

test('Rentals restores valid table choices and discards obsolete values or inaccessible Sales filters', () => {
  const saved = { search: 'RENT-12', filter: 'out', method: 'UPI', from: '2026-12-01', to: '2026-12-16',
    pageSize: '10', page: 2, sort: 'paid', direction: 'asc', columns: ['customer', 'paid', 'customer', 'removed'] }
  assert.deepEqual(rentalTableSettings(saved, true), { ...saved, columns: ['customer', 'paid'] })
  assert.deepEqual(rentalTableSettings(saved, false), { ...saved, method: '', sort: '', columns: ['customer', 'paid'] })
  const invalid = rentalTableSettings({ ...saved, filter: 'missing', from: '2026-02-30', page: 0, pageSize: '900', sort: 'missing' }, true)
  assert.equal(invalid.filter, 'all')
  assert.equal(invalid.from, '')
  assert.equal(invalid.to, '')
  assert.equal(invalid.page, 1)
  assert.equal(invalid.pageSize, '5')
  assert.equal(invalid.sort, '')
})

test('Rental history shows the issue, check-in deduction, and refund in recorded order', () => {
  const history = rentalHistory({
    id: 'rent', number: 1, customer_name: 'Customer', customer_phone: '', currency: 'INR',
    issued_at: '2026-12-15T09:00:00Z', due_at: '2026-12-16T09:00:00Z',
    overdue: false, pieces: 1, outstanding: 0, deposit_held: 0, refund_pending: 0,
  }, [{
    id: 'line', label: 'Dress', barcode: '1A000001', deposit: '100.12', retained: '20.11',
    returned_at: '2026-12-16T08:00:00Z', refunded_at: '2026-12-16T08:00:00Z',
    return_condition: 'CLEANING', return_notes: 'Cleaning deduction', refund_reference: 'UPI-1',
  }])
  assert.deepEqual(history.map(event => [event.title, event.amount, event.note]), [
    ['Deposit refunded', 80.01, 'UPI-1'],
    ['Dress checked in', -20.11, 'cleaning · Cleaning deduction'],
    ['Rental issued', null, ''],
  ])
})

test('rental barcodes follow the ERP store sequence and skip occupied numbers', async () => {
  assert.equal(formatRentalBarcode(1, 1), '1A000001')
  assert.equal(formatRentalBarcode(25, 2), '25A000002')
  assert.equal(formatRentalBarcode(1, 1_000_000), '1B000001')
  const queries: { sql: string; params: unknown[] }[] = []
  const db = { query: async (sql: string, params: unknown[]) => {
    queries.push({ sql, params })
    if (sql.includes('FOR UPDATE')) return { rows: [{ storecode: 1, barcode_counter: 1 }] }
    if (sql.includes('variant_size_barcodes')) {
      const candidates = params[1] as string[]
      return { rows: candidates.filter(barcode => barcode === '1A000002').map(barcode => ({ barcode })) }
    }
    return { rows: [] }
  } } as unknown as PoolClient
  assert.deepEqual(await reserveRentalBarcodes(db, 'branch', 3), ['1A000001', '1A000003', '1A000004'])
  assert.deepEqual(queries[0]!.params, ['branch'])
  assert.match(queries[1]!.sql, /FROM items WHERE company_id=\$1/)
  assert.match(queries[1]!.sql, /FROM rental_units WHERE company_id=\$1/)
  assert.deepEqual(queries.at(-1)!.params, ['branch', 5])
})

test('rental product drafts have no barcodes and get one per piece when saved', async () => {
  const product = { name: 'Silk dress', categoryId: 'dress-category', variants: [
    { pprice: 450, items: [{ id: 'medium', size: 'M', qty: 2 }, { id: 'large', size: 'L', qty: 1 }] },
  ] }
  const rental = prepareRentalProduct(product, { fee: 250, deposit: 500 })
  assert.deepEqual(rental.product.variants[0]!.items.map((item: any) => item.qty), [0, 0])
  assert.deepEqual(product.variants[0]!.items.map(item => item.qty), [2, 1])
  assert.deepEqual(rental.pieces, [
    { itemId: 'medium', cost: 450 },
    { itemId: 'medium', cost: 450 },
    { itemId: 'large', cost: 450 },
  ])
  let savedBarcodes: string[] = []
  const db = { query: async (sql: string, parameters: any[]) => {
    if (!sql.startsWith('INSERT')) return { rows: [] }
    assert.deepEqual(parameters.slice(0, 6), ['branch', 'product', 'INR', 250, 500, 'user'])
    const rows = JSON.parse(parameters[6])
    assert.equal(new Set(rows.map((row: any) => row.id)).size, 3)
    savedBarcodes = rows.map((row: any) => row.barcode)
    return { rowCount: rows.length }
  } } as unknown as PoolClient
  const labels = await insertRentalPieces(db, 'branch', 'user', 'INR', 'product', rental,
    ['1A000001', '1A000002', '1A000003'])
  assert.deepEqual(savedBarcodes, ['1A000001', '1A000002', '1A000003'])
  assert.deepEqual(labels.map(label => label.barcode), savedBarcodes)
  assert.deepEqual(labels.map(label => label.itemId), ['medium', 'medium', 'large'])
  assert.equal(labels[0]!.fee, 250)
  product.variants[0]!.items[1]!.size = 'm'
  assert.throws(() => prepareRentalProduct(product, { fee: 250, deposit: 500 }), /each size once/)
})

test('rental print templates resolve the saved dress barcode with catalog variables loaded', () => {
  const product = { barcode: 'ERP-STOCK', item: { barcode: 'ERP-STOCK' } }
  const rental = { ...product, barcode: '1A000001', rentalBarcode: '1A000001' }
  assert.equal(fieldValue(product, 'item.barcode'), 'ERP-STOCK')
  assert.equal(fieldValue(rental, 'barcode'), '1A000001')
  assert.equal(fieldValue(rental, 'item.barcode'), '1A000001')
})

test('rental fee depreciation applies a percentage or a fixed amount down to the floor', () => {
  const percent = { mode: 'percent', amount: 5, minimumFee: 500 } as const
  const rate = resolveRentalDepreciation(percent, 100000)!
  const first = nextRentalFeeCents(100000, rate)
  assert.equal(first, 95000)
  assert.equal(nextRentalFeeCents(first, rate), 90250)
  assert.equal(nextRentalFeeCents(51000, rate), 50000)
  assert.deepEqual(rentalDepreciationDraftResult(percent, 1000), { nextFeeCents: first })
  const fixed = resolveRentalDepreciation({ mode: 'fixed', amount: 100, minimumFee: 500 }, 100000)!
  assert.equal(nextRentalFeeCents(100000, fixed), 90000)
  assert.equal(nextRentalFeeCents(57500, fixed), 50000)
  assert.equal(nextRentalFeeCents(50000, fixed), 50000)
  assert.equal(resolveRentalDepreciation({ mode: 'none' }, 100000, fixed), null)
  assert.throws(() => resolveRentalDepreciation(percent, 49999), /minimum rental fee/)
  assert.throws(() => resolveRentalDepreciation({ ...percent, amount: 100.01 }, 100000), /at most 100%/)
})

test('checkout preserves the charged fee and advances depreciation once per successful request', async () => {
  let currentFee = 1000
  const charged: number[][] = []
  const receipts = new Map()
  const policy = resolveRentalDepreciation({ mode: 'percent', amount: 5, minimumFee: 500 }, 100000)
  const db = { query: async (sql: string, params: any[]) => {
    if (sql.includes('FROM companies WHERE')) return { rows: [{ currency: 'INR' }] }
    if (sql.includes('SELECT "after"')) return { rows: receipts.has(params[0]) ? [{ after: receipts.get(params[0]) }] : [] }
    if (sql.includes('INSERT INTO accountant_v2_accountant_audit')) receipts.set(params[0], JSON.parse(params[5]))
    if (sql.includes('statement_timestamp()')) return { rows: [{ instant: new Date('2026-12-15T08:00:00Z'), date: '2026-12-15' }] }
    if (sql.includes('SELECT c.id,c.name,c.phone')) return { rows: [{ id: 'client', name: 'Customer' }] }
    if (sql.includes('FROM company_clients')) return { rowCount: 1 }
    if (sql.includes('FOR UPDATE OF u')) return { rows: [{ barcode: '1A000001', condition: 'AVAILABLE',
      currency: 'INR', catalog_item_id: 'item', rental_fee: currentFee, fee_depreciation: policy }] }
    if (sql.includes('FROM items i JOIN variants')) return { rows: [{ id: 'item' }] }
    if (sql.includes('FROM accountant_v2_accounting_accounts')) return { rowCount: 1 }
    if (sql.includes('max(number)')) return { rows: [{ number: charged.length + 1 }] }
    if (sql.includes('INSERT INTO rental_lines')) charged.push(params.slice(4, 7))
    if (sql.includes('SET rental_fee=next.fee')) currentFee = params[2][0]
    return { rows: [] }
  } } as unknown as PoolClient
  const context = { companyId: 'shop', userId: 'user' }
  const body = { action: 'checkout', requestId: 'first', clientId: 'client', dueAt: '2026-12-16T08:00:00.000Z',
    paymentAccountId: 'cash', incomeAccountId: 'income', depositAccountId: 'liability',
    lines: [{ id: 'dress', fee: 900, expectedFee: 1000, deposit: 200, tax: 0 }] }
  const first = await rentalWrite(db, context, body)
  assert.equal(currentFee, 950)
  assert.deepEqual(charged, [[900, 200, 0]])
  assert.deepEqual(await rentalWrite(db, context, body), first)
  assert.equal(currentFee, 950)
  await assert.rejects(rentalWrite(db, context, { ...body, requestId: 'stale' }), /scan it again/)
  await rentalWrite(db, context, { ...body, requestId: 'second', lines: [{ ...body.lines[0], fee: 950, expectedFee: 950 }] })
  assert.equal(currentFee, 902.5)
  assert.deepEqual(charged, [[900, 200, 0], [950, 200, 0]])
})

test('Pay Now records notes and split tenders and posts the rental fee after discounts and adjustment', async () => {
  assert.deepEqual(netRentalFees([100, 100, 100], 101), [67, 66, 66])
  assert.deepEqual(netRentalFees([100, 100, 100], -101), [133, 134, 134])
  let snapshot: any
  let pointsChange: number | undefined
  let savedLine: number[] | undefined
  let couponUses = 0
  const journal: any[][] = []
  const db = { query: async (sql: string, params: any[]) => {
    if (sql.includes('FROM companies WHERE')) return { rows: [{ currency: 'INR' }] }
    if (sql.includes('statement_timestamp()')) return { rows: [{ instant: new Date('2026-12-15T08:00:00Z'), date: '2026-12-15' }] }
    if (sql.includes('SELECT c.id,c.name,c.phone')) return { rows: [{ id: 'client', name: 'Customer' }] }
    if (sql.includes('SELECT cc.points')) return { rows: [{ points: 80, points_value: 100 }] }
    if (sql.includes('FROM company_clients')) return { rowCount: 1 }
    if (sql.includes('FOR UPDATE OF u')) return { rows: [{ barcode: '1A000001', condition: 'AVAILABLE',
      currency: 'INR', catalog_item_id: 'item', rental_fee: 1000 }] }
    if (sql.includes('FROM items i JOIN variants')) return { rows: [{ id: 'item' }] }
    if (sql.includes('FROM coupons')) return { rows: [{ id: 'coupon', code: 'TEN', type: 'PERCENTAGE',
      discount_value: 10, audience_type: 'ALL', usage_limit: 10, times_used: 2 }] }
    if (sql.includes('SELECT count(*) FROM coupon_usages')) return { rows: [{ uses: '0' }] }
    if (sql.includes('FROM accountant_v2_accounting_accounts')) return { rowCount: 1 }
    if (sql.includes('max(number)')) return { rows: [{ number: 1 }] }
    if (sql.includes('UPDATE company_clients SET points')) pointsChange = params[2]
    if (sql.includes('SET checkout_details')) snapshot = JSON.parse(params[2])
    if (sql.includes('INSERT INTO rental_lines')) savedLine = params.slice(4, 7)
    if (sql.includes('INSERT INTO coupon_usages')) couponUses++
    if (sql.includes('INSERT INTO accountant_v2_manual_journal_lines')) journal.push(params.slice(3, 6))
    return { rows: [] }
  } } as unknown as PoolClient
  const context = { companyId: 'shop', userId: 'user' }
  const checkout = { action: 'checkout', requestId: 'paid', clientId: 'client',
    dueAt: '2026-12-16T08:00:00.000Z', incomeAccountId: 'income', depositAccountId: 'deposit', taxAccountId: 'tax',
    paymentMethod: 'Split', payments: [{ method: 'Cash', accountId: 'cash', amount: 455 }, { method: 'UPI', accountId: 'bank', amount: 500 }],
    couponCode: 'TEN', redeemedPoints: 50, expectedTotal: 955,
    discountType: 'percent', discount: '12.50', adjustment: '5.00',
    customerNotes: '  Blue garment bag  ', termsAndConditions: 'Return by the stated date.',
    lines: [{ id: 'dress', fee: 1000, expectedFee: 1000, deposit: 200, tax: 25 }],
  }
  await assert.rejects(rentalWrite(db, context, { ...checkout, discount: '100' }), /Discounts cannot exceed/)
  await assert.rejects(rentalWrite(db, context, { ...checkout, adjustment: '-800' }), /cannot make the remaining fee negative/)
  await rentalWrite(db, context, checkout)
  assert.equal(snapshot.method, 'Split')
  assert.equal(snapshot.couponDiscount, 100)
  assert.equal(snapshot.rentalDiscount, 125)
  assert.equal(snapshot.adjustment, 5)
  assert.equal(snapshot.customerNotes, 'Blue garment bag')
  assert.equal(snapshot.termsAndConditions, 'Return by the stated date.')
  assert.equal(snapshot.pointsEarned, 7)
  assert.equal(pointsChange, -43)
  assert.equal(couponUses, 1)
  assert.deepEqual(savedLine, [730, 200, 25])
  assert.deepEqual(journal, [
    ['cash', 'DEBIT', 455], ['bank', 'DEBIT', 500], ['income', 'CREDIT', 730], ['deposit', 'CREDIT', 200], ['tax', 'CREDIT', 25],
  ])
})
