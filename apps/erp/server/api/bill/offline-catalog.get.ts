import { createError, getQuery, setResponseHeader } from 'h3'
import { pool } from '~/server/db'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope'
import { requireSalesAction } from '../../features/erp/billing/sales-access'

export default defineEventHandler(async (event) => {
  const { data: session } = await useCompanyRequestSession(event)
  await requireSalesAction(event, session.companyId, 'payNow')
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const requested = getQuery(event).itemIds
  const itemIds = typeof requested === 'string' ? [...new Set(requested.split(','))] : null
  if (requested !== undefined && (!itemIds || itemIds.length > 200 || itemIds.some(id => !/^[\w-]{1,80}$/.test(id)))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid billing item IDs' })
  }
  if (itemIds) {
    const { rows } = await pool.query(`
      SELECT i.id, v.s_price AS price, v.d_price AS "discountPrice"
      FROM items i
      JOIN variants v ON v.id = i.variant_id AND v.company_id = i.company_id
      JOIN products p ON p.id = v.product_id AND p.company_id = i.company_id
      WHERE i.company_id = $1 AND i.id = ANY($2::text[]) AND v.status AND p.status
    `, [session.companyId, itemIds])
    return { items: rows }
  }

  const { rows } = await pool.query(`
    SELECT i.id, i.barcode, i.size, i.qty, v.id AS "variantId", v.name AS "variantName",
      v.unit, v.s_price AS price, v.d_price AS "discountPrice", v.tax,
      CASE WHEN $2::boolean THEN v.p_price ELSE NULL END AS cost,
      p.name AS "productName", c.id AS "categoryId", c.name AS "categoryName",
      sc.name AS "subcategoryName",
      json_build_object(
        'type', CASE WHEN sc.fixed_tax IS NOT NULL OR sc.tax_below_threshold IS NOT NULL THEN sc.tax_type ELSE c.tax_type END,
        'fixed', CASE WHEN sc.fixed_tax IS NOT NULL OR sc.tax_below_threshold IS NOT NULL THEN sc.fixed_tax ELSE c.fixed_tax END,
        'threshold', CASE WHEN sc.fixed_tax IS NOT NULL OR sc.tax_below_threshold IS NOT NULL THEN sc.threshold_amount ELSE c.threshold_amount END,
        'below', CASE WHEN sc.fixed_tax IS NOT NULL OR sc.tax_below_threshold IS NOT NULL THEN sc.tax_below_threshold ELSE c.tax_below_threshold END,
        'above', CASE WHEN sc.fixed_tax IS NOT NULL OR sc.tax_below_threshold IS NOT NULL THEN sc.tax_above_threshold ELSE c.tax_above_threshold END
      ) AS "taxRule"
    FROM items i
    JOIN variants v ON v.id = i.variant_id AND v.company_id = i.company_id
    JOIN products p ON p.id = v.product_id AND p.company_id = i.company_id
    JOIN categories c ON c.id = p.category_id AND c.company_id = i.company_id
    LEFT JOIN subcategories sc ON sc.id = p.subcategory_id AND sc.company_id = i.company_id
    WHERE i.company_id = $1 AND i.qty > 0 AND btrim(i.barcode) <> ''
      AND v.status AND p.status AND c.status
    ORDER BY i.id
  `, [session.companyId, session.role === 'admin' && !!session.isCostIncluded])

  return {
    companyId: session.companyId,
    companyName: session.companyName,
    userId: session.id,
    currency: session.currency,
    isTaxIncluded: session.isTaxIncluded,
    items: rows,
  }
})
