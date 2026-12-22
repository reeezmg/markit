import { accountantPrisma as db, context } from './context';

/** Runs on the request-local financial transaction; failures roll back both. */
export async function syncMoneySource(journalId: string) {
  await db.$queryRawUnsafe('SELECT accountant_v2_sync_money_source($1,$2)::text AS synced', context().companyId, journalId);
}

export async function listMoneySources(page: number, search: string) {
  const companyId = context().companyId;
  const where = `s.company_id=$1 AND s.deleted_at IS NULL AND s.reversed_from_id IS NULL
    AND ($2='' OR s.document_number ILIKE '%'||$2||'%' OR COALESCE(s.reference_number,'') ILIKE '%'||$2||'%' OR s.note ILIKE '%'||$2||'%')`;
  // The source synchronizer projects the original party kinds. Investor links
  // use the existing investor JSON on the cash/bank journal line.
  const [rows, totals] = await Promise.all([
    db.$queryRawUnsafe(`SELECT s.id,s.document_number AS "entryNumber",s.transaction_date AS "transactionDate",
      s.direction,s.money_account_id AS "moneyAccountId",s.purpose_account_id AS "purposeAccountId",
      a.name AS "moneyAccountName",s.amount::text,s.currency,s.reference_number AS "referenceNumber",s.note,
      COALESCE(s.party_kind,CASE WHEN investor.party->>'id' IS NOT NULL THEN 'investor' END) AS "partyKind",
      COALESCE(s.party_id,investor.party->>'id') AS "partyId",COALESCE(s.party_name,investor.party->>'name') AS "partyName",
      s.status,s.imported,
      (SELECT COALESCE(json_agg(json_build_object('id',r.id,'entryNumber',r.document_number)),'[]'::json)
        FROM accountant_v2_money_sources r WHERE r.company_id=s.company_id AND r.reversed_from_id=s.id
          AND r.status='PUBLISHED' AND r.deleted_at IS NULL) AS reversals
      FROM accountant_v2_money_sources s JOIN accountant_v2_accounting_accounts a ON a.id=s.money_account_id AND a.company_id=s.company_id
      LEFT JOIN LATERAL (
        SELECT l.source_parties->'investor' AS party
        FROM accountant_v2_manual_journal_lines l
        WHERE s.party_kind IS NULL AND l.company_id=s.company_id AND l.journal_id=s.id
          AND l.account_id=s.money_account_id AND l.deleted_at IS NULL AND l.source_parties ? 'investor'
        LIMIT 1
      ) investor ON true
      WHERE ${where} ORDER BY s.transaction_date DESC,s.created_at DESC,s.id DESC LIMIT 20 OFFSET $3`, companyId, search, (page-1)*20),
    db.$queryRawUnsafe(`SELECT count(*)::int AS total FROM accountant_v2_money_sources s WHERE ${where}`, companyId, search),
  ]);
  return { data: rows.map((row: any) => ({ ...row, amount: Number(row.amount) })), total: totals[0].total };
}
