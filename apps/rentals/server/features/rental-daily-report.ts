import type { PoolClient } from 'pg'
import { rentalFailure, rentalText } from './rental-input'

export async function readRentalDailyReport(db: PoolClient, companyId: string, value: unknown) {
  const date = rentalText(value, 'report date', 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000-') ||
    !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
    throw rentalFailure(400, 'Enter a valid report date.')
  }

  const { rows } = await db.query(`WITH day AS (
    SELECT $2::date::timestamp AT TIME ZONE 'Asia/Kolkata' AS starts_at,
      ($2::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata' AS ends_at
  ), checkouts AS (
    SELECT o.currency,count(DISTINCT o.id)::int AS bookings,count(l.id)::int AS issued,
      sum(l.rental_fee) AS fees,sum(l.tax) AS tax,sum(l.deposit) AS deposits
    FROM rental_orders o
    JOIN rental_lines l ON (l.company_id,l.order_id)=(o.company_id,o.id)
    CROSS JOIN day
    WHERE o.company_id=$1 AND o.issued_at>=day.starts_at AND o.issued_at<day.ends_at
    GROUP BY o.currency
  ), check_ins AS (
    SELECT o.currency,count(*)::int AS returned,sum(l.retained) AS deductions
    FROM rental_lines l
    JOIN rental_orders o ON (o.company_id,o.id)=(l.company_id,l.order_id)
    CROSS JOIN day
    WHERE l.company_id=$1 AND l.returned_at>=day.starts_at AND l.returned_at<day.ends_at
    GROUP BY o.currency
  ), refunds AS (
    SELECT currency,
      sum(total) FILTER (WHERE source_type='RENTAL_REFUND') AS paid,
      sum(total) FILTER (WHERE source_type='RENTAL_REFUND_REVERSAL') AS reversed
    FROM accountant_v2_manual_journals
    WHERE company_id=$1 AND journal_date=$2::date AND status='PUBLISHED' AND deleted_at IS NULL
      AND source_type IN ('RENTAL_REFUND','RENTAL_REFUND_REVERSAL')
    GROUP BY currency
  )
  SELECT currency,COALESCE(c.bookings,0) AS bookings,COALESCE(c.issued,0) AS issued,
    COALESCE(r.returned,0) AS returned,COALESCE(c.fees,0) AS rental_fees,COALESCE(c.tax,0) AS tax,
    COALESCE(c.deposits,0) AS deposits_collected,COALESCE(c.fees+c.tax+c.deposits,0) AS checkout_paid,
    COALESCE(r.deductions,0) AS deposits_retained,COALESCE(f.paid,0) AS refunds_paid,
    COALESCE(f.reversed,0) AS refunds_reversed
  FROM checkouts c FULL JOIN check_ins r USING (currency)
  FULL JOIN refunds f USING (currency)
  ORDER BY currency`, [companyId, date])
  return { date, rows }
}
