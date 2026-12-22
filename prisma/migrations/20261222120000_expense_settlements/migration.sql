-- A paid expense with a settlement journal keeps its original accrual.
-- Existing paid expenses without recorded settlements retain their original posting.
DO $expense_settlement$
DECLARE
  definition text := pg_get_functiondef('accountant_v2_sync_erp(text,text,text,boolean)'::regprocedure);
  old_branch text := $branch$role:=CASE WHEN upper(doc->>'status')<>'PAID' THEN 'expensePayable'$branch$;
  new_branch text := $branch$role:=CASE WHEN upper(doc->>'status')<>'PAID' OR EXISTS (
      SELECT 1 FROM accountant_v2_manual_journals p WHERE p.company_id=c
        AND p.source_type='ERP_EXPENSE_PAYMENT' AND p.source_id=sid
        AND p.status='PUBLISHED' AND p.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM accountant_v2_manual_journals r WHERE r.company_id=c
            AND r.reversed_from_id=p.id AND r.source_type='ERP_EXPENSE_PAYMENT_REVERSAL'
            AND r.status='PUBLISHED' AND r.deleted_at IS NULL
        )
    ) THEN 'expensePayable'$branch$;
BEGIN
  IF strpos(definition,'expense-settlement-v1')>0 THEN RETURN; END IF;
  IF strpos(definition,'source-posting-edits-v1')=0
    OR (length(definition)-length(replace(definition,old_branch,'')))/length(old_branch)<>1 THEN
    RAISE EXCEPTION 'Unknown Expense posting function; refusing a partial settlement upgrade';
  END IF;
  EXECUTE replace(definition,old_branch,'-- expense-settlement-v1'||E'\n     '||new_branch);
END $expense_settlement$;
