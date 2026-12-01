// Reference SELECT before filtering candidate journals ahead of their lines.
// Kept only for read-only result-parity checks, never used by the application.
export function previousMoneySql(filtered: boolean) {
  return `SELECT id,name,type,kind,party,side,SUM(amount)::text AS amount FROM (SELECT a.id,a.name,a.account_type::text AS type,
    CASE WHEN COALESCE(parent.source_type,j.source_type)='ACCOUNT_TRANSFER' THEN 'transfer'
      WHEN COALESCE(parent.source_type,j.source_type) IN ('INVESTOR','LEGACY_INVESTOR','INVESTOR_REVERSAL') THEN 'investment' ELSE 'money' END AS kind,
    CASE WHEN l.distributor_id IS NOT NULL THEN 'SUPPLIER' WHEN l.source_parties ? 'user' THEN 'EMPLOYEE'
      WHEN l.source_parties ? 'client' THEN 'CUSTOMER' ELSE COALESCE(audit."after"->'sourceRow'->>'party_type','OTHER') END AS party,
    l.side,round(l.amount*j.exchange_rate,2) AS amount
    FROM accountant_v2_manual_journal_lines l JOIN accountant_v2_manual_journals j ON j.id=l.journal_id AND j.company_id=l.company_id
    JOIN accountant_v2_accounting_accounts a ON a.id=l.account_id AND a.company_id=l.company_id
    LEFT JOIN accountant_v2_manual_journals parent ON parent.id=j.reversed_from_id AND parent.company_id=j.company_id
    LEFT JOIN accountant_v2_accountant_audit audit ON audit.company_id=j.company_id AND audit.resource='transaction-history-import'
      AND audit.action='imported' AND audit."after"->>'journalId'=COALESCE(parent.id,j.id)
    WHERE l.company_id=ANY($1::text[]) AND j.company_id=ANY($1::text[]) AND j.status='PUBLISHED'
      AND j.deleted_at IS NULL AND l.deleted_at IS NULL AND j.journal_date BETWEEN $2 AND $3
      AND (a.account_type IN ('CASH','BANK') OR COALESCE(parent.source_type,j.source_type)='ACCOUNT_TRANSFER')
      AND (COALESCE(parent.source_type,j.source_type) IN ('ACCOUNT_TRANSFER','MONEY_RECEIVE','MONEY_PAY','LEGACY_MONEY_RECEIVE','LEGACY_MONEY_PAY','INVESTOR','LEGACY_INVESTOR','INVESTOR_REVERSAL') OR audit.id IS NOT NULL)
  ) activity ${filtered ? 'WHERE kind=$4 ' : ''}GROUP BY id,name,type,kind,party,side ORDER BY id,kind,party,side`;
}
