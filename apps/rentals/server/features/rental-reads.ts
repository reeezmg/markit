import type { PoolClient } from 'pg'
import type { RentalContext } from './rental-route'
import { rentalCents, rentalConditions, rentalFailure, rentalText } from './rental-input'
import { rentalCoupon } from './rental-checkout-payment'
import { rentalAccountTypes } from '../../utils/rental-preferences'
import { readRentalPreferences } from './rental-preferences'
import { readRentalDailyReport } from './rental-daily-report'
import { isRentalPageSize, isRentalSort, rentalStatus } from '../../utils/rental-table-settings'

const orderSortColumns = {
  receipt: 'o.number', issued: 'o.issued_at', customer: 'o.customer_name', due: 'o.due_at',
  paid: 'o.paid', deposit_held: 'o.deposit_held',
} as const
const dressSortColumns = { label: 'label', barcode: 'barcode', rental_fee: 'rental_fee', deposit: 'deposit' } as const

const catalog = `FROM items i JOIN variants v ON v.id=i.variant_id AND v.company_id=i.company_id
  JOIN products p ON p.id=v.product_id AND p.company_id=i.company_id
  WHERE i.company_id=$1 AND p.status AND v.status`
const catalogColumns = `i.id,i.barcode,p.id AS product_id,p.name AS product_name,
  concat_ws(' · ',p.name,nullif(v.name,''),nullif(i.size,'')) AS label,
  greatest(0,round(COALESCE(v.p_price,0)::numeric,2)) AS purchase_cost`

export async function rentalCatalogItem(db: PoolClient, companyId: string, id: string) {
  const { rows } = await db.query(`SELECT ${catalogColumns} ${catalog} AND i.id=$2 FOR SHARE OF i,v,p`, [companyId, id])
  if (!rows.length) throw rentalFailure(409, 'Select an active catalog item belonging to this company.')
  return rows[0]
}

