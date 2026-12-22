import { filterErpCompanies } from '~/apps/erp/server/features/erp/billing/sales-access'
import { afterSalesAvailable } from '../../features/after-sales/shared/after-sales-lifecycle'
import { defineEventHandler, getRouterParam, createError } from 'h3'
import { pool } from '~/server/db'
import { getAuthorizedCompanyIds } from '~/server/utils/organizationReadScope'

// Raw-SQL replacement for useFindUniqueProduct on the edit page.
// Returns the product with brand/category/subcategory + variants + items,
// mapped to the camelCase shape the page expects from ZenStack.
export default defineEventHandler(async (event) => {
  const companyIds = await filterErpCompanies(event, await getAuthorizedCompanyIds(event), 'viewProducts')

  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing product id' })

  const client = await pool.connect()
  try {
    const productRes = await client.query(
      `SELECT p.id, p.product_no, p.company_id, p.updated_at, p.name, p.description, p.status,
              p.category_id, p.subcategory_id, p.brand_id, p.collection_id, p.custom_fields, COALESCE((to_jsonb(p)->>'is_service_product')::boolean,false) AS is_service_product,
              p.dimension_id,
              c.name AS category_name, c.target_audience AS category_target_audience,
              b.name AS brand_name,
              s.name AS subcategory_name,
              col.name AS collection_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       LEFT JOIN brands b ON b.id = p.brand_id
       LEFT JOIN subcategories s ON s.id = p.subcategory_id
       LEFT JOIN collections col ON col.id = p.collection_id
       WHERE p.id = $1 AND p.company_id = ANY($2::text[])`,
      [id, companyIds],
    )
    if (!productRes.rowCount) throw createError({ statusCode: 404, statusMessage: 'Product not found' })
    const p = productRes.rows[0]

    const variantsRes = await client.query(
      `SELECT id, variant_no, name, code, unit, s_price, p_price, d_price, discount, weight, images, custom_fields, size_label
       FROM variants WHERE product_id = $1 ORDER BY created_at ASC`,
      [id],
    )
    const variantIds = variantsRes.rows.map((v) => v.id)

    const itemsByVariant = new Map<string, any[]>()
    if (variantIds.length) {
      const itemsRes = await client.query(
        `SELECT id, barcode, size, qty, initial_qty, sold_qty, dimension_id, variant_id
         FROM items WHERE variant_id = ANY($1::text[]) ORDER BY created_at ASC`,
        [variantIds],
      )
      for (const it of itemsRes.rows) {
        const list = itemsByVariant.get(it.variant_id) || []
        list.push({ id: it.id, barcode: it.barcode, size: it.size, qty: it.qty, initialQty: it.initial_qty, soldQty: it.sold_qty, dimensionId: it.dimension_id })
        itemsByVariant.set(it.variant_id, list)
      }
    }

    return {
      id: p.id,
      productNo: p.product_no,
      companyId: p.company_id,
      updatedAt: p.updated_at,
      name: p.name,
      description: p.description,
      status: p.status,
      categoryId: p.category_id,
      subcategoryId: p.subcategory_id,
      brandId: p.brand_id,
      collectionId: p.collection_id,
      serviceConfigurationIds: await afterSalesAvailable(client) ? (await client.query('SELECT configuration_id FROM product_service_links WHERE product_id=$1 AND company_id=$2', [p.id,p.company_id])).rows.map((r:any)=>r.configuration_id) : [],
      customFields: p.custom_fields || {},
      isServiceProduct: p.is_service_product ?? false,
      dimensionId: p.dimension_id,
      category: p.category_id ? { id: p.category_id, name: p.category_name, targetAudience: p.category_target_audience } : null,
      brand: p.brand_id ? { id: p.brand_id, name: p.brand_name } : null,
      subcategory: p.subcategory_id ? { id: p.subcategory_id, name: p.subcategory_name } : null,
      collection: p.collection_id ? { id: p.collection_id, name: p.collection_name } : null,
      variants: variantsRes.rows.map((v) => ({
        id: v.id, variantNo: v.variant_no,
        name: v.name,
        code: v.code,
        unit: v.unit,
        sprice: v.s_price,
        pprice: v.p_price,
        dprice: v.d_price,
        discount: v.discount,
        weight: v.weight,
        images: v.images || [],
        sizeLabel: v.size_label || 'Size',
        customFields: v.custom_fields || {},
        items: itemsByVariant.get(v.id) || [],
      })),
    }
  } finally {
    client.release()
  }
})
