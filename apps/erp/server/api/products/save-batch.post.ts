import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { saveProductServiceFlag } from '../../features/after-sales/shared/after-sales-catalog'
import { saveProductServiceLinks } from '../../features/after-sales/shared/after-sales'
import { selectDistributorAccounts } from '../../features/distributor/shared/distributor-account-selection';
import { updatePurchaseAccounting } from '../../features/distributor/shared/purchase-accounting-update';
import { createPurchaseOrderPayment } from '../../features/distributor/shared/purchase-order-source';
import { lockCompanyRequest } from '~/server/utils/lockCompanyRequest';
import { setStockMovementContext } from '~/server/utils/stock-movement-context'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import crypto from 'crypto'
import { defineEventHandler, readBody, createError } from 'h3'
import { pool } from '~/server/db'
import { recalculatePurchaseOrderTotals } from '~/apps/erp/server/features/distributor/shared/purchase-order-totals'
import { linkPurchaseProducts, purchaseProductIds } from '~/apps/erp/server/features/distributor/shared/purchase-product-links'
import { authorizeRentalCatalogSave, insertRentalPieces, prepareRentalProduct, saveRentalCatalogRequest } from '~/apps/rentals/server/features/rental-catalog-save'
import { reserveRentalBarcodes } from '~/apps/rentals/server/features/rental-barcode-sequence'