export async function rentalRead(db: PoolClient, { companyId, actions = [] }: RentalContext, input: any) {
  const search = rentalText(input.q, 'search', 128, false)
  const page = input.page === undefined ? 1 : Number(input.page)
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw rentalFailure(400, 'Choose a valid page.')
  const paging = [companyId, search, (page - 1) * 25]
  switch (input.view) {
    case 'daily-report':
      return readRentalDailyReport(db, companyId, input.date)
    case 'options': {
      // Detect a missing installation before offering forms that depend on it.
      await db.query('SELECT 1 FROM rental_units LIMIT 0')
      const { rows: [company] } = await db.query('SELECT name,currency,points_value FROM companies WHERE id=$1', [companyId])
      const { rows: accounts } = await db.query(`SELECT id,name,account_type::text AS type
        FROM accountant_v2_accounting_accounts WHERE company_id=$1 AND currency=$2 AND is_active
        AND deleted_at IS NULL AND account_type::text=ANY($3::text[]) ORDER BY name,id`,
      [companyId, company.currency, Object.values(rentalAccountTypes).flat()])
      return { ...company, accounts, actions, preferences: await readRentalPreferences(db, companyId, accounts) }
    }
    case 'catalog':
      return (await db.query(`SELECT ${catalogColumns} ${catalog}
        AND strpos(lower(concat_ws(' ',p.name,v.name,v.code,i.barcode,i.size)),lower($2))>0
        ORDER BY (upper(i.barcode)=upper($2)) DESC NULLS LAST,p.name,v.name,i.size,i.id LIMIT 30`, [companyId, search])).rows
    case 'customers':
      return (await db.query(`SELECT c.id,c.name,c.phone,cc.points FROM clients c JOIN company_clients cc ON cc.client_id=c.id
        WHERE cc.company_id=$1 AND cc.status AND NOT c.deleted
        AND strpos(lower(concat_ws(' ',c.name,c.phone)),lower($2))>0
        ORDER BY (c.phone=$2) DESC NULLS LAST,c.name,c.id LIMIT 30`, [companyId, search])).rows
    case 'coupon': {
      const clientId = rentalText(input.clientId, 'customer')
      const { rowCount } = await db.query('SELECT 1 FROM company_clients WHERE company_id=$1 AND client_id=$2 AND status', [companyId, clientId])
      if (!rowCount) throw rentalFailure(404, 'Select a customer in this branch.')
      const coupon = await rentalCoupon(db, companyId, clientId, input.code, rentalCents(input.fee, 'rental subtotal'))
      return { code: coupon?.code || '', discount: (coupon?.cents || 0) / 100 }
    }
    case 'coupons': {
      const clientId = rentalText(input.clientId, 'customer')
      const fee = rentalCents(input.fee, 'rental subtotal') / 100
      return (await db.query(`SELECT c.code,c.type::text AS type FROM coupons c
        WHERE c.company_id=$1 AND c.is_active AND NOT c.is_markit AND c.target_type='ALL'
        AND c.type IN ('PERCENTAGE','FLAT') AND c.discount_value>0 AND c.audience_type<>'PRIVATE'
        AND c.start_date<=now() AND c.end_date>=now() AND COALESCE(c.min_order_value,0)<=$3
        AND EXISTS (SELECT 1 FROM company_clients cc WHERE cc.company_id=c.company_id AND cc.client_id=$2 AND cc.status)
        AND (c.usage_limit IS NULL OR c.times_used<c.usage_limit)
        AND (c.per_client_limit IS NULL OR (SELECT count(*) FROM coupon_usages u WHERE u.coupon_id=c.id AND u.client_id=$2)<c.per_client_limit)
        AND (c.audience_type='ALL' OR EXISTS (SELECT 1 FROM coupon_clients v WHERE v.coupon_id=c.id AND v.client_id=$2
          AND (c.audience_type<>'GENERATE' OR v.usage_limit>0)))
        ORDER BY c.code,c.id LIMIT 40`, [companyId, clientId, fee])).rows
    }
    case 'scan': {
      const barcode = rentalText(input.q, 'barcode', 64).toUpperCase()
      const { rows } = await db.query(`SELECT u.*, EXISTS (SELECT 1 FROM rental_lines l
        WHERE l.company_id=u.company_id AND l.unit_id=u.id AND l.returned_at IS NULL) AS is_out
        FROM rental_units u WHERE u.company_id=$1 AND u.barcode=$2`, [companyId, barcode])
      if (!rows.length) throw rentalFailure(404, 'This dress barcode is not registered in Rentals.')
      return rows[0]
    }
    case 'available':
      return (await db.query(`SELECT u.barcode,u.label FROM rental_units u WHERE u.company_id=$1 AND u.condition='AVAILABLE'
        AND strpos(lower(concat_ws(' ',u.label,u.barcode)),lower($2))>0
        AND NOT EXISTS (SELECT 1 FROM rental_lines l WHERE l.company_id=u.company_id AND l.unit_id=u.id AND l.returned_at IS NULL)
        ORDER BY u.label,u.barcode LIMIT 30`, [companyId, search])).rows
    case 'units':
      return rentalPage((await db.query(`SELECT u.*, EXISTS (SELECT 1 FROM rental_lines l
        WHERE l.company_id=u.company_id AND l.unit_id=u.id AND l.returned_at IS NULL) AS is_out
        FROM rental_units u WHERE u.company_id=$1 AND strpos(lower(concat_ws(' ',u.label,u.barcode)),lower($2))>0
        ORDER BY u.label,u.barcode OFFSET $3 LIMIT 26`, paging)).rows)
    case 'dress-list': {
      const canSeeInventory = actions.includes('rentals.dresses.view')
      const size = Number(input.pageSize ?? 5)
      const sort = input.sort || 'label'
      const direction = input.direction || 'asc'
      const filter = rentalText(input.filter, 'dress status', 24, false)
      if (!isRentalPageSize(size) || !Object.hasOwn(dressSortColumns, sort) || !['asc', 'desc'].includes(direction) ||
        (filter && !['OUT', ...rentalConditions].includes(filter))) throw rentalFailure(400, 'Choose valid dress table settings.')
      if (!canSeeInventory && (filter || !['label', 'barcode'].includes(sort))) {
        throw rentalFailure(403, 'Inventory access is required for this filter or sort.')
      }
      const order = direction === 'desc' ? 'DESC' : 'ASC'
      const sortColumn = dressSortColumns[sort as keyof typeof dressSortColumns]
      const { rows: [result] } = await db.query(`WITH units AS (
        SELECT u.id,u.label,u.barcode,u.currency,u.condition,u.rental_fee,u.deposit,
          EXISTS (SELECT 1 FROM rental_lines l WHERE l.company_id=u.company_id AND l.unit_id=u.id AND l.returned_at IS NULL) AS is_out
        FROM rental_units u WHERE u.company_id=$1 AND strpos(lower(concat_ws(' ',u.label,u.barcode)),lower($2))>0
      ), matched AS (
        SELECT * FROM units WHERE $5='' OR $5=CASE WHEN is_out THEN 'OUT' ELSE condition::text END
      ) SELECT count(*)::int AS total, to_jsonb(ARRAY(
        SELECT row_to_json(page_row) FROM (
          SELECT id,label,barcode,currency,CASE WHEN $6 THEN condition END AS condition,
            CASE WHEN $6 THEN rental_fee END AS rental_fee,CASE WHEN $6 THEN deposit END AS deposit,
            CASE WHEN $6 THEN is_out END AS is_out
          FROM matched ORDER BY ${sortColumn} ${order},id OFFSET $3 LIMIT $4
        ) page_row
      )) AS rows FROM matched`, [companyId, search, (page - 1) * size, size, filter, canSeeInventory])
      return { ...result, hasMore: page * size < result.total }
    }
    case 'unit': {
      const id = rentalText(input.id, 'dress')
      const { rows: [unit] } = await db.query(`SELECT u.id,u.product_id,u.barcode,u.purchase_cost,u.rental_fee,u.deposit,
        to_jsonb(u)->'fee_depreciation' AS fee_depreciation,
        (SELECT jsonb_object_agg(counts.catalog_item_id,counts.pieces) FROM (
          SELECT catalog_item_id,count(*) AS pieces FROM rental_units
          WHERE company_id=u.company_id AND product_id=u.product_id GROUP BY catalog_item_id
        ) counts) AS piece_counts
        FROM rental_units u WHERE u.company_id=$1 AND u.id=$2`, [companyId, id])
      if (!unit) throw rentalFailure(404, 'Dress not found.')
      return unit
    }
    case 'activity': {
      const filter = input.filter || 'out'
      const unitId = rentalText(input.unitId, 'dress', 128, false)
      if (!['out', 'today', 'overdue', 'refund', 'all'].includes(filter)) throw rentalFailure(400, 'Choose a rental filter.')
      return rentalPage((await db.query(`SELECT l.id,l.order_id,l.rental_fee,l.tax,l.deposit,l.retained,l.returned_at,
        l.return_notes,l.return_condition,l.refunded_at,o.issued_at,o.due_at,o.number,o.currency,o.customer_name,
        o.customer_phone,u.label,u.barcode,
        (l.returned_at IS NULL AND o.due_at < now()) AS overdue
        FROM rental_lines l JOIN rental_orders o ON (o.company_id,o.id)=(l.company_id,l.order_id)
        JOIN rental_units u ON (u.company_id,u.id)=(l.company_id,l.unit_id)
        WHERE l.company_id=$1 AND ($5='' OR u.id::text=$5)
        AND strpos(lower(concat_ws(' ',u.label,u.barcode,o.customer_name,o.customer_phone,'RENT-'||o.number)),lower($2))>0
        AND CASE $4 WHEN 'out' THEN l.returned_at IS NULL
          WHEN 'today' THEN l.returned_at IS NULL AND (o.due_at AT TIME ZONE 'Asia/Kolkata')::date=(now() AT TIME ZONE 'Asia/Kolkata')::date
          WHEN 'overdue' THEN l.returned_at IS NULL AND o.due_at < now()
          WHEN 'refund' THEN l.returned_at IS NOT NULL AND l.refunded_at IS NULL AND l.deposit>l.retained
          ELSE true END
        ORDER BY CASE WHEN $4='all' THEN o.issued_at END DESC,o.due_at,o.number,l.id OFFSET $3 LIMIT 26`, [...paging, filter, unitId])).rows)
    }
    case 'receipt': {
      const id = rentalText(input.id, 'rental')
      const { rows: [order] } = await db.query(`SELECT o.id,o.number,o.currency,o.issued_at,o.due_at,
        o.customer_name,o.customer_phone,o.payment_reference,c.name AS company_name,
        to_jsonb(o)->'checkout_details' AS checkout_details
        FROM rental_orders o JOIN companies c ON c.id=o.company_id WHERE o.company_id=$1 AND o.id=$2`, [companyId, id])
      if (!order) throw rentalFailure(404, 'Rental receipt not found.')
      const { rows: lines } = await db.query(`SELECT u.label,u.barcode,l.rental_fee,l.tax,l.deposit,l.retained,
        l.returned_at,l.refunded_at,l.refund_reference,l.return_condition
        FROM rental_lines l JOIN rental_units u ON (u.company_id,u.id)=(l.company_id,l.unit_id)
        WHERE l.company_id=$1 AND l.order_id=$2 ORDER BY u.barcode`, [companyId, id])
      return { ...order, lines }
    }
    case 'order-dresses': {
      const orderId = rentalText(input.id, 'rental')
      return (await db.query(`SELECT l.id,u.label,u.barcode,l.deposit,l.retained,l.returned_at,l.refunded_at,l.return_condition,
        CASE WHEN $3::boolean THEN l.return_notes END AS return_notes,l.refund_reference,
        CASE WHEN $3::boolean THEN (
          SELECT jsonb_agg(jsonb_build_object('id',j.id,'type',j.source_type,'date',j.created_at,'amount',j.total,
            'note',NULLIF(j.notes,'Rental refund')) ORDER BY j.created_at,j.id)
          FROM accountant_v2_manual_journals j WHERE j.company_id=l.company_id AND j.source_id=l.id
            AND j.source_type IN ('RENTAL_REFUND','RENTAL_REFUND_REVERSAL') AND j.status='PUBLISHED' AND j.deleted_at IS NULL
        ) END AS refund_history
        FROM rental_lines l JOIN rental_units u ON (u.company_id,u.id)=(l.company_id,l.unit_id)
        WHERE l.company_id=$1 AND l.order_id=$2 ORDER BY u.barcode,l.id`,
      [companyId, orderId, actions.includes('rentals.activity.view')])).rows
    }
    case 'sales':
    case 'orders': {
      const combined = input.view === 'orders'
      const canViewSales = !combined || actions.includes('rentals.sales.view')
      const method = rentalText(input.method, 'payment method', 16, false)
      if (method && !canViewSales) throw rentalFailure(403, 'Sales access is required to filter by payment method.')
      const filter = combined ? input.filter || 'all' : 'all'
      if (!rentalStatus(filter)) throw rentalFailure(400, 'Choose a rental status.')
      const size = combined && input.pageSize !== undefined ? Number(input.pageSize) : 25
      if (!isRentalPageSize(size)) throw rentalFailure(400, 'Choose a valid rental page size.')
      const sort = combined ? input.sort || '' : ''
      const direction = combined ? input.direction || 'desc' : 'desc'
      if ((sort && !isRentalSort(sort)) || !['asc', 'desc'].includes(direction)) throw rentalFailure(400, 'Choose a valid rental sort.')
      if (sort === 'paid' && !canViewSales) throw rentalFailure(403, 'Sales access is required to sort by amount paid.')
      const ordering = isRentalSort(sort)
        ? `${orderSortColumns[sort]} ${direction === 'asc' ? 'ASC' : 'DESC'},`
        : "CASE WHEN $7 IN ('out','today','overdue') THEN o.due_at END,"
      const day = (value: unknown) => {
        const date = rentalText(value, 'date', 10, false)
        if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date)) throw rentalFailure(400, 'Enter a valid date.')
        return date || null
      }
      const matched = `SELECT o.id,o.number,o.currency,o.issued_at,o.due_at,o.customer_name,o.customer_phone,
        CASE WHEN $8::boolean THEN to_jsonb(o)->'checkout_details'->>'method' END AS payment_method,
        CASE WHEN $8::boolean THEN totals.paid END AS paid,
        totals.pieces,totals.outstanding,totals.deposits,totals.deposit_held,totals.refund_pending,
        totals.outstanding>0 AND o.due_at<now() AS overdue
        FROM rental_orders o CROSS JOIN LATERAL (
          SELECT count(*) AS pieces,count(*) FILTER (WHERE returned_at IS NULL) AS outstanding,
            COALESCE(sum(rental_fee+tax+deposit),0) AS paid,COALESCE(sum(deposit),0) AS deposits,
            COALESCE(sum(deposit-retained) FILTER (WHERE refunded_at IS NULL),0) AS deposit_held,
            count(*) FILTER (WHERE returned_at IS NOT NULL AND refunded_at IS NULL AND deposit>retained) AS refund_pending
          FROM rental_lines WHERE company_id=o.company_id AND order_id=o.id
        ) totals WHERE o.company_id=$1
        AND (strpos(lower(concat_ws(' ',o.customer_name,o.customer_phone,'RENT-'||o.number)),lower($2))>0
          OR ($9::boolean AND EXISTS (SELECT 1 FROM rental_lines l
            JOIN rental_units u ON (u.company_id,u.id)=(l.company_id,l.unit_id)
            WHERE l.company_id=o.company_id AND l.order_id=o.id
              AND strpos(lower(concat_ws(' ',u.label,u.barcode)),lower($2))>0)))
        AND ($5::date IS NULL OR o.issued_at >= ($5::date::timestamp AT TIME ZONE 'Asia/Kolkata'))
        AND ($6::date IS NULL OR o.issued_at < (($6::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata'))
        AND CASE $7 WHEN 'out' THEN totals.outstanding>0
          WHEN 'today' THEN totals.outstanding>0 AND (o.due_at AT TIME ZONE 'Asia/Kolkata')::date=(now() AT TIME ZONE 'Asia/Kolkata')::date
          WHEN 'overdue' THEN totals.outstanding>0 AND o.due_at<now()
          WHEN 'returned' THEN totals.outstanding=0
          WHEN 'refund' THEN totals.refund_pending>0 ELSE true END`
      const otherPayment = "(o.payment_method IS NULL OR o.payment_method NOT IN ('Cash','Card','UPI'))"
      const paymentFilter = combined ? `($4='' OR o.payment_method=$4 OR ($4='Other' AND ${otherPayment}))` : "($4='' OR o.payment_method=$4)"
      const pageQuery = `FROM matched o WHERE ${paymentFilter}
        ORDER BY ${ordering} o.issued_at DESC,o.id OFFSET $3 LIMIT $10`
      const params = [companyId, search, (page - 1) * size, method, day(input.from), day(input.to), filter, canViewSales, combined, combined ? size : size + 1]
      if (!combined) return rentalPage((await db.query(`WITH matched AS (${matched}) SELECT o.* ${pageQuery}`, params)).rows, size)

      const { rows: [result] } = await db.query(`WITH matched AS (${matched})
        SELECT to_jsonb(ARRAY(SELECT row_to_json(o) ${pageQuery})) AS rows,
          count(*) FILTER (WHERE ${paymentFilter})::int AS total,
          COALESCE(sum(o.deposit_held) FILTER (WHERE ${paymentFilter}),0) AS deposit_held,
          COALESCE(sum(o.deposits) FILTER (WHERE ${paymentFilter}),0) AS deposits,
          count(*) FILTER (WHERE ${paymentFilter} AND o.refund_pending>0)::int AS refunds_pending,
          CASE WHEN $8::boolean THEN jsonb_build_object(
            'total', COALESCE(sum(o.paid),0),
            'cash', COALESCE(sum(o.paid) FILTER (WHERE o.payment_method='Cash'),0),
            'card', COALESCE(sum(o.paid) FILTER (WHERE o.payment_method='Card'),0),
            'upi', COALESCE(sum(o.paid) FILTER (WHERE o.payment_method='UPI'),0),
            'other', COALESCE(sum(o.paid) FILTER (WHERE ${otherPayment}),0)
          ) END AS payments
        FROM matched o`, params)
      return { ...result, hasMore: page * size < result.total }
    }
    case 'performance': {
      const group = input.group || 'dress'
      const unitId = rentalText(input.unitId, 'dress', 128, false)
      if (!['dress', 'product'].includes(group)) throw rentalFailure(400, 'Choose a performance grouping.')
      return rentalPage((await db.query(`WITH units AS (
        SELECT * FROM rental_units WHERE company_id=$1
          AND strpos(lower(concat_ws(' ',label,barcode)),lower($2))>0
          AND ($5='' OR id::text=$5)
      ), earned AS (
        SELECT l.unit_id,count(*) AS uses,sum(l.rental_fee) AS revenue,sum(l.retained) AS charges
        FROM rental_lines l JOIN units u ON u.id=l.unit_id WHERE l.company_id=$1 GROUP BY l.unit_id
      ), paid AS (
        SELECT c.unit_id,sum(c.amount) AS costs FROM rental_costs c JOIN units u ON u.id=c.unit_id
        WHERE c.company_id=$1 GROUP BY c.unit_id
      )
      SELECT CASE WHEN $4='product' THEN u.product_id ELSE u.id END AS id,
        min(CASE WHEN $4='product' THEN u.product_name ELSE u.label END) AS label,
        CASE WHEN $4='dress' THEN min(u.barcode) END AS barcode,u.currency,count(*) AS pieces,
        sum(COALESCE(e.uses,0)) AS uses,sum(COALESCE(e.revenue,0)) AS revenue,sum(COALESCE(e.charges,0)) AS charges,
        sum(COALESCE(p.costs,0)) AS costs,sum(u.purchase_cost) AS purchase_cost,
        sum(COALESCE(e.revenue,0)+COALESCE(e.charges,0)-COALESCE(p.costs,0)) AS margin,
        sum(COALESCE(e.revenue,0)+COALESCE(e.charges,0)-COALESCE(p.costs,0)-u.purchase_cost) AS profit
      FROM units u LEFT JOIN earned e ON e.unit_id=u.id LEFT JOIN paid p ON p.unit_id=u.id
      GROUP BY 1,u.currency ORDER BY label,id,u.currency OFFSET $3 LIMIT 26`, [...paging, group, unitId])).rows)
    }
    default: throw rentalFailure(400, 'Choose a Rentals view.')
  }
}

function rentalPage(rows: any[], size = 25) {
  return { rows: rows.slice(0, size), hasMore: rows.length > size }
}
