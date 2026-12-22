import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { PoolClient } from 'pg'
import { applyStockAdjustment, stockAdjustmentInput } from '../apps/erp/server/features/products/adjustments/stock-adjustments'
import { legacySalesAccess } from '../apps/erp/features/erp/shared/utils/sales-access'
import { prepareItemStockWrite } from '../server/utils/item-stock-write'

function fixture() {
  const item = { id: 'medium', qty: 8, adjustedQty: 0 }
  const receipts = new Map<string, Record<string, unknown>>()
  let movement: { kind: string; id: string; actorId: string; reason: string }
  const db = {
    async query(sql: string, args: any[]) {
      if (sql.includes('pg_advisory_xact_lock')) return { rows: [] }
      if (sql.includes("set_config('markit.stock_movement'")) {
        movement = JSON.parse(args[0])
        return { rows: [] }
      }
      if (sql.includes('FROM stock_adjustments')) {
        return { rows: [receipts.get(args.join(':'))].filter(Boolean) }
      }
      if (sql.includes('FOR UPDATE OF i')) {
        return { rows: args[0] === 'branch' && args[1] === item.id ? [{ ...item }] : [] }
      }
      if (sql.startsWith('UPDATE items')) {
        item.adjustedQty += args[2]
        item.qty = args[3]
        return { rowCount: 1 }
      }
      if (sql.startsWith('INSERT INTO stock_adjustments')) {
        const [id, company, key, createdBy, itemId, delta, reason, beforeQty, afterQty, snapshot] = args
        assert.deepEqual(movement, { kind: 'adjustment', id, actorId: createdBy, reason })
        const receipt = { id, itemId, delta, reason, beforeQty, afterQty, item: JSON.parse(snapshot) }
        receipts.set(`${company}:${key}`, { ...receipt, createdBy })
        return { rows: [receipt] }
      }
      throw new Error(`Unexpected query: ${sql}`)
    },
  } as unknown as PoolClient
  return { item, receipts, apply: (input: ReturnType<typeof adjustment>, companyId = 'branch') =>
    applyStockAdjustment(db, companyId, 'admin', input) }
}

function adjustment(delta: number, expectedQty = 8) {
  return { requestKey: randomUUID(), itemId: 'medium', delta, expectedQty, reason: 'Physical count' }
}

test('signed adjustments change the product total and a repeat returns the same receipt', async () => {
  const { item, receipts, apply } = fixture()
  const decrease = adjustment(-3)
  const receipt = await apply(decrease)
  assert.equal(receipt.beforeQty, 8)
  assert.equal(receipt.afterQty, 5)
  assert.equal(12 + item.qty, 17)
  assert.deepEqual(await apply(decrease), receipt)
  assert.equal(receipts.size, 1)
  await assert.rejects(apply({ ...decrease, reason: 'Different reason' }), { statusCode: 409 })
  await apply(adjustment(2, 5))
  assert.equal(12 + item.qty, 19)
  assert.equal(item.adjustedQty, -1)
})

test('insufficient, stale and out-of-company adjustments leave stock and history alone', async () => {
  const { item, receipts, apply } = fixture()
  await assert.rejects(apply(adjustment(-9)), { statusCode: 400 })
  await assert.rejects(apply(adjustment(1, 7)), { statusCode: 409, data: { currentQty: 8 } })
  await assert.rejects(apply(adjustment(1), 'other'), { statusCode: 404 })
  assert.equal(item.qty, 8)
  assert.equal(receipts.size, 0)
})

test('stock adjustment defaults to administrators and requires a whole nonzero delta and a reason', () => {
  assert.equal(legacySalesAccess('user').actions.includes('recordStockAdjustments'), false)
  assert.equal(legacySalesAccess('admin').actions.includes('recordStockAdjustments'), true)
  assert.throws(() => prepareItemStockWrite({ adjustedQty: 1 }, false), { statusCode: 409 })
  for (const input of [adjustment(0), adjustment(2.5), { ...adjustment(1), reason: ' ' }]) {
    assert.equal(stockAdjustmentInput.safeParse(input).success, false)
  }
})