// Atomic batch save for the deferred add-products flow: the client stages N
// products locally (variable + localStorage) and calls this once on Save.
// Everything happens in ONE transaction — all products + variants + items in
// batched multi-row inserts, plus optional purchase order + actual payment.
// Credit POs do not create DC records. Either the whole batch commits (client then resets staged
// products) or it rolls back (client keeps them as-is).
//
// Body: {
//   products: [{ id?, name, brandId, description, status, categoryId, subcategoryId,
//                deliveryType, categoryTax, variants: [{ id?, name, code, unit,
//                sprice, pprice, dprice, discount, images:[uuid], items:[{id?,size,qty}] }] }],
//   po?:   { paymentType, billNo, distributorId, totalAmount, subTotalAmount,
//            discount, tax, adjustment, createdAt },   // create a new PO + link
//   poId?: string,                                     // OR link to an existing PO
//   existingProductIds?: string[],                      // saved unassigned products; linked only on Save
// }
// Returns { success, productIds, poId, purchaseOrderNo, products:[…with barcodes] }
export default defineEventHandler(async (event) => {
  const session = await useCompanyRequestSession(event)
  const companyId = session.data?.companyId
  if (!companyId) throw createError({ statusCode: 401, statusMessage: 'No company in session' })
  const grant = await requireSalesAction(event, companyId, 'viewProducts', 'editProducts')

  const body = await readBody(event)
  const { products: submittedProducts = [], po = null, poId: existingPoId = null } = body || {}
  if (po || existingPoId) {
    await requireSalesAction(event, companyId, 'viewPurchaseOrders', 'editPurchaseOrders')
    if (po?.paymentType && po.paymentType !== 'CREDIT' && po.distributorId) {
      await requireSalesAction(event, companyId, 'viewDistributorPayments', 'recordDistributorPayments')
    }
  }
  const existingProductIds = purchaseProductIds(body?.existingProductIds)
  if (po && existingPoId) throw createError({ statusCode: 400, statusMessage: 'Choose a new or existing purchase order' })
  if (existingProductIds.length && !po && !existingPoId) {
    throw createError({ statusCode: 400, statusMessage: 'A purchase order is required to link existing products' })
  }
  if (!Array.isArray(submittedProducts) || (!submittedProducts.length && !existingProductIds.length)) {
    throw createError({ statusCode: 400, statusMessage: 'No products to save' })
  }
  const rentalMode = body.rental != null
  if (rentalMode) {
    authorizeRentalCatalogSave(event, grant)
    if (po || existingPoId || existingProductIds.length) {
      throw createError({ statusCode: 400, statusMessage: 'Rental pieces are saved separately from purchase orders.' })
    }
  }
  if (!rentalMode && submittedProducts.some((product: any) => product?.rental != null)) {
    throw createError({ statusCode: 400, statusMessage: 'Save these products from Rentals.' })
  }
  const rentalProducts = rentalMode ? submittedProducts.map((product: any) =>
    prepareRentalProduct(product, product?.rental ?? (submittedProducts.length === 1 ? body.rental : undefined))) : []
  const products = rentalMode ? rentalProducts.map(entry => entry.product) : submittedProducts

  const TRANSIENT_ERROR_CODES = ['40001', '40P01', '53300', '57P01', '55006', '08006', '08003', 'P1001']

  // Custom field values (Settings → Products) are a { key: value } map stored
  // in the jsonb custom_fields column. Always send a JSON string so pg binds it
  // as jsonb rather than a record/array.
  function customFieldsJson(value: any) {
    return JSON.stringify(value && typeof value === 'object' && !Array.isArray(value) ? value : {})
  }

  function taxFor(categoryTax: any, sprice: number) {
    if (!categoryTax) return 0
    if (categoryTax.taxType === 'FIXED') return categoryTax.fixedTax || 0
    if (categoryTax.taxType === 'VARIABLE') {
      const threshold = categoryTax.thresholdAmount || 0
      return (sprice || 0) > threshold ? (categoryTax.taxAboveThreshold || 0) : (categoryTax.taxBelowThreshold || 0)
    }
    return 0
  }

  // multi-row VALUES builder: rows = array of param arrays (all same length),
  // literals = trailing literal SQL appended to every row (e.g. "now(),now()")
  function multiRow(rows: any[][], literalsSql: string) {
    const flat: any[] = []
    const cols = rows[0].length
    const tuples = rows.map((row, i) => {
      const base = i * cols
      row.forEach((v) => flat.push(v))
      const ph = Array.from({ length: cols }, (_, k) => `$${base + k + 1}`).join(',')
      return `(${ph}${literalsSql ? ',' + literalsSql : ''})`
    })
    return { sql: tuples.join(','), params: flat }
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

  async function runTransaction() {
    const client = await pool.connect()
    const createdAtDate = po?.createdAt ? new Date(po.createdAt) : new Date()
    try {
      await client.query('BEGIN')
      await setStockMovementContext(client, { actorId: grant.userId })
      await lockCompanyRequest(event, client);

      const persist = async (currency?: string) => {
        const dressBarcodes = rentalMode
          ? await reserveRentalBarcodes(client, companyId, rentalProducts.reduce((count, rental) => count + rental.pieces.length, 0))
          : []
        // 1) optional purchase order (app-owned number = counter-1, matching add flow)
        let poId: string | null = existingPoId || null
        let purchaseOrderNo: number | null = null
        if (po) {
          poId = crypto.randomUUID()
          const counterRes = await client.query(
            `UPDATE companies SET purchase_counter = purchase_counter + 1 WHERE id = $1 RETURNING purchase_counter`,
            [companyId],
          )
          purchaseOrderNo = (counterRes.rows[0]?.purchase_counter || 1) - 1
          await client.query(
            `INSERT INTO purchase_orders (
               id, created_at, updated_at, company_id, payment_type, total_amount,
               distributor_id, bill_no, adjustment, discount, tax, subtotal_amount, purchase_order_no
             ) VALUES ($1,$2,now(),$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
            [
              poId, createdAtDate, companyId, po.paymentType || null,
              po.totalAmount || po.subTotalAmount || 0, po.distributorId || null, po.billNo || null,
              po.adjustment || 0, po.discount || 0, po.tax || 0, po.subTotalAmount || 0, purchaseOrderNo,
            ],
          )
        }

        // Read/selection never changes ownership. All links and totals commit with Save.
        if (poId) await linkPurchaseProducts(client, companyId, poId, existingProductIds)

        // 2) assign ids, then batch-insert all products / variants / items
        const productRows: any[][] = []
        const variantRows: any[][] = []
        const itemRows: any[][] = []
        const productIds: string[] = []
        let returnedVariants: any[] = []
        let returnedItems: any[] = []

        for (const p of products) {
          const productId = p.id || crypto.randomUUID()
          productIds.push(productId)
          productRows.push([
            productId, p.name || '', p.brandId || null, p.description || '',
            typeof p.status === 'boolean' ? p.status : true, companyId, poId,
            p.categoryId || p.category?.id || null, p.subcategoryId || null,
            p.collectionId || p.collection?.id || null,
            p.weight ?? null, p.length ?? null, p.width ?? null, p.height ?? null,
            p.dimensionId ?? null, customFieldsJson(p.customFields),
          ])
          const dt = p.deliveryType || 'trynbuy'
          for (const v of (p.variants || [])) {
            const variantId = v.id || crypto.randomUUID()
            const images = (v.images || [])
              .slice()
              .sort((a: any, b: any) => (a.view === 'front' ? -1 : b.view === 'front' ? 1 : 0))
              .map((f: any) => (typeof f === 'string' ? f : f.uuid))
            variantRows.push([
              variantId, v.name || '', v.code || null, v.unit || 'Nos',
              v.sprice || 0, v.pprice || 0, v.dprice || 0, v.discount || 0,
              dt, taxFor(p.categoryTax, v.sprice), images, companyId, productId,
              v.weight ?? null, v.length ?? null, v.width ?? null, v.height ?? null,
              customFieldsJson(v.customFields), v.sizeLabel || 'Size',
            ])
            for (const it of (v.items || [])) {
              itemRows.push([
                it.id || crypto.randomUUID(), it.size || null, it.qty || 0, it.qty || 0, companyId, variantId,
                it.weight ?? null, it.length ?? null, it.width ?? null, it.height ?? null,
                it.dimensionId ?? null,
              ])
            }
          }
        }

        if (productRows.length) {
          const { sql, params } = multiRow(productRows, 'now(),now()')
          await client.query(
            `INSERT INTO products (id, name, brand_id, description, status, company_id, purchaseorder_id, category_id, subcategory_id, collection_id, weight, length, width, height, dimension_id, custom_fields, created_at, updated_at) VALUES ${sql}`,
            params,
          )
        }
        if (variantRows.length) {
          const { sql, params } = multiRow(variantRows, 'true,now(),now()')
          // columns: id,name,code,unit,s_price,p_price,d_price,discount,delivery_type,tax,images,company_id,product_id,weight,length,width,height,custom_fields,size_label,status,created_at,updated_at
          const variantsRes = await client.query(
            `INSERT INTO variants (id, name, code, unit, s_price, p_price, d_price, discount, delivery_type, tax, images, company_id, product_id, weight, length, width, height, custom_fields, size_label, status, created_at, updated_at)
             VALUES ${sql}
             RETURNING id, variant_no, name, code, unit, s_price, p_price, d_price, discount, weight, size_label, product_id`,
            params,
          )
          returnedVariants = variantsRes.rows
        }
        if (itemRows.length) {
          const { sql, params } = multiRow(itemRows, 'now(),now()')
          const itemsRes = await client.query(
            `INSERT INTO items (id, size, qty, initial_qty, company_id, variant_id, weight, length, width, height, dimension_id, created_at, updated_at)
             VALUES ${sql}
             RETURNING id, barcode, size, qty, variant_id`,
            params,
          )
          returnedItems = itemsRes.rows
        }

        if (poId) {
          await recalculatePurchaseOrderTotals(client, { companyId, poId })
          if (po) await createPurchaseOrderPayment(client, companyId, poId)
        }

        // 4) read back product names; variant/item rows already came from INSERT ... RETURNING.
        const prodMetaRes = await client.query(
          `SELECT p.id, p.product_no, p.name, c.name AS category_name, b.name AS brand_name, s.name AS subcategory_name
           FROM products p
           LEFT JOIN categories c ON c.id = p.category_id
           LEFT JOIN brands b ON b.id = p.brand_id
           LEFT JOIN subcategories s ON s.id = p.subcategory_id
           WHERE p.id = ANY($1::text[])`,
          [productIds],
        )

        if (po?.distributorId) {
          await selectDistributorAccounts(client,companyId,po.distributorId,`purchase:${poId}`,po.accountingAccounts);
          const linked = await client.query('SELECT id FROM distributor_payments WHERE company_id=$1 AND purchase_order_id=$2',[companyId,poId]);
          for(const row of linked.rows) await selectDistributorAccounts(client,companyId,po.distributorId,`payment:${row.id}`,po.accountingAccounts);
        }
        if (poId) await updatePurchaseAccounting(client, companyId, poId)
        for (let index = 0; index < products.length; index++) {
          await saveProductServiceFlag(client, companyId, productIds[index], products[index].isServiceProduct)
          await saveProductServiceLinks(client, companyId, productIds[index], products[index].serviceConfigurationIds)
        }
        const rentalLabels: Awaited<ReturnType<typeof insertRentalPieces>> = []
        if (rentalMode && currency) {
          let offset = 0
          for (const [index, rental] of rentalProducts.entries()) {
            const end = offset + rental.pieces.length
            rentalLabels.push(...await insertRentalPieces(client, companyId, grant.userId, currency, productIds[index]!, rental,
              dressBarcodes.slice(offset, end)))
            offset = end
          }
        }

        const itemsByVariant = new Map<string, any[]>()
        for (const it of returnedItems) {
          const list = itemsByVariant.get(it.variant_id) || []
          list.push({ id: it.id, barcode: it.barcode, size: it.size, qty: it.qty })
          itemsByVariant.set(it.variant_id, list)
        }
        const variantsByProduct = new Map<string, any[]>()
        for (const v of returnedVariants) {
          const list = variantsByProduct.get(v.product_id) || []
          list.push({
            id: v.id, variantNo: v.variant_no, name: v.name, code: v.code, sprice: v.s_price, dprice: v.d_price,
            sizeLabel: v.size_label || 'Size',
            items: itemsByVariant.get(v.id) || [],
          })
          variantsByProduct.set(v.product_id, list)
        }
        const resultProducts = prodMetaRes.rows.map((p) => ({
          id: p.id,
          productNo: p.product_no,
          name: p.name,
          category: { name: p.category_name },
          brand: { name: p.brand_name },
          subcategory: { name: p.subcategory_name },
          variants: variantsByProduct.get(p.id) || [],
        }))

        return { success: true, productIds, poId, purchaseOrderNo, products: resultProducts, ...(rentalMode ? { rentalLabels } : {}) }
      }
      const result = rentalMode ? await saveRentalCatalogRequest(client, companyId, grant, body, persist) : await persist()
      await client.query('COMMIT')
      return result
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
      console.error(`❌ save-batch attempt ${attempt} failed:`, error.message)
      logError(error)
      if (TRANSIENT_ERROR_CODES.includes(error.code) && attempt < 3) {
        await new Promise((res) => setTimeout(res, 200 * Math.pow(2, attempt - 1)))
        return saveWithRetry(attempt + 1)
      }
      throw error
    }
  }

  try {
    return await saveWithRetry()
  } catch (error: any) {
    if (error.statusCode) throw error
    if (body.rental != null && error.code === '23505' && /rental_units/.test(error.constraint || '')) {
      throw createError({ statusCode: 409, statusMessage: 'A generated barcode was already in use. Save again to generate new barcodes.' })
    }
    throw createError({ statusCode: 500, statusMessage: 'Failed to save products' })
  }
})
