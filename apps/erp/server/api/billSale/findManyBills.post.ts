import { readSalesGrants, salesBillVisibility } from '../../features/erp/billing/sales-access'
import { billEditPermissions, companyBillPolicy } from '../../features/erp/billing/bill-policy'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import { defineEventHandler, readBody, createError } from 'h3'
import { pool } from '~/server/db'
import { getReadCompanyIds } from '~/server/utils/organizationReadScope'
import { billSalesSql } from '~/apps/erp/server/features/reports/shared/report-bill-sales'
import { salesViewSql } from '~/server/utils/sales-view'
import { invoiceSendStatusSql } from '~/apps/erp/server/features/erp/billing/invoice-flow'

const SORT_COLUMN_MAP: Record<string, string> = {
  orderNumber: 'COALESCE(t.order_number, 0)',
  invoiceNumber: 'b.invoice_number',
  createdAt: 'b.created_at',
  grandTotal: 'b.grand_total',
  paymentStatus: 'b.payment_status',
}

export default defineEventHandler(async (event) => {
  const authSession = await useCompanyRequestSession(event)
  const companyIds = await getReadCompanyIds(event)
  const grants = await readSalesGrants(event, companyIds)
  if (![...grants.values()].some(grant => grant.sales !== 'none')) {
    throw createError({ statusCode: 403, statusMessage: 'You do not have Sales history access for this selection.' })
  }
  const cleanup = authSession.data.cleanup ?? false

  const body = await readBody(event)

  const {
    companyId: requestedCompanyId,
    search,
    selectedStatus,
    selectedPaymentMethods,
    minGrandTotal,
    maxGrandTotal,
    startDate,
    endDate,
    page = 1,
    pageCount = 5,
    sortColumn = 'orderNumber',
    sortDirection = 'desc',
    isMarkitOnly = false,
    exportRows = false,
    includeDeleted = false,
    excludeMarkit = false,
    closingDate = null,
    showCleanedValues = false,
    salesView = 'all',
    dateFilter = 'range',
  } = body
  const showDeleted = includeDeleted === true && excludeMarkit === true && !exportRows && !isMarkitOnly
  if (isMarkitOnly === true || exportRows === true) {
    for (const [id, grant] of grants) {
      if ((isMarkitOnly === true && !grant.actions.includes('viewOnlineSales')) ||
          (exportRows === true && !grant.actions.includes('exportErpReports'))) grants.delete(id)
    }
    if (![...grants.values()].some(grant => grant.sales !== 'none')) {
      throw createError({ statusCode: 403, statusMessage: 'This operation requires Sales access for the current selection.' })
    }
  }
  const collectionCompanyIds = [...grants].filter(([, grant]) => grant.sales === 'branch' && grant.actions.includes('viewPayments')).map(([id]) => id)
  if (!['all','range'].includes(dateFilter)) throw createError({statusCode:400,statusMessage:'Select a valid date filter.'})

  const useOriginalCleanupValues = cleanup && showCleanedValues !== true
  const includeCleanupPrecedence = cleanup && showCleanedValues !== true

  const queryStartDate = startDate
    ? new Date(startDate as string)
    : new Date(0)

  const queryEndDate = endDate
    ? new Date(endDate as string)
    : new Date()

  if (!Number.isFinite(queryStartDate.getTime()) || !Number.isFinite(queryEndDate.getTime()) || queryStartDate > queryEndDate) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date range' })
  }

  const queryClosingDate = !authSession.data.allStores && closingDate
    ? new Date(closingDate as string)
    : null

  if (!requestedCompanyId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'companyId is required',
    })
  }

  const normalizedSearch =
    typeof search === 'string' && search.trim().length
      ? search.trim()
      : null

  const client = await pool.connect()

  try {

    const cleanupBillSelect = useOriginalCleanupValues
      ? `
        COALESCE(NULLIF(b.original_subtotal, 0), b.subtotal) AS "originalSubtotal",
        COALESCE(NULLIF(b.original_grand_total, 0), b.grand_total) AS "originalGrandTotal",
        COALESCE(b.original_discount, b.discount) AS "originalDiscount",
      `
      : ''

    const cleanupEntrySelect = useOriginalCleanupValues
      ? `
              'originalRate', COALESCE(NULLIF(e.original_rate, 0), e.rate),
              'originalValue', COALESCE(NULLIF(e.original_value, 0), e.value),
              'originalDiscount', COALESCE(e.original_discount, e.discount),
      `
      : ''

    const billSubtotalExpr = useOriginalCleanupValues
      ? 'COALESCE(NULLIF(b.original_subtotal, 0), b.subtotal)'
      : 'b.subtotal'

    const billTotalExpr = useOriginalCleanupValues
      ? 'COALESCE(NULLIF(b.original_grand_total, 0), b.grand_total)'
      : 'b.grand_total'

    const billDiscountExpr = useOriginalCleanupValues
      ? 'COALESCE(b.original_discount, b.discount)'
      : 'b.discount'
    const view = salesViewSql(salesView, billTotalExpr)

    const entryRateExpr = useOriginalCleanupValues
      ? 'COALESCE(NULLIF(e.original_rate, 0), e.rate)'
      : 'e.rate'

    const entryValueExpr = useOriginalCleanupValues
      ? 'COALESCE(NULLIF(e.original_value, 0), e.value)'
      : 'e.value'

    const entryDiscountExpr = useOriginalCleanupValues
      ? 'COALESCE(e.original_discount, e.discount)'
      : 'e.discount'

    const values: any[] = [companyIds]
    let idx = 2

    let whereSQL = `
      b.company_id = ANY($1::text[])
      AND NOT EXISTS (
        SELECT 1
        FROM ecomm_checkouts pending_checkout
        WHERE pending_checkout.bill_id = b.id
          AND UPPER(COALESCE(pending_checkout.payment_method, '')) <> 'COD'
          AND pending_checkout.payment_status <> 'PAID'
      )
      AND ($${idx} = true OR b.precedence IS NOT TRUE)
    `
    values.push(includeCleanupPrecedence)
    whereSQL += ` AND ${salesBillVisibility(grants, values)}`
    idx = values.length + 1
    whereSQL += view.filter

    /* 🔎 SEARCH RULES */
    let invoiceMatchSelect = '0 AS invoice_match'
    let orderByPrefix = ''
    if (normalizedSearch) {
      const isNumeric = /^\d+$/.test(normalizedSearch)

      if (!isNumeric) {
        whereSQL += ` AND (c.name ILIKE $${idx} OR c.phone ILIKE $${idx} OR b.invoice_code ILIKE $${idx} OR b.subject ILIKE $${idx})`
        values.push(`%${normalizedSearch}%`)
        idx++
      } else {
        const numVal = Number(normalizedSearch)
        const fitsInt = Number.isFinite(numVal) && numVal <= 2147483647

        if (fitsInt) {
          const invoiceParamIndex = idx
          if (queryClosingDate) {
            whereSQL += `
              AND (
                (b.invoice_number = $${idx} AND b.created_at > $${idx + 2})
                OR c.phone ILIKE $${idx + 1}
              )
            `
            values.push(numVal, `%${normalizedSearch}%`, queryClosingDate)
            idx += 3
          } else {
            whereSQL += `
              AND (
                b.invoice_number = $${idx}
                OR c.phone ILIKE $${idx + 1}
              )
            `
            values.push(numVal, `%${normalizedSearch}%`)
            idx += 2
          }
          invoiceMatchSelect = `CASE WHEN b.invoice_number = $${invoiceParamIndex} THEN 1 ELSE 0 END AS invoice_match`
          orderByPrefix = 'invoice_match DESC, '
        } else {
          // Number too big to fit in int (e.g. very long phone-like string) — phone only
          whereSQL += ` AND c.phone ILIKE $${idx}`
          values.push(`%${normalizedSearch}%`)
          idx++
        }
      }
    }

    /* 🛍️ Markit filter */
    if (isMarkitOnly) {
      whereSQL += ` AND b.is_markit = true`
    } else if (excludeMarkit) {
      whereSQL += ` AND (b.is_markit = false OR b.is_markit IS NULL)`
    }

    /* 💳 Payment status */
    if (selectedStatus?.length) {
      whereSQL += ` AND b.payment_status::text = ANY($${idx}::text[])`
      values.push(selectedStatus.map((s: any) => s.value))
      idx++
    }

    if (selectedPaymentMethods?.length) {
      whereSQL += ` AND b.payment_method::text = ANY($${idx}::text[])`
      values.push(
        selectedPaymentMethods.map((m: any) =>
          typeof m === 'string' ? m : m.value
        )
      )
      idx++
    }

    if (minGrandTotal !== undefined && minGrandTotal !== null && minGrandTotal !== '') {
      whereSQL += ` AND ${billTotalExpr} >= $${idx}`
      values.push(Number(minGrandTotal))
      idx++
    }

    if (maxGrandTotal !== undefined && maxGrandTotal !== null && maxGrandTotal !== '') {
      whereSQL += ` AND ${billTotalExpr} <= $${idx}`
      values.push(Number(maxGrandTotal))
      idx++
    }

    /* 📅 DATE FILTER (FIXED) */
    if (dateFilter === 'range' && !normalizedSearch && startDate && endDate) {
      whereSQL += `
        AND b.created_at BETWEEN $${idx} AND $${idx + 1}
      `
      values.push(queryStartDate, queryEndDate)
      idx += 2
    }

    const additionalSorts: Record<string,string> = { dueDate:'b.due_date',amountReceived:view.received,balanceDue:view.balance,
      customer:'c.name',paymentMethod:'b.payment_method',notes:'b.notes' }
    const allowedSorts = { ...SORT_COLUMN_MAP, ...additionalSorts }
    const orderByColumn =
      sortColumn === 'grandTotal'
        ? billTotalExpr
        : (Object.prototype.hasOwnProperty.call(allowedSorts,sortColumn) ? allowedSorts[sortColumn] : 'b.invoice_number')

    const orderByDirection =
      sortDirection === 'asc' ? 'ASC' : 'DESC'

    /* 🔥 MAIN QUERY */
    const query = `
      SELECT
        b.id,
        b.company_id AS "companyId",
        co.name AS "companyName",
        co.bill_prefix AS "billPrefix",
        b.precedence,
        b.deleted,
        b.is_markit        AS "isMarkit",
        b.created_at       AS "createdAt",
        t.order_number     AS "orderNumber",
        b.invoice_number   AS "invoiceNumber",
        ${billSubtotalExpr} AS subtotal,
        ${cleanupBillSelect}
        ${billDiscountExpr} AS discount,
        b.tax,
        ${billTotalExpr}   AS "grandTotal",
        b.payment_status   AS "paymentStatus",
        b.payment_method   AS "paymentMethod",
        b.notes,
        b.terms_and_conditions AS "termsAndConditions",
        b.invoice_code AS "invoiceCode",to_char(b.due_date,'YYYY-MM-DD') AS "dueDate",
        b.invoice_payment_terms AS "invoicePaymentTerms",b.subject,
        (${view.received}) AS "amountReceived",(${view.balance}) AS "balanceDue",(${view.overdue}) AS overdue,
        COALESCE(${invoiceSendStatusSql},'Not sent') AS "sendStatus",
        b.split_payments   AS "splitPayments",
        (SELECT COALESCE(json_agg(json_build_object('amount',p.amount,'status',p.status,'deleted',p.deleted)),'[]'::json)
         FROM payments p WHERE p.company_id=b.company_id AND p.bill_id=b.id AND p.status IN ('POS_CREDIT_RECEIPT','POS_CREDIT_REVERSED') AND p.deleted=false) AS payments,

        json_build_object(
          'name', c.name,
          'phone', c.phone
        ) AS client,

        COALESCE(
          json_agg(
            json_build_object(
              'barcode', e.barcode,
              'category', cat.name,
              'hsn', cat.hsn,
              'name', e.name,
              'rate', ${entryRateExpr},
              ${cleanupEntrySelect}
              'qty', e.qty,
              'discount', ${entryDiscountExpr},
              'tax', e.tax,
              'value', ${entryValueExpr}
            )
          ) FILTER (WHERE e.id IS NOT NULL),
          '[]'
        ) AS entries,

        ${invoiceMatchSelect},
        COUNT(*) OVER() AS total_count

      FROM bills b
      JOIN companies co ON co.id = b.company_id
      LEFT JOIN trynbuys t ON t.id = b.trynbuy_id
      LEFT JOIN clients c ON c.id = b.client_id
      LEFT JOIN entries e ON e.bill_id = b.id
      LEFT JOIN categories cat ON cat.id = e.category_id

      WHERE ${whereSQL}${showDeleted ? '' : ' AND b.deleted = false'}

      GROUP BY b.id, c.id, co.id, t.order_number

      ORDER BY ${orderByPrefix}${orderByColumn} ${orderByDirection}
      LIMIT $${idx} OFFSET $${idx + 1}
    `

    /* 📊 TOTALS QUERY — same WHERE, all pages */
    const totalsValues = [...values]
    const totalsQuery = `
      SELECT
        COALESCE(SUM(${billTotalExpr}), 0) AS total,
        COALESCE(SUM(${view.received}),0) AS received,
        COALESCE(SUM(${view.balance}),0) AS balance,
        COALESCE(SUM(${view.balance}) FILTER(WHERE ${view.overdue}),0) AS overdue,
        COALESCE(
          SUM(${billTotalExpr}) FILTER (WHERE b.payment_method = 'Cash'),
          0
        )
        +
        COALESCE(
          SUM(
            CASE
              WHEN b.payment_method = 'Split' THEN split_totals.cash
              ELSE 0
            END
          ),
          0
        )                                                                                 AS cash,
        COALESCE(
          SUM(${billTotalExpr}) FILTER (WHERE b.payment_method = 'Card'),
          0
        )
        +
        COALESCE(
          SUM(
            CASE
              WHEN b.payment_method = 'Split' THEN split_totals.card
              ELSE 0
            END
          ),
          0
        )                                                                                 AS card,
        COALESCE(
          SUM(${billTotalExpr}) FILTER (WHERE b.payment_method = 'UPI'),
          0
        )
        +
        COALESCE(
          SUM(
            CASE
              WHEN b.payment_method = 'Split' THEN split_totals.upi
              ELSE 0
            END
          ),
          0
        )                                                                                 AS upi,
        COALESCE(
          SUM(${billTotalExpr}) FILTER (WHERE b.payment_method = 'Credit'),
          0
        )
        +
        COALESCE(
          SUM(
            CASE
              WHEN b.payment_method = 'Split' THEN split_totals.credit
              ELSE 0
            END
          ),
          0
        )                                                                                 AS credit
      FROM bills b
      LEFT JOIN clients c ON c.id = b.client_id
      LEFT JOIN LATERAL (
        SELECT
          COALESCE(
            SUM(
              CASE
                WHEN split_item ->> 'method' = 'Cash'
                THEN COALESCE(NULLIF(split_item ->> 'amount', '')::numeric, 0)
                ELSE 0
              END
            ),
            0
          ) AS cash,
          COALESCE(
            SUM(
              CASE
                WHEN split_item ->> 'method' = 'Card'
                THEN COALESCE(NULLIF(split_item ->> 'amount', '')::numeric, 0)
                ELSE 0
              END
            ),
            0
          ) AS card,
          COALESCE(
            SUM(
              CASE
                WHEN split_item ->> 'method' = 'UPI'
                THEN COALESCE(NULLIF(split_item ->> 'amount', '')::numeric, 0)
                ELSE 0
              END
            ),
            0
          ) AS upi,
          COALESCE(
            SUM(
              CASE
                WHEN split_item ->> 'method' = 'Credit'
                THEN COALESCE(NULLIF(split_item ->> 'amount', '')::numeric, 0)
                ELSE 0
              END
            ),
            0
          ) AS credit
        FROM jsonb_array_elements(
          CASE
            WHEN jsonb_typeof(b.split_payments::jsonb) = 'array'
            THEN b.split_payments::jsonb
            ELSE '[]'::jsonb
          END
        ) AS split_item
      ) split_totals ON true
      WHERE ${whereSQL} AND b.deleted = false
    `

    values.push(
      Number(pageCount),
      (Number(page) - 1) * Number(pageCount)
    )

    // Collections follow payment dates, independently of invoice search and pagination.
    const [res, totalsRes, collectionsRes] = await Promise.all([
      client.query(query, values),
      client.query(totalsQuery, totalsValues),
      client.query(billSalesSql(billTotalExpr, true), [collectionCompanyIds, dateFilter === 'all' ? new Date(0) : queryStartDate, dateFilter === 'all' ? new Date() : queryEndDate, includeCleanupPrecedence]),
    ])

    const permissions = new Map<string, boolean>()
    const grouped = new Map<string, string[]>()
    for (const row of res.rows) {
      if (row.deleted) continue
      if (!grouped.has(row.companyId)) grouped.set(row.companyId, [])
      grouped.get(row.companyId)!.push(row.id)
    }
    for (const [company, ids] of grouped) {
      const policy = await companyBillPolicy(client, company)
      for (const [id, allowed] of await billEditPermissions(client, policy, company, grants.get(company)!.role, ids))
        permissions.set(id, allowed)
    }
    const t = totalsRes.rows[0] ?? {}

    return {
      rows: res.rows.map(({ total_count, splitPayments, ...row }) => {
        const actions = grants.get(row.companyId)?.actions ?? []
        const canViewPayments = actions.includes('viewPayments') || actions.includes('reversePayment')
        return {
          ...row, payments: canViewPayments ? row.payments : [],
          canEditBill: actions.includes('editBill') && permissions.get(row.id) === true,
          canCorrectPayment: actions.includes('correctPayment') && permissions.get(row.id) === true,
          canDeleteBill: actions.includes('deleteBill'), canViewPayments,
          canCollectPayment: !row.deleted && actions.includes('collectPayment'), canReversePayment: !row.deleted && actions.includes('reversePayment'),
          splitPayments: typeof splitPayments === 'string'
            ? (() => { try { return JSON.parse(splitPayments) } catch { return [] } })()
            : (splitPayments ?? []),
        }
      }),
      total: res.rows[0]?.total_count ?? 0,
      collections: {
        total: Number(collectionsRes.rows[0]?.total_collections ?? 0),
        creditRepayments: Number(collectionsRes.rows[0]?.credit_collections ?? 0),
        byMethod: {
          Cash: Number(collectionsRes.rows[0]?.credit_collected_cash ?? 0),
          UPI: Number(collectionsRes.rows[0]?.credit_collected_upi ?? 0),
          Card: Number(collectionsRes.rows[0]?.credit_collected_card ?? 0),
          Bank: Number(collectionsRes.rows[0]?.credit_collected_bank ?? 0),
          Cheque: Number(collectionsRes.rows[0]?.credit_collected_cheque ?? 0),
        },
      },
      totals: {
        total:  Number(t.total  ?? 0),
        cash:   Number(t.cash   ?? 0),
        card:   Number(t.card   ?? 0),
        upi:    Number(t.upi    ?? 0),
        credit: Number(t.credit ?? 0),
        received: Number(t.received ?? 0),
        balance: Number(t.balance ?? 0),
        overdue: Number(t.overdue ?? 0),
      },
    }
  } finally {
    client.release()
  }
})
