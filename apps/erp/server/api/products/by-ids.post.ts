import { filterErpCompanies } from '~/apps/erp/server/features/erp/billing/sales-access'
import { afterSalesAvailable } from '../../features/after-sales/shared/after-sales-lifecycle'
import { defineEventHandler, readBody, createError } from 'h3'
import { pool } from '~/server/db'
import { getReadCompanyIds } from '~/server/utils/organizationReadScope'

// Raw-SQL replacement for useFindManyProduct(draftProductsQuery) on add.vue —
// returns the draft product rows (by id, company-scoped) with brand/category/
// subcategory + variants + items, in the camelCase shape the table/barcode code expects.
export default defineEventHandler(async (event) => {
  const companyIds = await filterErpCompanies(event, await getReadCompanyIds(event), 'viewProducts')

  const { ids = [] } = (await readBody(event)) || {}
  if (!Array.isArray(ids) || !ids.length) return []

  const client = await pool.connect()
  try {
    const prodRes = await client.query(
      `SELECT p.id, COALESCE((to_jsonb(p)->>'is_service_product')::boolean,false) AS is_service_product, p.product_no, p.name, p.description, p.status, p.brand_id, p.category_id, p.subcategory_id,
              p.purchaseorder_id, p.company_id,
              c.name AS category_name, c.target_audience AS category_target_audience,
              b.name AS brand_name, s.name AS subcategory_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN brands b ON b.id = p.brand_id
       LEFT JOIN subcategories s ON s.id = p.subcategory_id
       WHERE p.id = ANY($1::text[]) AND p.company_id = ANY($2::text[])
       ORDER BY p.created_at ASC`,
      [ids, companyIds],
    )
    const productIds = prodRes.rows.map((p) => p.id)

    const variantsByProduct = new Map<string, any[]>()
    const itemsByVariant = new Map<string, any[]>()
    if (productIds.length) {
      const vRes = await client.query(
        `SELECT id, variant_no, name, code, unit, s_price, p_price, d_price, discount, images, size_label, product_id
         FROM variants WHERE product_id = ANY($1::text[]) ORDER BY created_at ASC`,
        [productIds],
      )
      const variantIds = vRes.rows.map((v) => v.id)
      for (const v of vRes.rows) {
        const list = variantsByProduct.get(v.product_id) || []
        list.push(v)
        variantsByProduct.set(v.product_id, list)
      }
      if (variantIds.length) {
        const iRes = await client.query(
          `SELECT id, barcode, size, qty, initial_qty, variant_id
           FROM items WHERE variant_id = ANY($1::text[]) ORDER BY created_at ASC`,
          [variantIds],
        )
        for (const it of iRes.rows) {
          const list = itemsByVariant.get(it.variant_id) || []
          list.push({ id: it.id, barcode: it.barcode, size: it.size, qty: it.qty, initialQty: it.initial_qty })
          itemsByVariant.set(it.variant_id, list)
        }
      }
    }

    const serviceLinks = await afterSalesAvailable(client) ? (await client.query('SELECT product_id,configuration_id FROM product_service_links WHERE product_id=ANY($1::text[]) AND company_id=ANY($2::text[])', [productIds,companyIds])).rows : []
    return prodRes.rows.map((p) => ({
      id: p.id,
      productNo: p.product_no,
      isServiceProduct: p.is_service_product ?? false,
      serviceConfigurationIds:serviceLinks.filter((l:any)=>l.product_id===p.id).map((l:any)=>l.configuration_id),
      name: p.name,
      description: p.description,
      status: p.status,
      brandId: p.brand_id,
      categoryId: p.category_id,
      subcategoryId: p.subcategory_id,
      purchaseorderId: p.purchaseorder_id,
      companyId: p.company_id,
      category: p.category_id ? { id: p.category_id, name: p.category_name, targetAudience: p.category_target_audience } : null,
      brand: p.brand_id ? { id: p.brand_id, name: p.brand_name } : null,
      subcategory: p.subcategory_id ? { id: p.subcategory_id, name: p.subcategory_name } : null,
      variants: (variantsByProduct.get(p.id) || []).map((v) => ({
        id: v.id, variantNo: v.variant_no, name: v.name, code: v.code, unit: v.unit,
        sprice: v.s_price, pprice: v.p_price, dprice: v.d_price, discount: v.discount,
        images: v.images || [], sizeLabel: v.size_label || 'Size',
        items: itemsByVariant.get(v.id) || [],
      })),
    }))
  } finally {
    client.release()
  }
})
