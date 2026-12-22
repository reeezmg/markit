import { defineEventHandler, getQuery, createError, setHeader } from 'h3'
import { pool } from '~/server/db'
import { getReadCompanyIds } from '~/server/utils/organizationReadScope'
import ExcelJS from 'exceljs'

export default defineEventHandler(async (event) => {

  /* ── AUTH ── */
  const companyIds = await getReadCompanyIds(event)

  /* ── PARAMS ── */
  const query = getQuery(event)

  const startDate = query.startDate ? new Date(query.startDate as string) : new Date(0)
  const endDate   = query.endDate   ? new Date(query.endDate   as string) : new Date()

  const search            = (query.search as string || '').trim().toLowerCase()
  const paymentTypeFilter = (query.paymentType as string || '').trim()
  const distributorId     = (query.distributorId as string || '').trim() || null
  const minTotal          = query.minTotal !== undefined ? Number(query.minTotal) : null
  const maxTotal          = query.maxTotal !== undefined ? Number(query.maxTotal) : null

  const client = await pool.connect()
  try {

    /* ── PURCHASE ORDERS ── */
    const posRes = await client.query(
      `SELECT
         po.id,
         po.purchase_order_no,
         po.bill_no,
         po.created_at,
         po.payment_type,
         po.due_cleared,
         po.total_amount,
         co.name AS company_name,
         d.name AS distributor_name,
         COALESCE((
           SELECT SUM(i.initial_qty)
           FROM   products p
           JOIN   variants v ON v.product_id = p.id
           JOIN   items    i ON i.variant_id = v.id
           WHERE  p.purchaseorder_id = po.id
         ), 0) AS qty,
         COALESCE((
           SELECT SUM(ROUND(dp.amount::numeric * 100))
           FROM   distributor_payments dp
           WHERE  dp.purchase_order_id = po.id AND dp.company_id = po.company_id
             AND dp.purchase_return_id IS NULL
         ), 0) + COALESCE((
           SELECT SUM(ROUND(a.amount::numeric * 100)) FROM distributor_payment_allocations a
           JOIN distributor_payments p ON p.id = a.payment_id AND p.company_id = a.company_id
           WHERE a.purchase_order_id = po.id AND a.company_id = po.company_id
             AND p.purchase_return_id IS NULL
         ), 0) AS paid_cents,
         COALESCE((
           SELECT SUM(ROUND(pr.total_amount::numeric * 100)) FROM purchase_returns pr
           WHERE pr.purchase_order_id = po.id AND pr.company_id = po.company_id
             AND pr.distributor_id = po.distributor_id
         ), 0) AS return_cents
       FROM purchase_orders po
       JOIN companies co ON co.id = po.company_id
       LEFT JOIN distributors d ON d.id = po.distributor_id
       WHERE po.company_id = ANY($1::text[])
         AND po.created_at BETWEEN $2 AND $3
         AND ($4::text IS NULL OR po.distributor_id = $4)
       ORDER BY po.created_at DESC`,
      [companyIds, startDate, endDate, distributorId]
    )

    let rows = posRes.rows.map(r => ({
      purchase_order_no: r.purchase_order_no,
      bill_no:           r.bill_no,
      created_at:        r.created_at,
      payment_type:      r.payment_type,
      total_amount:      Number(r.total_amount),
      distributor_name:  r.distributor_name || '-',
      company_name:      r.company_name,
      qty:               Number(r.qty),
      paid:              Number(r.paid_cents) / 100,
      due:               r.due_cleared ? 0 : (Math.round(Number(r.total_amount) * 100) - Number(r.paid_cents) - Number(r.return_cents)) / 100,
    }))

    /* ── CLIENT-SIDE FILTERS ── */
    if (search) {
      rows = rows.filter(r =>
        String(r.purchase_order_no ?? '').toLowerCase().includes(search) ||
        String(r.bill_no ?? '').toLowerCase().includes(search)
      )
    }
    if (paymentTypeFilter) rows = rows.filter(r => r.payment_type === paymentTypeFilter)
    if (minTotal !== null)  rows = rows.filter(r => r.total_amount >= minTotal)
    if (maxTotal !== null)  rows = rows.filter(r => r.total_amount <= maxTotal)

    /* ── EXCEL ── */
    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'Markit'
    workbook.created = new Date()

    const sheet = workbook.addWorksheet('Purchase Orders')

    /* title */
    const titleRow = sheet.addRow(['Purchase Orders'])
    titleRow.font = { bold: true, size: 14 }
    sheet.mergeCells('A1:H1')

    sheet.addRow([`${startDate.toLocaleDateString('en-GB')} – ${endDate.toLocaleDateString('en-GB')}`])
    sheet.mergeCells('A2:H2')
    sheet.addRow([])

    /* header */
    const headerRow = sheet.addRow(['PO No', 'Date', 'Distributor', 'Payment Type', 'Total (Rs)', 'Qty', 'Due (Rs)', 'Store'])
    headerRow.font = { bold: true }
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9EAD3' } }
    headerRow.eachCell(cell => { cell.border = { bottom: { style: 'thin' } } })

    /* data */
    rows.forEach(r => {
      sheet.addRow([
        r.purchase_order_no ?? '-',
        new Date(r.created_at).toLocaleDateString('en-GB'),
        r.distributor_name,
        r.payment_type ?? '-',
        r.total_amount.toFixed(2),
        r.qty,
        r.due !== null ? r.due.toFixed(2) : '-',
        r.company_name,
      ])
    })

    /* totals */
    sheet.addRow([])
    const totalRow = sheet.addRow([
      'Total',
      '',
      '',
      `${rows.length} orders`,
      rows.reduce((s, r) => s + r.total_amount, 0).toFixed(2),
      rows.reduce((s, r) => s + r.qty, 0),
      rows.filter(r => r.due !== null).reduce((s, r) => s + (r.due ?? 0), 0).toFixed(2),
      '',
    ])
    totalRow.font = { bold: true }

    sheet.columns.forEach(col => { col.width = 20 })

    const buffer = await workbook.xlsx.writeBuffer()
    setHeader(event, 'Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    setHeader(event, 'Content-Disposition', `attachment; filename="purchase-orders.xlsx"`)
    return Buffer.from(buffer)

  } finally {
    client.release()
  }
})
