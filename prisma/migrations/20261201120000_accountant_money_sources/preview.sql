-- Read-only backfill preview. $1 is a company ID, or NULL for all companies.
WITH imports AS MATERIALIZED (
  SELECT company_id,"after"->>'journalId' AS journal_id FROM accountant_v2_accountant_audit
  WHERE resource='transaction-history-import' AND action='imported'
), candidates AS (
  SELECT j.* FROM accountant_v2_manual_journals j
  LEFT JOIN accountant_v2_manual_journals parent ON parent.id=j.reversed_from_id AND parent.company_id=j.company_id
  WHERE ($1::text IS NULL OR j.company_id=$1)
    AND (COALESCE(parent.source_type,j.source_type) IN ('MONEY_RECEIVE','MONEY_PAY','LEGACY_MONEY_RECEIVE','LEGACY_MONEY_PAY')
      OR EXISTS(SELECT 1 FROM imports i WHERE i.company_id=j.company_id AND i.journal_id=COALESCE(parent.id,j.id)))
)
SELECT j.id,j.company_id,j.entry_number AS document_number,j.journal_date AS transaction_date,
  CASE m.side WHEN 'DEBIT' THEN 'RECEIVE' ELSE 'PAY' END AS direction,
  m.account_id AS money_account_id,p.account_id AS purpose_account_id,m.amount,j.currency,j.exchange_rate,
  j.status,j.deleted_at,j.reversed_from_id,
  counts.lines=2 AND counts.money_lines=1 AND m.amount=p.amount AND m.side<>p.side AND m.amount=j.total AND m.amount>0 AS supported
FROM candidates j
LEFT JOIN LATERAL (
  SELECT count(*) AS lines,count(*) FILTER(WHERE a.account_type IN ('CASH','BANK')) AS money_lines
  FROM accountant_v2_manual_journal_lines l JOIN accountant_v2_accounting_accounts a ON a.id=l.account_id AND a.company_id=l.company_id
  WHERE l.journal_id=j.id AND l.company_id=j.company_id AND l.deleted_at IS NULL
) counts ON true
LEFT JOIN LATERAL (
  SELECT l.* FROM accountant_v2_manual_journal_lines l JOIN accountant_v2_accounting_accounts a ON a.id=l.account_id AND a.company_id=l.company_id
  WHERE l.journal_id=j.id AND l.company_id=j.company_id AND l.deleted_at IS NULL AND a.account_type IN ('CASH','BANK') ORDER BY l.id LIMIT 1
) m ON true
LEFT JOIN LATERAL (
  SELECT * FROM accountant_v2_manual_journal_lines l
  WHERE l.journal_id=j.id AND l.company_id=j.company_id AND l.deleted_at IS NULL AND l.id<>m.id ORDER BY l.id LIMIT 1
) p ON true
