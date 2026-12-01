-- PREPARED ONLY. Requires separate database-application authorization.
-- Existing journals/lines are never rewritten by this migration or backfill.
CREATE TABLE accountant_v2_money_sources (
  id text PRIMARY KEY REFERENCES accountant_v2_manual_journals(id) ON DELETE CASCADE ON UPDATE CASCADE,
  company_id text NOT NULL REFERENCES companies(id) ON DELETE CASCADE ON UPDATE CASCADE,
  document_number text NOT NULL,
  transaction_date timestamp(3) NOT NULL,
  direction text NOT NULL CHECK (direction IN ('RECEIVE','PAY')),
  money_account_id text NOT NULL REFERENCES accountant_v2_accounting_accounts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  purpose_account_id text NOT NULL REFERENCES accountant_v2_accounting_accounts(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  amount numeric(18,2) NOT NULL CHECK (amount>0),
  currency text NOT NULL DEFAULT 'INR',
  exchange_rate numeric(18,6) NOT NULL DEFAULT 1 CHECK (exchange_rate>0),
  reference_number text,
  note text NOT NULL DEFAULT '',
  party_kind text, party_id text, party_name text,
  status "AccountantManualJournalStatus" NOT NULL DEFAULT 'PUBLISHED',
  reversed_from_id text,
  imported boolean NOT NULL DEFAULT false,
  created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at timestamp(3),
  UNIQUE(company_id,document_number),
  CHECK (money_account_id<>purpose_account_id)
);
CREATE INDEX accountant_v2_money_sources_company_date_status_idx
  ON accountant_v2_money_sources(company_id,transaction_date,status);
CREATE INDEX accountant_v2_money_sources_company_id_reversed_from_id_idx
  ON accountant_v2_money_sources(company_id,reversed_from_id);

CREATE FUNCTION accountant_v2_sync_money_source(p_company text,p_journal text,p_adopted boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  j accountant_v2_manual_journals%ROWTYPE;
  m record; purpose record; v_count integer; v_money_count integer;
  v_parent_type text; v_imported boolean; v_kind text; v_person_id text; v_name text;
BEGIN
  SELECT * INTO j FROM accountant_v2_manual_journals WHERE id=p_journal AND company_id=p_company;
  IF NOT FOUND THEN RETURN; END IF;
  IF EXISTS(SELECT 1 FROM accountant_v2_money_sources WHERE id=j.id AND company_id<>j.company_id) THEN
    RAISE EXCEPTION 'Receive/Pay documents cannot move between companies';
  END IF;
  SELECT source_type INTO v_parent_type FROM accountant_v2_manual_journals
    WHERE id=j.reversed_from_id AND company_id=j.company_id;
  -- Ordinary sales/expense journals do not scan import audit history.
  IF NOT p_adopted AND COALESCE(v_parent_type,j.source_type,'') NOT IN ('MONEY_RECEIVE','MONEY_PAY','LEGACY_MONEY_RECEIVE','LEGACY_MONEY_PAY')
    AND NOT EXISTS(SELECT 1 FROM accountant_v2_money_sources WHERE id=j.id AND company_id=j.company_id) THEN RETURN; END IF;
  SELECT EXISTS(SELECT 1 FROM accountant_v2_accountant_audit a
    WHERE a.company_id=j.company_id AND a.resource='transaction-history-import' AND a.action='imported'
      AND a."after"->>'journalId'=COALESCE(j.reversed_from_id,j.id)) INTO v_imported;
  IF COALESCE(v_parent_type,j.source_type,'') NOT IN ('MONEY_RECEIVE','MONEY_PAY','LEGACY_MONEY_RECEIVE','LEGACY_MONEY_PAY')
    AND NOT v_imported THEN
    UPDATE accountant_v2_money_sources SET deleted_at=COALESCE(deleted_at,CURRENT_TIMESTAMP),updated_at=CURRENT_TIMESTAMP
      WHERE id=j.id AND company_id=j.company_id;
    RETURN;
  END IF;
  IF j.deleted_at IS NOT NULL OR j.status<>'PUBLISHED' THEN
    UPDATE accountant_v2_money_sources SET deleted_at=j.deleted_at,status=j.status,updated_at=CURRENT_TIMESTAMP
      WHERE id=j.id AND company_id=j.company_id;
    RETURN;
  END IF;
  SELECT count(*),count(*) FILTER(WHERE a.account_type IN ('CASH','BANK')) INTO v_count,v_money_count
    FROM accountant_v2_manual_journal_lines l JOIN accountant_v2_accounting_accounts a
      ON a.id=l.account_id AND a.company_id=l.company_id
    WHERE l.journal_id=j.id AND l.company_id=j.company_id AND l.deleted_at IS NULL;
  IF v_count<>2 OR v_money_count<>1 THEN
    RAISE EXCEPTION 'Receive/Pay journal % requires one cash/bank and one balancing line; review before applying',j.id;
  END IF;
  SELECT l.* INTO m FROM accountant_v2_manual_journal_lines l JOIN accountant_v2_accounting_accounts a
    ON a.id=l.account_id AND a.company_id=l.company_id
    WHERE l.journal_id=j.id AND l.company_id=j.company_id AND l.deleted_at IS NULL AND a.account_type IN ('CASH','BANK');
  SELECT * INTO purpose FROM accountant_v2_manual_journal_lines
    WHERE journal_id=j.id AND company_id=j.company_id AND deleted_at IS NULL AND id<>m.id;
  IF m.amount<>purpose.amount OR m.side=purpose.side OR m.amount<=0 OR m.amount<>j.total THEN
    RAISE EXCEPTION 'Receive/Pay journal % is not a balanced two-line document',j.id;
  END IF;
  IF m.distributor_id IS NOT NULL THEN
    v_kind:='distributor';v_person_id:=m.distributor_id;
    SELECT d.name INTO v_name FROM distributors d JOIN distributor_companies dc ON dc.distributor_id=d.id
      WHERE dc.company_id=j.company_id AND d.id=v_person_id;
  ELSIF m.party_id IS NOT NULL THEN
    v_kind:='contact';v_person_id:=m.party_id;
    SELECT name INTO v_name FROM accountant_v2_accountant_contact WHERE company_id=j.company_id AND id=v_person_id;
  ELSIF m.source_parties ? 'client' THEN
    v_kind:='client';v_person_id:=m.source_parties->'client'->>'id';v_name:=m.source_parties->'client'->>'name';
  ELSIF m.source_parties ? 'user' THEN
    v_kind:='user';v_person_id:=m.source_parties->'user'->>'id';v_name:=m.source_parties->'user'->>'name';
  END IF;
  INSERT INTO accountant_v2_money_sources(id,company_id,document_number,transaction_date,direction,
    money_account_id,purpose_account_id,amount,currency,exchange_rate,reference_number,note,
    party_kind,party_id,party_name,status,reversed_from_id,imported,created_at,updated_at,deleted_at)
  VALUES(j.id,j.company_id,j.entry_number,j.journal_date,CASE m.side WHEN 'DEBIT' THEN 'RECEIVE' ELSE 'PAY' END,
    m.account_id,purpose.account_id,m.amount,j.currency,j.exchange_rate,j.reference_number,j.notes,
    v_kind,v_person_id,COALESCE(v_name,m.description),j.status,j.reversed_from_id,
    v_imported OR COALESCE(v_parent_type,j.source_type,'') LIKE 'LEGACY_%',j.created_at,CURRENT_TIMESTAMP,NULL)
  ON CONFLICT(id) DO UPDATE SET document_number=EXCLUDED.document_number,transaction_date=EXCLUDED.transaction_date,
    direction=EXCLUDED.direction,money_account_id=EXCLUDED.money_account_id,purpose_account_id=EXCLUDED.purpose_account_id,
    amount=EXCLUDED.amount,currency=EXCLUDED.currency,exchange_rate=EXCLUDED.exchange_rate,
    reference_number=EXCLUDED.reference_number,note=EXCLUDED.note,party_kind=EXCLUDED.party_kind,
    party_id=EXCLUDED.party_id,party_name=EXCLUDED.party_name,status=EXCLUDED.status,
    reversed_from_id=EXCLUDED.reversed_from_id,imported=EXCLUDED.imported,updated_at=EXCLUDED.updated_at,deleted_at=EXCLUDED.deleted_at;
END;
$$;

CREATE FUNCTION accountant_v2_money_source_changed() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c text; jid text; child record; old_jid text;
BEGIN
  IF TG_TABLE_NAME='accountant_v2_manual_journals' THEN
    c:=COALESCE(NEW.company_id,OLD.company_id);jid:=COALESCE(NEW.id,OLD.id);
  ELSIF TG_TABLE_NAME='accountant_v2_manual_journal_lines' THEN
    c:=COALESCE(NEW.company_id,OLD.company_id);jid:=COALESCE(NEW.journal_id,OLD.journal_id);
    IF TG_OP='UPDATE' AND (OLD.company_id,OLD.journal_id) IS DISTINCT FROM (NEW.company_id,NEW.journal_id) THEN
      PERFORM accountant_v2_sync_money_source(OLD.company_id,OLD.journal_id);
    END IF;
  ELSE
    IF TG_OP<>'INSERT' AND OLD.resource='transaction-history-import' AND OLD.action='imported' THEN
      old_jid:=OLD."after"->>'journalId';
      PERFORM accountant_v2_sync_money_source(OLD.company_id,old_jid,true);
      FOR child IN SELECT company_id,id FROM accountant_v2_manual_journals WHERE company_id=OLD.company_id AND reversed_from_id=old_jid
      LOOP PERFORM accountant_v2_sync_money_source(child.company_id,child.id,true); END LOOP;
    END IF;
    IF TG_OP='DELETE' OR NEW.resource<>'transaction-history-import' OR NEW.action<>'imported' THEN RETURN NULL; END IF;
    c:=NEW.company_id;jid:=NEW."after"->>'journalId';
  END IF;
  PERFORM accountant_v2_sync_money_source(c,jid,TG_TABLE_NAME='accountant_v2_accountant_audit');
  FOR child IN SELECT company_id,id FROM accountant_v2_manual_journals WHERE company_id=c AND reversed_from_id=jid
  LOOP PERFORM accountant_v2_sync_money_source(child.company_id,child.id,TG_TABLE_NAME='accountant_v2_accountant_audit'); END LOOP;
  RETURN NULL;
END;
$$;
-- Deferred triggers see final balanced lines, including nested Prisma creates and
-- line replacement. Any synchronization failure aborts the financial mutation.
CREATE CONSTRAINT TRIGGER accountant_v2_money_source_journal
  AFTER INSERT OR UPDATE OR DELETE ON accountant_v2_manual_journals DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION accountant_v2_money_source_changed();
CREATE CONSTRAINT TRIGGER accountant_v2_money_source_line
  AFTER INSERT OR UPDATE OR DELETE ON accountant_v2_manual_journal_lines DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION accountant_v2_money_source_changed();
CREATE CONSTRAINT TRIGGER accountant_v2_money_source_import
  AFTER INSERT OR UPDATE OR DELETE ON accountant_v2_accountant_audit DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION accountant_v2_money_source_changed();

-- Backfill only current journals. No archive reads, source journal edits or
-- reposting. Run the entire migration in one transaction after approval.
DO $$ DECLARE row record; BEGIN
  FOR row IN WITH imports AS MATERIALIZED (
    SELECT company_id,"after"->>'journalId' AS journal_id FROM accountant_v2_accountant_audit
      WHERE resource='transaction-history-import' AND action='imported'
  ) SELECT j.company_id,j.id FROM accountant_v2_manual_journals j
    LEFT JOIN accountant_v2_manual_journals parent ON parent.id=j.reversed_from_id AND parent.company_id=j.company_id
    WHERE COALESCE(parent.source_type,j.source_type) IN ('MONEY_RECEIVE','MONEY_PAY','LEGACY_MONEY_RECEIVE','LEGACY_MONEY_PAY')
      OR EXISTS(SELECT 1 FROM imports i WHERE i.company_id=j.company_id AND i.journal_id=COALESCE(parent.id,j.id))
    ORDER BY (j.reversed_from_id IS NOT NULL),j.created_at,j.id
  LOOP PERFORM accountant_v2_sync_money_source(row.company_id,row.id,true); END LOOP;
END $$;
