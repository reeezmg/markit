// One definition of invoice-date sales and payment-date collections for screen,
// PDF and Excel. Collections mean credit repayments only, not direct sale tenders.
// Daily selects source receipts; financial callers retain posted receipts.
// Both retain original collections and apply reversals on their effective date.
export function billCreditSql(alias = 'b', total = `${alias}.grand_total`) {
  return `(CASE WHEN ${alias}.payment_method='Credit' THEN ${total}::numeric
    WHEN ${alias}.payment_method='Split' THEN (SELECT COALESCE(sum((p->>'amount')::numeric),0)
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(${alias}.split_payments)='array' THEN ${alias}.split_payments ELSE '[]'::jsonb END) p WHERE p->>'method'='Credit')
    ELSE 0 END)`
}

// Timestamps are stored as UTC without a zone; downloads use India calendar days.
export const reportDaySql = (column: string) =>
  `to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD')`;

export function billSalesByDaySql(total: string) {
  return `SELECT ${reportDaySql('b.created_at')} AS date,
    SUM(CASE WHEN b.payment_method='Split' THEN (SELECT COALESCE(SUM((p->>'amount')::numeric),0)
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b.split_payments)='array' THEN b.split_payments ELSE '[]'::jsonb END) p)
      ELSE ${total}::numeric END) AS amount
    FROM bills b WHERE b.company_id=$1 AND b.deleted=false
      AND b.payment_status IN ('PAID','PENDING') AND b.is_markit=false
      AND b.created_at BETWEEN $2 AND $3 AND ($4=true OR b.precedence IS NOT TRUE)
    GROUP BY 1 ORDER BY 1`;
}

export function billSalesSql(total: string, multipleCompanies = false, sourceReceipts = false) {
  const companyScope = multipleCompanies ? '= ANY($1::text[])' : '= $1'
  // Daily activity uses the receipt itself. A reversal's effective date exists
  // only on its journal, so retain that date without requiring an original posting.
  const receiptParts = sourceReceipts ? `
    SELECT p.payment_mode AS method,p.amount
    FROM payments p JOIN bills b ON b.id=p.bill_id AND b.company_id=p.company_id
    WHERE p.company_id ${companyScope} AND p.deleted=false
      AND p.status IN ('POS_CREDIT_RECEIPT','POS_CREDIT_REVERSED')
      AND p.payment_date BETWEEN $2 AND $3 AND ($4=true OR b.precedence IS NOT TRUE)
    UNION ALL
    SELECT p.payment_mode,-p.amount
    FROM payments p JOIN accountant_v2_manual_journals j ON j.company_id=p.company_id AND j.source_id=p.id
      AND j.source_type='ERP_CREDIT_RECEIPT_REVERSAL'
    JOIN bills b ON b.id=p.bill_id AND b.company_id=p.company_id
    WHERE p.company_id ${companyScope} AND p.deleted=false AND p.status='POS_CREDIT_REVERSED'
      AND j.status='PUBLISHED' AND j.deleted_at IS NULL
      AND j.journal_date BETWEEN $2 AND $3 AND ($4=true OR b.precedence IS NOT TRUE)` : `
    SELECT p.payment_mode AS method,
      CASE WHEN j.source_type='ERP_CREDIT_RECEIPT_REVERSAL' THEN -p.amount ELSE p.amount END AS amount
    FROM payments p JOIN accountant_v2_manual_journals j ON j.company_id=p.company_id AND j.source_id=p.id
      AND j.source_type IN ('ERP_CREDIT_RECEIPT','ERP_CREDIT_RECEIPT_REVERSAL')
    JOIN bills b ON b.id=p.bill_id AND b.company_id=p.company_id
    WHERE p.company_id ${companyScope} AND j.status='PUBLISHED' AND j.deleted_at IS NULL
      AND j.journal_date BETWEEN $2 AND $3 AND ($4=true OR b.precedence IS NOT TRUE)`
  return `WITH sales_bills AS (
    SELECT b.payment_method,b.split_payments, ${total} AS report_total
    FROM bills b WHERE b.company_id ${companyScope} AND b.deleted=false
      AND b.payment_status IN ('PAID','PENDING') AND b.is_markit=false
      AND b.created_at BETWEEN $2 AND $3 AND ($4=true OR b.precedence IS NOT TRUE)
  ), sales_parts AS (
    SELECT payment_method AS method,report_total::numeric AS amount
    FROM sales_bills WHERE payment_method IS DISTINCT FROM 'Split'
    UNION ALL
    SELECT p->>'method',(p->>'amount')::numeric FROM sales_bills b,
      LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(b.split_payments)='array' THEN b.split_payments ELSE '[]'::jsonb END) p
    WHERE b.payment_method='Split'
  ), receipt_parts AS (
    ${receiptParts}
  ), sales_totals AS (
    SELECT COALESCE(sum(amount),0) AS total_sales,
      COALESCE(sum(amount) FILTER (WHERE method='Credit'),0) AS credit,
      ${['Cash','UPI','Card','Bank','Cheque'].map(method => `COALESCE(sum(amount) FILTER (WHERE method='${method}'),0) AS ${method.toLowerCase()}`).join(',\n')}
    FROM sales_parts
  ), receipt_totals AS (
    SELECT COALESCE(sum(amount),0) AS total_collections,
      ${['Cash','UPI','Card','Bank','Cheque'].map(method => `COALESCE(sum(amount) FILTER (WHERE method='${method}'),0) AS collected_${method.toLowerCase()}`).join(',\n')}
    FROM receipt_parts
  ) SELECT sales_totals.*,receipt_totals.*${sourceReceipts ? '' : `,receipt_totals.total_collections AS credit_collections,
    ${['cash','upi','card','bank','cheque'].map(method => `receipt_totals.collected_${method} AS credit_collected_${method}`).join(',')}`}
    FROM sales_totals CROSS JOIN receipt_totals`
}
