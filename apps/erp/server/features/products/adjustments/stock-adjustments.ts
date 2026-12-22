import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import type { Pool, PoolClient } from 'pg'
import { z } from 'zod'
import { setStockMovementContext } from '../../../../../../server/utils/stock-movement-context'

const maxQuantity = 2_147_483_647
const minQuantity = -2_147_483_648
const wholeQuantity = z.number().int().min(minQuantity).max(maxQuantity)

export const stockAdjustmentInput = z.object({
  requestKey: z.string().uuid(),
  itemId: z.string().trim().min(1).max(128),
  delta: wholeQuantity.min(-maxQuantity).refine(value => value !== 0),
  expectedQty: wholeQuantity,
  reason: z.string().trim().min(1).max(250),
})

export const adjustmentColumns = `id, item_id AS "itemId", delta, reason, before_qty AS "beforeQty",
  after_qty AS "afterQty", item_snapshot AS item, created_at AS "createdAt"`

export const adjustmentItemQuery = `SELECT i.id, i.barcode, i.size, COALESCE(i.qty, 0) AS qty,
  p.name AS "productName", v.name AS "variantName"
  FROM items i
  JOIN variants v ON v.id = i.variant_id AND v.company_id = i.company_id
  JOIN products p ON p.id = v.product_id AND p.company_id = i.company_id`

export async function stockAdjustmentsReady(db: Pool) {
  const { rows } = await db.query(`SELECT to_regclass('public.stock_adjustments') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'items' AND column_name = 'adjusted_qty') AS ready`)
  if (!rows[0]?.ready) {
    throw createError({ statusCode: 503, statusMessage: 'Stock Adjustment is awaiting database setup.' })
  }
}

export async function applyStockAdjustment(
  db: PoolClient, companyId: string, actorId: string, input: z.infer<typeof stockAdjustmentInput>,
) {
  const { requestKey, itemId, delta, expectedQty, reason } = input
  // Serialize the same request key before checking its receipt. A network retry
  // gets the committed result even if sales have since changed the item again.
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [`stock-adjustment:${companyId}`, requestKey])
  const { rows: [previous] } = await db.query(`SELECT ${adjustmentColumns}, created_by AS "createdBy"
    FROM stock_adjustments WHERE company_id = $1 AND request_key = $2`, [companyId, requestKey])
  if (previous) {
    const { createdBy, ...receipt } = previous
    if (createdBy === actorId && receipt.itemId === itemId && receipt.delta === delta
      && receipt.beforeQty === expectedQty && receipt.reason === reason) return receipt
    throw createError({ statusCode: 409, statusMessage: 'This adjustment request was already used.' })
  }

  const { rows: [item] } = await db.query(`${adjustmentItemQuery}
    WHERE i.company_id = $1 AND i.id = $2 FOR UPDATE OF i`, [companyId, itemId])
  if (!item) throw createError({ statusCode: 404, statusMessage: 'Item not found in this company.' })
  if (item.qty !== expectedQty) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Available quantity changed. Review the new quantity before saving.',
      data: { currentQty: item.qty },
    })
  }
  const afterQty = item.qty + delta
  if (delta < 0 && afterQty < 0) {
    throw createError({ statusCode: 400, statusMessage: 'Decrease cannot exceed the available quantity.' })
  }
  if (afterQty > maxQuantity) throw createError({ statusCode: 400, statusMessage: 'The new quantity is too large.' })

  const adjustmentId = randomUUID()
  await setStockMovementContext(db, { kind: 'adjustment', id: adjustmentId, actorId, reason })
  const updated = await db.query(`UPDATE items
    SET qty = $4, adjusted_qty = adjusted_qty + $3, updated_at = now()
    WHERE company_id = $1 AND id = $2 AND adjusted_qty::bigint + $3::integer BETWEEN $5 AND $6`,
  [companyId, itemId, delta, afterQty, minQuantity, maxQuantity])
  if (updated.rowCount !== 1) {
    throw createError({ statusCode: 400, statusMessage: 'The net adjustment is outside the supported quantity range.' })
  }
  const { rows: [receipt] } = await db.query(`INSERT INTO stock_adjustments
    (id, company_id, request_key, created_by, item_id, delta, reason, before_qty, after_qty, item_snapshot)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb) RETURNING ${adjustmentColumns}`,
  [adjustmentId, companyId, requestKey, actorId, itemId, delta, reason, expectedQty, afterQty, JSON.stringify(item)])
  return receipt
}
