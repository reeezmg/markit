import { defineEventHandler, getQuery, createError, setHeader } from 'h3'
import { pool } from '~/server/db'
import { getReadCompanyIds } from '~/server/utils/organizationReadScope'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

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

    /* ── PDF ── */
    const doc    = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' })
    const MARGIN = 14
    let y        = MARGIN

    /* title */
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(16)
    doc.text('Purchase Orders', MARGIN, y)
    y += 7

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.text(`Period: ${startDate.toLocaleDateString('en-GB')} – ${endDate.toLocaleDateString('en-GB')}`, MARGIN, y)
    y += 5
    doc.text(`Generated: ${new Date().toLocaleString('en-GB')}   Total rows: ${rows.length}`, MARGIN, y)
    y += 8

    /* totals summary */
    const totalAmount = rows.reduce((s, r) => s + r.total_amount, 0)
    const totalQty    = rows.reduce((s, r) => s + r.qty, 0)
    const totalDue    = rows.filter(r => r.due !== null).reduce((s, r) => s + (r.due ?? 0), 0)

    autoTable(doc, {
      startY: y,
      head: [['Total Orders', 'Total Amount', 'Total Qty', 'Total Due']],
      body: [[rows.length, rs(totalAmount), totalQty, rs(totalDue)]],
      theme: 'grid',
      headStyles:  { fillColor: [41, 128, 185], textColor: 255, fontStyle: 'bold' },
      bodyStyles:  { fontStyle: 'bold' },
      styles:      { fontSize: 9 },
    })

    y = (doc as any).lastAutoTable.finalY + 8

    /* main table */
    autoTable(doc, {
      startY: y,
      head: [['PO No', 'Date', 'Distributor', 'Payment Type', 'Total (Rs)', 'Qty', 'Due (Rs)', 'Store']],
      body: rows.length
        ? rows.map(r => [
            r.purchase_order_no ?? '-',
            new Date(r.created_at).toLocaleDateString('en-GB'),
            r.distributor_name,
            r.payment_type ?? '-',
            rs(r.total_amount),
            r.qty,
            r.due !== null ? rs(r.due) : '-',
            r.company_name,
          ])
        : [['No data', '', '', '', '', '', '', '']],
      theme: 'striped',
      headStyles:  { fillColor: [39, 174, 96], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [240, 248, 240] },
      styles:      { fontSize: 8 },
      columnStyles: {
        0: { cellWidth: 22 },
        1: { cellWidth: 22 },
        2: { cellWidth: 35 },
        3: { cellWidth: 26 },
        4: { cellWidth: 28, halign: 'right' },
        5: { cellWidth: 18, halign: 'right' },
        6: { cellWidth: 28, halign: 'right' },
        7: { cellWidth: 30 },
      },
    })

    const pdf = Buffer.from(doc.output('arraybuffer'))
    setHeader(event, 'Content-Type', 'application/pdf')
    setHeader(event, 'Content-Disposition', `attachment; filename="purchase-orders.pdf"`)
    return pdf

  } finally {
    client.release()
  }
})

function rs(v: number) {
  return `Rs ${Number(v || 0).toFixed(2)}`
}
