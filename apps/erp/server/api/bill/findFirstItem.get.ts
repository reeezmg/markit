import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import { defineEventHandler, getQuery, createError } from 'h3'
import { pool } from '~/server/db'
import { billingBarcodeShortcut } from '~/apps/erp/features/erp/shared/utils/billing-barcode'
import { filterErpCompanies } from '../../features/erp/billing/sales-access'

export default defineEventHandler(async (event) => {
  /* -------------------------------
     AUTH
  -------------------------------- */
  const session = await useCompanyRequestSession(event)
  const companyId = session.data.companyId

  if (!companyId) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
    })
  }
  await filterErpCompanies(event, [companyId], 'payNow', 'issueInvoice', 'editBill', 'processReturn', 'viewProducts')

  /* -------------------------------
     QUERY
  -------------------------------- */
  const query = getQuery(event)
  let barcode = query.barcode

  if (!barcode) {
    throw createError({
      statusCode: 400,
      statusMessage: 'barcode is required',
    })
  }

  let shortcut: string | null
  try { shortcut = billingBarcodeShortcut(barcode) }
  catch (error) {
    throw createError({ statusCode: 400, statusMessage: (error as Error).message })
  }

  const client = await pool.connect()

  try {
    if (shortcut !== null) {
      const matches = await client.query<{ barcode: string }>(
        `SELECT DISTINCT i.barcode
         FROM items i
         INNER JOIN companies company ON company.id = i.company_id
         WHERE i.company_id = $1
           AND i.barcode ~ ('^' || company.storecode::text || '[A-Z]+' || $2 || '$')
         LIMIT 2`,
        [companyId, shortcut]
      )
      if (!matches.rows.length) return null
      if (matches.rows.length > 1) {
        throw createError({ statusCode: 409, statusMessage: 'More than one barcode matches this shortcut. Enter the full barcode.' })
      }
      barcode = matches.rows[0].barcode
    }
    const res = await client.query(
      `
      SELECT
        i.id                     AS item_id,
        i.barcode,
        i.size,
        i.qty,

        v.id                     AS variant_id,
        v.name                   AS variant_name,
        v.unit                   AS unit,
        v.s_price                AS sprice,
        v.d_price                AS dprice,
        v.p_price                AS pprice,
        v.tax,
        v.discount,

        p.name                   AS product_name,
        p.category_id,

        sc.name                  AS subcategory_name,

        c.tax_type,
        c.fixed_tax,
        c.threshold_amount,
        c.tax_below_threshold,
        c.tax_above_threshold

      FROM items i
      INNER JOIN variants v       ON v.id = i.variant_id
      INNER JOIN products p       ON p.id = v.product_id
      LEFT JOIN subcategories sc  ON sc.id = p.subcategory_id
      LEFT JOIN categories c      ON c.id = p.category_id

      WHERE i.barcode = $1
        AND i.company_id = $2

      LIMIT 1;
      `,
      [barcode, companyId]
    )

    if (res.rows.length === 0) {
      return null
    }

    const r = res.rows[0]

    /* -------------------------------
       TRANSFORM (Prisma-like shape)
    -------------------------------- */
    return {
      id: r.item_id,
      barcode: r.barcode,
      size: r.size,
      qty: r.qty,

      variant: {
        id: r.variant_id,
        name: r.variant_name,
        unit: r.unit,
        sprice: Number(r.sprice),
        dprice: Number(r.dprice),
        tax: Number(r.tax),
        discount: Number(r.discount),
        pprice: Number(r.pprice),
        product: {
          name: r.product_name,
          categoryId: r.category_id,

          subcategory: r.subcategory_name
            ? { name: r.subcategory_name }
            : null,

          category: r.category_id
            ? {
                taxType: r.tax_type,
                fixedTax: r.fixed_tax,
                thresholdAmount: r.threshold_amount,
                taxBelowThreshold: r.tax_below_threshold,
                taxAboveThreshold: r.tax_above_threshold,
              }
            : null,
        },
      },
    }
  } finally {
    client.release()
  }
})
