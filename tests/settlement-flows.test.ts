import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createError } from 'h3'
import ts from 'typescript'
import { accountantContext } from '../apps/finance/server/features/accountant/shared/context'
import { ecommerceAccountingRouter } from '../apps/finance/server/features/accountant/shared/ecommerce'
import * as receiptInput from '../apps/erp/features/erp/billing/shared/utils/bill-credit'
import { dateUnlocked } from '../apps/erp/server/features/erp/billing/bill-receipts'
import { saveSourceRequest } from '../server/utils/source-save-request'

const rows = (result: any[] = []) => ({ rows: result, rowCount: result.length })

function expenseFixture() {
  const expense = { status: 'Pending', total_amount: 100, posting_currency: 'INR' }
  const payments: { id: string; number: string; date: string; amount: number; withdrawn?: string }[] = []
  const journals: { id: string; originalId?: string; legs: any[][] }[] = []
  const audits = new Map<string, unknown>()
  const party = { client: { id: 'client-a' } }
  let ready = true
  let locked = false
  let failPosting = false
  let backup: { expense: typeof expense; payments: typeof payments; journals: typeof journals } | undefined
  const db = { release() {}, async query(sql: string, args: any[] = []) {
    if (sql.startsWith('BEGIN')) {
      backup = structuredClone({ expense, payments, journals })
      return rows()
    }
    if (sql === 'ROLLBACK' && backup) {
      Object.assign(expense, backup.expense)
      payments.splice(0, payments.length, ...backup.payments)
      journals.splice(0, journals.length, ...backup.journals)
      return rows()
    }
    if (/^(COMMIT|SELECT pg_advisory)/.test(sql)) return rows()
    if (sql.includes('SELECT e.*,')) return rows(args[0] === 'company-a' && args[1] === 'expense-1' ? [expense] : [])
    if (sql.includes('FROM distributor_payments')) return rows()
    if (sql.includes('j.entry_number AS number')) return rows(payments)
    if (sql.includes('SELECT "after"')) return rows(audits.has(args[0]) ? [{ after: audits.get(args[0]) }] : [])
    if (sql.includes('INSERT INTO accountant_v2_accountant_audit')) { audits.set(args[0], JSON.parse(args[5])); return rows() }
    if (sql.includes('accountant_v2_transaction_locks')) return rows(locked ? [{ reason: 'Closed year' }] : [])
    if (sql.includes('strpos(pg_get_functiondef')) return rows([{ ready }])
    if (sql.includes('SELECT l.account_id,l.source_parties')) {
      return rows([{ account_id: 'payable', source_parties: party, amount: expense.total_amount, date: '2025-01-03' }])
    }
    if (sql.includes('account_type::text=$4')) return rows(args[1] === 'cash' && args[3] === 'CASH' ? [{ id: 'cash' }] : [])
    if (sql.includes('count(*)+1')) return rows([{ next: payments.length + 1 }])
    if (sql.includes('INSERT INTO accountant_v2_manual_journal_lines')) {
      if (failPosting) throw Error('Journal lines failed')
      if (sql.includes('CASE side')) {
        const original = journals.find(journal => journal.id === args[1])!
        assert.match(sql, /WHEN 'DEBIT' THEN 'CREDIT'/)
        journals.find(journal => journal.id === args[2])!.legs = original.legs
          .map(([account, side, amount]) => [account, side === 'DEBIT' ? 'CREDIT' : 'DEBIT', amount])
      } else {
        assert.deepEqual(JSON.parse(args[6]), party)
        journals.find(journal => journal.id === args[2])!.legs = [[args[3], 'DEBIT', args[5]], [args[4], 'CREDIT', args[5]]]
      }
      return { rowCount: 2 }
    }
    if (sql.includes('INSERT INTO accountant_v2_manual_journals')) {
      if (sql.includes('ERP_EXPENSE_PAYMENT_REVERSAL')) {
        payments.find(p => p.id === args[1])!.withdrawn = args[3]
        journals.push({ id: args[2], originalId: args[1], legs: [] })
      } else {
        payments.push({ id: args[0], number: args[2], date: '2025-01-04', amount: args[6] })
        journals.push({ id: args[0], legs: [] })
      }
      return { rowCount: 1 }
    }
    if (sql.startsWith('UPDATE expenses')) { expense.status = sql.includes("'Paid'") ? 'Paid' : 'Pending'; return rows([expense]) }
    throw Error('Unhandled Expense SQL: ' + sql)
  } }
  const route = readFileSync(new URL('../apps/finance/server/api/accounts/expenses/payment.ts', import.meta.url), 'utf8')
  const output = ts.transpileModule(route, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const module = { exports: {} as any }
  const imports: Record<string, any> = {
    'node:crypto': { randomUUID },
    h3: { createError, defineEventHandler: (handler: unknown) => handler, readBody: (event: any) => event.body },
    '~/server/db': { pool: { connect: async () => db } },
    '~/server/utils/companyRequestScope': { useCompanyRequestSession: async (event: any) => ({ data: { companyId: event.companyId, id: 'staff' } }) },
    '~/server/utils/lockCompanyRequest': { lockCompanyRequest: async () => {} },
    '~/apps/erp/server/features/erp/billing/sales-access': { requireSalesAction: async (event: any) => {
      if (!event.allowed) throw createError({ statusCode: 403, statusMessage: 'Expense settlement forbidden' })
    } },
    '~/apps/erp/server/features/erp/billing/bill-receipts': { dateUnlocked },
    '~/apps/erp/features/erp/billing/shared/utils/bill-credit': receiptInput,
    '~/server/utils/expense-party': { syncExpensePartyLines: async () => {} },
    '~/server/utils/source-save-request': { saveSourceRequest },
  }
  new Function('require', 'module', 'exports', output)((name: string) => {
    if (!Object.hasOwn(imports, name)) throw Error('Unexpected Expense dependency: ' + name)
    return imports[name]
  }, module, module.exports)
  const call = (requestId: string, fields: Record<string, unknown> = {}, scope = { companyId: 'company-a', allowed: true }) =>
    module.exports.default({ ...scope, method: 'POST', body: { expenseId: 'expense-1', requestId, action: 'record',
      paymentDate: '2025-01-04', paymentMethod: 'Cash', accountId: 'cash', ...fields } })
  return { call, expense, payments, journals, configure: (value: boolean) => { ready = value },
    lock: (value: boolean) => { locked = value }, rejectPosting: () => { failPosting = true } }
}

test('Expense posts partial and full payments, reverses one and can settle the balance again', async () => {
  const f = expenseFixture()
  assert.equal((await f.call('first', { amount: 30 })).outstanding, 70)
  assert.equal(f.expense.status, 'Pending')
  assert.deepEqual(f.journals[0]!.legs, [['payable', 'DEBIT', 30], ['cash', 'CREDIT', 30]])
  await assert.rejects(f.call('too-much', { amount: 71 }), /exceeds/)
  await assert.rejects(f.call('first', { amount: 28 }), /different details/)
  assert.equal((await f.call('second', { amount: 70 })).outstanding, 0)
  assert.equal(f.expense.status, 'Paid')
  const body = { action: 'remove', paymentId: f.payments[1]!.id, paymentDate: '2025-01-06' }
  const removed = await f.call('removal', body)
  assert.equal(removed.outstanding, 70)
  assert.equal(f.expense.status, 'Pending')
  assert.deepEqual(f.journals[2]!.legs, [['payable', 'CREDIT', 70], ['cash', 'DEBIT', 70]])
  assert.equal(f.journals[2]!.originalId, body.paymentId)
  assert.deepEqual(await f.call('removal', body), removed)
  await assert.rejects(f.call('remove-twice', body), /No active payment/)
  await f.call('repay', { amount: 70, paymentDate: '2025-01-07' })
  assert.equal(f.expense.status, 'Paid')
  assert.equal(f.expense.total_amount, 100)
})

test('Expense rejects foreign branches, wrong accounts and locked dates and rolls back a failed posting', async () => {
  const f = expenseFixture()
  await assert.rejects(f.call('foreign', { amount: 10 }, { companyId: 'company-b', allowed: true }), /Expense not found/)
  await assert.rejects(f.call('no-access', { amount: 10 }, { companyId: 'company-a', allowed: false }), /forbidden/)
  f.configure(false)
  await assert.rejects(f.call('before-migration', { amount: 10 }), /not been configured/)
  f.configure(true)
  await assert.rejects(f.call('wrong-account', { amount: 10, paymentMethod: 'Bank' }), /matching the payment method/)
  f.lock(true)
  await assert.rejects(f.call('locked', { amount: 10 }), /locked/)
  f.lock(false)
  f.rejectPosting()
  await assert.rejects(f.call('failure', { amount: 100 }), /Journal lines failed/)
  assert.equal(f.expense.status, 'Pending')
  assert.equal(f.journals.length, 0)
  assert.equal(f.payments.length, 0)
})

function ecommerceFixture() {
  const accounts = Object.fromEntries(['receivable', 'bank', 'cash', 'codClearing', 'gatewayClearing',
    'shippingExpense', 'sales', 'outputTax', 'inputTax', 'refundPayable', 'expensePayable'].map(role => [role, role]))
  const order = { id: 'order', bill_id: 'bill', checkout_id: 'checkout', status: 'DELIVERED', payment_status: 'PENDING' }
  const parties = { client: { id: 'client' }, ecommerceOrder: { id: order.id } }
  const sources = new Map<string, any>()
  const balances: Record<string, number> = { receivable: 100, refundPayable: -20, expensePayable: -10 }
  const statuses = { bills: 'PENDING', ecomm_orders: 'PENDING', ecomm_checkouts: 'PENDING' }
  const sale = { accounts, signature: { metadata: { parties } } }
  const db = {
    async $queryRawUnsafe(sql: string, ...args: any[]) {
      if (sql.includes('set_config')) return []
      if (sql.includes('strpos(pg_get_functiondef')) return [{ ready: true }]
      if (sql.includes('SELECT * FROM ecomm_orders')) return args[0] === order.id && args[1] === 'branch' ? [{ ...order }] : []
      if (sql.includes('accountant_v2_sync_ecommerce')) {
        if (order.payment_status === 'PAID') assert.ok(sources.has('ecommerce-collection:order'))
        return []
      }
      if (sql.includes('FROM accountant_v2_erp_sources') && sql.includes('source_key=$2')) {
        if (args[0] !== 'branch') return []
        if (args[1] === 'ecommerce-sale:order') return [sale]
        return sources.has(args[1]) ? [sources.get(args[1])] : []
      }
      if (sql.includes('GROUP BY l.account_id')) return Object.entries(balances).map(([account_id, balance]) => ({ account_id, balance }))
      if (sql.includes("source_key LIKE 'ecommerce-event:%'")) return [...sources.values()].filter(row => row.source_key.startsWith('ecommerce-event:'))
      if (sql.includes('SELECT max(j.journal_date)')) return []
      if (sql.includes('accountant_v2_post_ecommerce')) {
        const empty = sql.includes("'[]'::jsonb")
        const lines: { amount: number; role: string }[] = empty ? [] : JSON.parse(args[3])
        const accounts = JSON.parse(args[empty ? 3 : 4])
        const metadata = JSON.parse(args[empty ? 4 : 5])
        assert.equal(lines.reduce((sum, leg) => sum + Math.round(leg.amount * 100), 0), 0)
        for (const line of lines) {
          const id = accounts[line.role]
          balances[id] = (balances[id] || 0) + line.amount
        }
        sources.set(args[1], { source_key: args[1], journal_id: empty ? null : randomUUID(), signature: { accounts, lines, metadata } })
        return []
      }
      throw Error('Unhandled Ecommerce query: ' + sql)
    },
    async $executeRawUnsafe(sql: string, ...args: any[]) {
      if (sql.startsWith('DELETE FROM accountant_v2_erp_sources')) {
        assert.equal(args[0], 'branch')
        if (!sources.get(args[1])?.journal_id) sources.delete(args[1])
        return 1
      }
      const table = sql.match(/^UPDATE (\w+) SET payment_status='(\w+)'/)
      if (!table) throw Error('Unhandled Ecommerce write: ' + sql)
      assert.equal(args[1], 'branch')
      statuses[table[1] as keyof typeof statuses] = table[2]!
      if (table[1] === 'ecomm_orders') order.payment_status = table[2]!
      return 1
    },
  }
  const post = async (action: string, fields: Record<string, unknown> = {}, companyId = 'branch') => {
    const user = { companyId, userId: 'accountant', role: 'manager' }
    const requestId = fields.requestId || randomUUID()
    let result: any
    await accountantContext.run({ ...user, db }, () => ecommerceAccountingRouter.dispatch('POST', '/orders/order/events',
      { user, body: { action, date: '2025-01-10', reference: action, requestId, ...fields }, params: {}, query: {} },
      { json: value => { result = value }, status() { return this } }))
    return { key: 'ecommerce-event:' + requestId, result }
  }
  return { post, sources, order, statuses, balances }
}

test('Ecommerce partial receipts, additional charges and receipt reversals drive the order, bill and checkout together', async () => {
  const f = ecommerceFixture()
  await f.post('RECEIPT', { amount: 40, funding: 'codClearing' })
  assert.equal(f.order.payment_status, 'PENDING')
  assert.equal(f.balances.receivable, 60)
  await assert.rejects(f.post('RECEIPT', { amount: 61 }), /exceeds/)
  const payment = await f.post('RECEIPT', { amount: 60, funding: 'codClearing' })
  assert.ok(Object.values(f.statuses).every(status => status === 'PAID'))
  assert.equal(f.balances.receivable, 0)
  assert.equal(f.sources.get('ecommerce-collection:order').journal_id, null)
  const removal = { receiptKey: payment.key, requestId: randomUUID() }
  const reverse = await f.post('RECEIPT_REVERSAL', removal)
  await f.post('RECEIPT_REVERSAL', removal)
  assert.equal(f.sources.get(reverse.key).signature.metadata.receiptAmount, -60)
  assert.ok(f.sources.get(payment.key).journal_id)
  assert.ok(Object.values(f.statuses).every(status => status === 'PENDING'))
  assert.equal(f.balances.receivable, 60)
  assert.equal(f.balances.codClearing, 40)
  await assert.rejects(f.post('RECEIPT_REVERSAL', { receiptKey: payment.key }), /active payment/)
  await f.post('RECEIPT', { amount: 60, funding: 'cash' })
  assert.equal(f.order.payment_status, 'PAID')
  await f.post('CHARGE', { amount: 8, category: 'sales' })
  assert.equal(f.balances.receivable, 8)
  assert.ok(Object.values(f.statuses).every(status => status === 'PENDING'))
  await assert.rejects(f.post('RECEIPT', { amount: 8 }, 'foreign'), /Order not found/)
})

test('Ecommerce reinstates refund, supplier cost and remittance balances with separate reversal journals', async () => {
  const f = ecommerceFixture()
  const refund = await f.post('REFUND', { amount: 20, funding: 'bank' })
  const cost = await f.post('COST_PAYMENT', { amount: 10, funding: 'cash' })
  assert.equal(f.balances.refundPayable, 0)
  assert.equal(f.balances.expensePayable, 0)
  await f.post('PAYMENT_REVERSAL', { receiptKey: refund.key })
  await f.post('PAYMENT_REVERSAL', { receiptKey: cost.key })
  assert.equal(f.balances.refundPayable, -20)
  assert.equal(f.balances.expensePayable, -10)
  const receipt = await f.post('RECEIPT', { amount: 100, funding: 'codClearing' })
  const settlement = await f.post('SETTLEMENT', { amount: 100, fee: 10, tax: 2, funding: 'codClearing' })
  assert.equal(f.balances.codClearing, 0)
  await assert.rejects(f.post('RECEIPT_REVERSAL', { receiptKey: receipt.key }), /already been settled/)
  await f.post('PAYMENT_REVERSAL', { receiptKey: settlement.key })
  assert.equal(f.balances.codClearing, 100)
  assert.equal(f.balances.shippingExpense, 0)
  assert.equal(f.balances.inputTax, 0)
})
