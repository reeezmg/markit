import { assertSalesActions, readSalesGrants } from '~/apps/erp/server/features/erp/billing/sales-access'
import { stockMovementLabels } from '~/apps/erp/features/products/index/utils/stock-movement-types'
import { createError, defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { pool } from '~/server/db'
import { getAuthorizedCompanyIds, getReadCompanyId } from '~/server/utils/organizationReadScope'
import { z } from 'zod'

const filterText = z.string().trim().min(1).max(128).optional()
const date = z.string().date().refine(value => !value.startsWith('0000-')).optional()
const input = z.object({
  productId: z.string().trim().min(1).max(128), branch: filterText,
  variant: filterText, item: filterText, variantId: filterText, itemId: filterText,
  kind: filterText.refine(value => !value || Object.hasOwn(stockMovementLabels, value)),
  from: date, to: date,
  page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(100000)).default('1'),
}).refine(value => !value.from || !value.to || value.from <= value.to)

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const owner = await getReadCompanyId(event, typeof query.companyId === 'string' ? query.companyId : undefined)
  const parsed = input.safeParse(query)
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid stock history filters.' })
  const filters = parsed.data
  const authorized = await getAuthorizedCompanyIds(event)
  const grants = await readSalesGrants(event, authorized)
  assertSalesActions(grants.get(owner), 'viewProducts', 'viewStock')
  const allowed = authorized.filter(id => {
    const actions = grants.get(id)?.actions
    return actions?.includes('viewProducts') && actions.includes('viewStock')
  })
  const adjustmentNotes = allowed.filter(id => grants.get(id)?.actions.includes('viewStockAdjustments'))
  const transferNotes = allowed.filter(id => grants.get(id)?.actions.includes('viewStockTransfers'))

  const { rows: [source] } = await pool.query(`SELECT id FROM products WHERE id=$1 AND company_id=$2`, [filters.productId, owner])
  if (!source) throw createError({ statusCode: 404, statusMessage: 'Product not found in this branch.' })
  const { rows: [ready] } = await pool.query(`SELECT to_regclass('public.item_stock_movements') IS NOT NULL AS available,
    to_regclass('public.stock_transfer_catalog_links') IS NOT NULL AS lineage`)
  if (!ready?.available) throw createError({ statusCode: 503, statusMessage: 'Stock history is awaiting database setup.' })
  setResponseHeader(event, 'Cache-Control', 'private, no-store')

  const family = [{ company_id: owner, product_id: filters.productId }]
  const variantIds = filters.variantId ? [filters.variantId] : null
  const itemIds = filters.itemId ? [filters.itemId] : null
  if (ready.lineage) {
    const { rows } = await pool.query(`SELECT copy.kind, copy.company_id, copy.record_id
      FROM stock_transfer_catalog_links root JOIN stock_transfer_catalog_links copy
        ON copy.head_office_id=root.head_office_id AND copy.kind=root.kind AND copy.family_id=root.family_id
      WHERE root.company_id=$1 AND ((root.kind='Product' AND root.record_id=$2)
        OR (root.kind='Variant' AND root.record_id=$4) OR (root.kind='Item' AND root.record_id=$5))
        AND copy.company_id<>$1 AND copy.company_id=ANY($3::text[])`,
    [owner, filters.productId, allowed, filters.variantId ?? null, filters.itemId ?? null])
    for (const copy of rows) {
      if (copy.kind === 'Product') family.push({ company_id: copy.company_id, product_id: copy.record_id })
      if (copy.kind === 'Variant') variantIds?.push(copy.record_id)
      if (copy.kind === 'Item') itemIds?.push(copy.record_id)
    }
  }
  const { rows: branches } = await pool.query(`SELECT id,name FROM companies WHERE id=ANY($1::text[]) ORDER BY name,id`,
    [[...new Set(family.map(record => record.company_id))]])
  if (filters.branch && !branches.some(branch => branch.id === filters.branch)) {
    throw createError({ statusCode: 403, statusMessage: 'Stock history is unavailable for that branch.' })
  }

  const pageSize = 20
  const { rows: [result] } = await pool.query(`WITH product_family AS (
      SELECT DISTINCT company_id,product_id FROM jsonb_to_recordset($1::jsonb) AS f(company_id text,product_id text)
    ), matched AS (
      SELECT m.* FROM item_stock_movements m JOIN product_family f USING (company_id,product_id)
      WHERE ($2::text IS NULL OR m.company_id=$2)
        AND ($3::text IS NULL OR strpos(lower(m.variant_name),lower($3))>0)
        AND ($4::text IS NULL OR m.barcode=$4)
        AND ($5::text[] IS NULL OR m.variant_id=ANY($5))
        AND ($6::text[] IS NULL OR m.item_id=ANY($6))
        AND ($7::text IS NULL OR m.kind=$7)
        AND ($8::date IS NULL OR m.created_at>=($8::date::timestamp AT TIME ZONE 'Asia/Kolkata'))
        AND ($9::date IS NULL OR m.created_at<(($9::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata'))
    ) SELECT (SELECT count(*)::int FROM matched) AS total, COALESCE((
      SELECT jsonb_agg(to_jsonb(entry) ORDER BY entry."changedAt" DESC, entry.id DESC)
      FROM (
        SELECT m.id,m.created_at AS "changedAt",c.name AS "companyName",m.variant_name AS "variantName",
          m.barcode,m.size,m.kind,NULLIF(m.source_id,'') AS "sourceId",m.source_reference AS "sourceReference",
          member.name AS "actorName",
          CASE WHEN (m.kind='adjustment' AND m.company_id=ANY($12::text[]))
                 OR (m.kind IN ('transfer_in','transfer_out') AND m.company_id=ANY($13::text[]))
            THEN m.reason END AS reason,
          m.before_qty AS "beforeQty",m.after_qty AS "afterQty"
        FROM matched m JOIN companies c ON c.id=m.company_id
        LEFT JOIN company_users member ON member.company_id=m.company_id AND member.user_id=m.actor_id
        ORDER BY m.created_at DESC,m.id DESC LIMIT $10 OFFSET $11
      ) entry
    ),'[]') AS rows`, [JSON.stringify(family), filters.branch ?? null, filters.variant ?? null, filters.item ?? null,
    variantIds, itemIds, filters.kind ?? null, filters.from ?? null, filters.to ?? null,
    pageSize, (filters.page - 1) * pageSize, adjustmentNotes, transferNotes])
  return { rows: result.rows, total: result.total, pageSize, branches }
})
