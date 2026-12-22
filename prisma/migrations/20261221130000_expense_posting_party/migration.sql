-- Keep expense party dimensions in the native writer, including history rebuilds.
-- This function-only migration does not rewrite existing journals.
CREATE OR REPLACE FUNCTION accountant_v2_erp_parties(c text, kind text, doc jsonb, previous jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql AS $parties$
DECLARE
  result jsonb := '{}';
  role text;
  ident text;
  label text;
  expense_user text := CASE WHEN kind='EXPENSE' THEN nullif(doc->>'from_id','') END;
  expense_distributor text := CASE WHEN kind='EXPENSE' AND expense_user IS NULL THEN nullif(doc->>'distributor_id','') END;
BEGIN
  FOR role,ident IN SELECT * FROM (VALUES
    ('client',CASE WHEN kind='BILL' OR (kind='EXPENSE' AND expense_user IS NULL AND expense_distributor IS NULL)
      THEN doc->>'client_id' END),
    ('user',CASE WHEN kind='BILL' THEN doc->>'user_id' ELSE expense_user END),
    ('distributor',expense_distributor),
    ('creditUser',CASE WHEN kind='BILL' THEN doc->>'credit_user_id' END),
    ('creditAccount',CASE WHEN kind='BILL' THEN doc->>'account_id' END)
  ) AS links(role,ident) LOOP
    IF ident IS NULL OR ident='' THEN CONTINUE; END IF;
    -- Keep the original label for an unchanged, already-validated party.
    IF previous->role->>'id'=ident THEN
      result:=result||jsonb_build_object(role,previous->role);
      CONTINUE;
    END IF;
    IF role='creditAccount' THEN
      SELECT name INTO label FROM accounts WHERE id=ident AND company_id=c;
    ELSIF role='client' THEN
      SELECT cl.name INTO label FROM company_clients cc JOIN clients cl ON cl.id=cc.client_id
        WHERE cc.company_id=c AND cc.client_id=ident;
    ELSIF role='distributor' THEN
      SELECT d.name INTO label FROM distributor_companies dc JOIN distributors d ON d.id=dc.distributor_id
        WHERE dc.company_id=c AND dc.distributor_id=ident;
    ELSE
      SELECT cu.name INTO label FROM company_users cu WHERE cu.company_id=c AND cu.user_id=ident;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'ERP % does not belong to this company',role; END IF;
    result:=result||jsonb_build_object(role,jsonb_build_object('id',ident,'name',COALESCE(NULLIF(label,''),ident)));
  END LOOP;
  RETURN result;
END $parties$;

-- Preserve installed source selection, account mappings, locks and journal identity.
DO $expense_posting$
DECLARE
  definition text := pg_get_functiondef('accountant_v2_sync_erp(text,text,text,boolean)'::regprocedure);
  line_insert text := '(INSERT INTO accountant_v2_manual_journal_lines\([^)]*source_parties),updated_at\)([[:space:]]*VALUES\([^;]*?,parties),now\(\)\)';
  line_upsert text := 'source_parties=EXCLUDED.source_parties,updated_at=EXCLUDED.updated_at';
BEGIN
  IF strpos(definition,'expense-posting-party-v1')>0 THEN RETURN; END IF;
  IF strpos(definition,'source-posting-edits-v1')=0
    OR (SELECT count(*) FROM regexp_matches(definition,line_insert,'g'))<>1
    OR (length(definition)-length(replace(definition,line_upsert,'')))/length(line_upsert)<>1 THEN
    RAISE EXCEPTION 'Unknown ERP source posting body, refusing partial party update';
  END IF;
  definition:=regexp_replace(definition,line_insert,
    '\1,distributor_id,updated_at)\2,parties->''distributor''->>''id'',now())');
  definition:=replace(definition,line_upsert,
    'source_parties=EXCLUDED.source_parties,distributor_id=EXCLUDED.distributor_id,updated_at=EXCLUDED.updated_at');
  definition:=replace(definition,'-- source-posting-edits-v1',
    '-- source-posting-edits-v1'||E'\n-- expense-posting-party-v1');
  EXECUTE definition;
END $expense_posting$;
