import { assertSalesActions, requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { saveProductServiceFlag } from '../../features/after-sales/shared/after-sales-catalog'
import { saveProductServiceLinks } from '../../features/after-sales/shared/after-sales'
import { lockCompanyRequest } from '~/server/utils/lockCompanyRequest';
import { setStockMovementContext } from '~/server/utils/stock-movement-context'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import crypto from 'crypto'
import { defineEventHandler, readBody, createError } from 'h3'
import { pool } from '~/server/db'
import { cleanupMediaKeys } from '~/server/utils/mediaCleanup'
import { recalculatePurchaseOrderTotals } from '~/apps/erp/server/features/distributor/shared/purchase-order-totals'
import { authorizeRentalCatalogSave, checkRentalCatalogEdit, saveRentalCatalogRequest, updateRentalCatalogPiece } from '~/apps/rentals/server/features/rental-catalog-save'

// Raw-SQL replacement for the nested useUpdateProduct (upsert + deleteMany) used
// by the product edit page. One transaction: update product, prune removed
// variants/items, upsert the rest. New items get barcodes from the set_item_barcode
// BEFORE INSERT trigger; existing items keep theirs (ON CONFLICT DO UPDATE).
export default defineEventHandler(async (event) => {
  const session = await useCompanyRequestSession(event)
  const companyId = session.data?.companyId
  if (!companyId) throw createError({ statusCode: 401, statusMessage: 'No company in session' })
  const grant = await requireSalesAction(event, companyId, 'viewProducts', 'editProducts')

  const body = await readBody(event)
  const {
    productId, product = {}, variants = [], categoryTax = null, updateImages = false,
    syncPurchaseOrder = false, updateInitialQty = false,
  } = body || {}
  if (syncPurchaseOrder) assertSalesActions(grant, 'viewPurchaseOrders', 'editPurchaseOrders')
  if (!productId) throw createError({ statusCode: 400, statusMessage: 'Missing productId' })
  const rental = body?.rental != null
  if (rental) authorizeRentalCatalogSave(event, grant)

  if (updateInitialQty || variants.some((variant: any) => variant.items?.some((item: any) => item.updateInitialQty))) {
    assertSalesActions(grant, 'adjustStock')
  }

  // products.dimension_id / items.dimension_id are only written when the caller
  // sends them — older callers that omit the key keep whatever is stored.
  const hasProductDimension = product.dimensionId !== undefined
  const hasItemDimension = variants.some((v: any) => (v.items || []).some((it: any) => it.dimensionId !== undefined))

  const TRANSIENT_ERROR_CODES = ['40001', '40P01', '53300', '57P01', '55006', '08006', '08003', 'P1001']

  // Custom field values (Settings → Products) are a { key: value } map stored in
  // the jsonb custom_fields column. `undefined` means "caller didn't send them"
  // → keep whatever is already stored.
  function customFieldsJson(value: any) {
    if (value === undefined || value === null) return null
    return JSON.stringify(typeof value === 'object' && !Array.isArray(value) ? value : {})
  }

  function taxFor(sprice: number) {
    if (!categoryTax) return 0
    if (categoryTax.taxType === 'FIXED') return categoryTax.fixedTax || 0
    if (categoryTax.taxType === 'VARIABLE') {
      const threshold = categoryTax.thresholdAmount || 0
      return (sprice || 0) > threshold ? (categoryTax.taxAboveThreshold || 0) : (categoryTax.taxBelowThreshold || 0)
    }
    return 0
  }

  async function logError(error: any) {
    const client = await pool.connect()
    try {
      await client.query(
        `INSERT INTO save_error_requests (id, created_at, company_id, request_data, error_message)
         VALUES ($1, now(), $2, $3, $4)`,
        [crypto.randomUUID(), companyId, JSON.stringify(body), error.message || 'Unknown error'],
      )
    } catch (e: any) {
      console.error('⚠️ Failed to log error:', e.message)
    } finally {
      client.release()
    }
  }

  // Every R2 key currently attached to this product's variants. Sampled before
  // the write and again after it: whatever disappears — a deleted variant, a
  // replaced or removed photo — is no longer referenced and can leave R2 too.
  const productImageKeys = async (runner: { query: Function }): Promise<string[]> => {
    const res = await runner.query(
      `SELECT COALESCE(array_agg(DISTINCT img), '{}'::text[]) AS keys
         FROM variants v, unnest(v.images) AS img
        WHERE v.product_id = $1 AND v.company_id = $2`,
      [productId, companyId],
    )
    return res.rows[0]?.keys || []
  }

  async function runTransaction() {
    const client = await pool.connect()
    let imageKeysBefore: string[] = []
    try {
      await client.query('BEGIN')
      await setStockMovementContext(client, { actorId: grant.userId })
      await lockCompanyRequest(event, client);

      const persist = async (currency?: string) => {
        const rentalEdit = rental && currency ? await checkRentalCatalogEdit(client, companyId, currency, body) : null
        const purchaseOrderRes = await client.query(
          `SELECT purchaseorder_id FROM products WHERE id = $1 AND company_id = $2`,
          [productId, companyId],
        )
        const purchaseOrderId = purchaseOrderRes.rows[0]?.purchaseorder_id || null
        if (rental && purchaseOrderId) assertSalesActions(grant, 'viewPurchaseOrders', 'editPurchaseOrders')
        imageKeysBefore = await productImageKeys(client)

        // 1) product row (COALESCE keeps existing when a field isn't supplied — mirrors
        //    the page only connecting brand/category/subcategory when chosen)
        const upd = await client.query(
          `UPDATE products SET
             name = $3,
             description = $4,
             status = COALESCE($5, status),
             brand_id = COALESCE($6, brand_id),
             category_id = COALESCE($7, category_id),
             subcategory_id = COALESCE($8, subcategory_id),
             collection_id = COALESCE($9, collection_id),
             custom_fields = COALESCE($10::jsonb, custom_fields),
             dimension_id = CASE WHEN $11::boolean THEN $12::text ELSE dimension_id END,
             updated_at = now()
           WHERE id = $1 AND company_id = $2`,
          [
            productId,
            companyId,
            product.name || '',
            product.description || '',
            typeof product.status === 'boolean' ? product.status : null,
            product.brandId || null,
            product.categoryId || null,
            product.subcategoryId || null,
            product.collectionId || null,
            customFieldsJson(product.customFields),
            hasProductDimension,
            product.dimensionId || null,
          ],
        )
        if (!upd.rowCount) throw new Error('Product not found for this company')

        let returnedVariants: any[] = []
        let returnedItems: any[] = []

        // 2) prune removed variants (cascades their items)
        const keepVariantIds = variants.map((v: any) => v.id).filter(Boolean)
        await client.query(
          `DELETE FROM variants WHERE product_id = $1 AND company_id = $2 AND NOT (id = ANY($3::text[]))`,
          [productId, companyId, keepVariantIds],
        )

        // 3) upsert all variants in ONE multi-row statement
        if (variants.length) {
          const VC = 15 // params per variant row
          const vVals: any[] = []
          const vRows = variants.map((v: any, i: number) => {
            const base = i * VC
            const images = (v.images || [])
              .slice()
              .sort((a: any, b: any) => (a.view === 'front' ? -1 : b.view === 'front' ? 1 : 0))
              .map((f: any) => (typeof f === 'string' ? f : f.uuid))
            vVals.push(
              v.id, v.name || '', v.code || null, v.unit || 'Nos',
              v.sprice || 0, v.pprice || 0, v.dprice || 0, v.discount || 0,
              taxFor(v.sprice), updateImages ? images : [], companyId, productId, v.weight || 0,
              customFieldsJson(v.customFields), v.sizeLabel || 'Size',
            )
            const p = Array.from({ length: VC }, (_, k) => `$${base + k + 1}`)
            // id,name,code,unit,s_price,p_price,d_price,discount,status,tax,images,company_id,product_id,weight,custom_fields,size_label,delivery_type
            return `(${p[0]},${p[1]},${p[2]},${p[3]},${p[4]},${p[5]},${p[6]},${p[7]},true,${p[8]},${p[9]},${p[10]},${p[11]},${p[12]},${p[13]},${p[14]},'trynbuy',now(),now())`
          })
          const updImgParam = `$${variants.length * VC + 1}`
          const variantsRes = await client.query(
            `INSERT INTO variants (
               id, name, code, unit, s_price, p_price, d_price, discount, status, tax,
               images, company_id, product_id, weight, custom_fields, size_label, delivery_type, created_at, updated_at
             ) VALUES ${vRows.join(',')}
             ON CONFLICT (id) DO UPDATE SET
               name = EXCLUDED.name, code = EXCLUDED.code, unit = EXCLUDED.unit,
               s_price = EXCLUDED.s_price, p_price = EXCLUDED.p_price, d_price = EXCLUDED.d_price,
               discount = EXCLUDED.discount, status = true, tax = EXCLUDED.tax, weight = EXCLUDED.weight,
               images = CASE WHEN ${updImgParam}::boolean THEN EXCLUDED.images ELSE variants.images END,
               custom_fields = COALESCE(EXCLUDED.custom_fields, variants.custom_fields),
               size_label = COALESCE(EXCLUDED.size_label, variants.size_label),
               updated_at = now()
             RETURNING id, name, code, unit, s_price, p_price, d_price, discount, weight, images, custom_fields, size_label, product_id`,
            [...vVals, updateImages],
          )
          returnedVariants = variantsRes.rows
        }

        // 4) prune removed items across the kept variants, then upsert all items in ONE statement
        const allItems = variants.flatMap((v: any) => (v.items || []).map((it: any) => ({ ...it, variantId: v.id })))
        const keepItemIds = allItems.map((it: any) => it.id).filter(Boolean)
        await client.query(
          `DELETE FROM items WHERE variant_id = ANY($1::text[]) AND NOT (id = ANY($2::text[]))`,
          [keepVariantIds, keepItemIds],
        )
        if (allItems.length) {
          // Take locks before the upsert's snapshot so a just-committed supplier
          // return is included when the next statement sums returned quantities.
          await client.query(
            'SELECT id FROM items WHERE id=ANY($1::text[]) AND company_id=$2 ORDER BY id FOR UPDATE',
            [keepItemIds, companyId],
          )
          const initialQuantityIds = allItems.filter((it: any) => it.updateInitialQty === true).map((it: any) => it.id)
          const IC = 7 // params per item row
          const iVals: any[] = []
          const iRows = allItems.map((it: any, i: number) => {
            const base = i * IC
            // Edits can change only initial quantity. Neither incoming current
            // quantity nor a supplied sold counter can overwrite stored stock.
            const initialQty = it.initialQty ?? it.qty ?? 0
            iVals.push(it.id || crypto.randomUUID(), it.size || null, initialQty, initialQty, companyId, it.variantId, it.dimensionId || null)
            const p = Array.from({ length: IC }, (_, k) => `$${base + k + 1}`)
            return `(${p[0]},${p[1]},${p[2]},${p[3]},${p[4]},${p[5]},${p[6]},now(),now())`
          })
          const updateInitialQtyParam = `$${allItems.length * IC + 1}`
          const itemDimensionParam = `$${allItems.length * IC + 2}`
          const initialQuantityParam = `$${allItems.length * IC + 3}`
          const supplierReturnedQtySql = `COALESCE((
            SELECT SUM(ri.qty) FROM purchase_return_items ri
            JOIN purchase_returns pr ON pr.id = ri.purchase_return_id
            WHERE ri.item_id = items.id AND pr.company_id = items.company_id
          ), 0)`
          // Use the row's latest sold counter, including sales made while the form
          // was open. An ordinary metadata save must not restore stale stock.
          const initialQtySql = `CASE
            WHEN ${updateInitialQtyParam}::boolean OR items.id = ANY(${initialQuantityParam}::text[]) THEN EXCLUDED.initial_qty
            ELSE COALESCE(items.initial_qty, 0) END`
          const itemsRes = await client.query(
            `INSERT INTO items (id, size, qty, initial_qty, company_id, variant_id, dimension_id, created_at, updated_at)
             VALUES ${iRows.join(',')}
             ON CONFLICT (id) DO UPDATE SET
               size = EXCLUDED.size,
               qty = (${initialQtySql}) - COALESCE(items.sold_qty, 0) - ${supplierReturnedQtySql}
                 + COALESCE((to_jsonb(items)->>'transferred_in_qty')::integer, 0)
                 - COALESCE((to_jsonb(items)->>'transferred_out_qty')::integer, 0)
                 + COALESCE((to_jsonb(items)->>'adjusted_qty')::integer, 0),
               initial_qty = ${initialQtySql},
               dimension_id = CASE WHEN ${itemDimensionParam}::boolean THEN EXCLUDED.dimension_id ELSE items.dimension_id END,
               updated_at = now()
             RETURNING id, barcode, size, qty, initial_qty, sold_qty, dimension_id, variant_id`,
            [...iVals, updateInitialQty, hasItemDimension, initialQuantityIds],
          )
          returnedItems = itemsRes.rows
        }

        const productRes = await client.query(
          `SELECT p.id, p.updated_at, p.name, p.description, p.status,
                  p.category_id, p.subcategory_id, p.brand_id, p.collection_id, p.custom_fields,
                  p.dimension_id, COALESCE((to_jsonb(p)->>'is_service_product')::boolean,false) AS is_service_product,
                  c.name AS category_name, c.target_audience AS category_target_audience,
                  b.name AS brand_name,
                  s.name AS subcategory_name,
                  col.name AS collection_name
           FROM products p
           LEFT JOIN categories c ON c.id = p.category_id
           LEFT JOIN brands b ON b.id = p.brand_id
           LEFT JOIN subcategories s ON s.id = p.subcategory_id
           LEFT JOIN collections col ON col.id = p.collection_id
           WHERE p.id = $1 AND p.company_id = $2`,
          [productId, companyId],
        )

        if ((syncPurchaseOrder || rental) && purchaseOrderId) {
          await recalculatePurchaseOrderTotals(client, { companyId, poId: purchaseOrderId })
        }

        await saveProductServiceFlag(client, companyId, productId, product.isServiceProduct)
        await saveProductServiceLinks(client, companyId, productId, product.serviceConfigurationIds)
        if (rentalEdit) await updateRentalCatalogPiece(client, companyId, productId, rentalEdit)

        const itemsByVariant = new Map<string, any[]>()
        for (const it of returnedItems) {
          const list = itemsByVariant.get(it.variant_id) || []
          list.push({ id: it.id, barcode: it.barcode, size: it.size, qty: it.qty, initialQty: it.initial_qty, soldQty: it.sold_qty, dimensionId: it.dimension_id })
          itemsByVariant.set(it.variant_id, list)
        }

        const variantById = new Map(returnedVariants.map((v) => [v.id, v]))
        const resultVariants = variants
          .map((v: any) => variantById.get(v.id))
          .filter(Boolean)
          .map((v: any) => ({
            id: v.id,
            name: v.name,
            code: v.code,
            unit: v.unit,
            sprice: v.s_price,
            pprice: v.p_price,
            dprice: v.d_price,
            discount: v.discount,
            images: v.images || [],
            sizeLabel: v.size_label || 'Size',
            customFields: v.custom_fields || {},
            items: itemsByVariant.get(v.id) || [],
          }))

        const p = productRes.rows[0]
        return {
          success: true,
          productId,
          product: {
            id: p.id,
            updatedAt: p.updated_at,
            name: p.name,
            description: p.description,
            status: p.status,
            categoryId: p.category_id,
            subcategoryId: p.subcategory_id,
            brandId: p.brand_id,
            collectionId: p.collection_id,
            customFields: p.custom_fields || {},
            ...(product.serviceConfigurationIds!==undefined?{serviceConfigurationIds:product.serviceConfigurationIds}:{}),
            dimensionId: p.dimension_id,
            isServiceProduct: product.isServiceProduct ?? p.is_service_product,
            category: p.category_id ? { id: p.category_id, name: p.category_name, targetAudience: p.category_target_audience } : null,
            brand: p.brand_id ? { id: p.brand_id, name: p.brand_name } : null,
            subcategory: p.subcategory_id ? { id: p.subcategory_id, name: p.subcategory_name } : null,
            collection: p.collection_id ? { id: p.collection_id, name: p.collection_name } : null,
            variants: resultVariants,
          },
        }
      }
      const result = rental ? await saveRentalCatalogRequest(client, companyId, grant, body, persist) : await persist()
      await client.query('COMMIT')
      return { result, imageKeysBefore }
    } catch (error: any) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  async function saveWithRetry(attempt = 1): Promise<Awaited<ReturnType<typeof runTransaction>>> {
    try {
      return await runTransaction()
    } catch (error: any) {
      console.error(`❌ Product update attempt ${attempt} failed:`, error.message)
      logError(error)
      if (TRANSIENT_ERROR_CODES.includes(error.code) && attempt < 3) {
        await new Promise((res) => setTimeout(res, 200 * Math.pow(2, attempt - 1)))
        return saveWithRetry(attempt + 1)
      }
      throw error
    }
  }

  try {
    const { result, imageKeysBefore } = await saveWithRetry()
    if (imageKeysBefore.length) {
      try {
        const stillUsed = new Set(await productImageKeys(pool))
        await cleanupMediaKeys(imageKeysBefore.filter((key: string) => !stillUsed.has(key)))
      } catch (error) {
        console.error('Product saved but media cleanup failed', error)
      }
    }
    return result
  } catch (error: any) {
    if (error.statusCode) throw error
    throw createError({ statusCode: 500, statusMessage: 'Failed to update product after retries' })
  }
})
