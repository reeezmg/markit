-- Local preparation only. Apply separately after explicit database authorization.
-- Authoritative contract: schema.zmodel Item/StockTransfer/StockTransferCatalogLink.
BEGIN;
ALTER TABLE items ADD COLUMN transferred_in_qty integer NOT NULL DEFAULT 0 CHECK (transferred_in_qty >= 0);
ALTER TABLE items ADD COLUMN transferred_out_qty integer NOT NULL DEFAULT 0 CHECK (transferred_out_qty >= 0);

CREATE TABLE stock_transfers (
 id text PRIMARY KEY,
 company_id text NOT NULL,
 source_company_id text NOT NULL,
 destination_company_id text NOT NULL,
 request_key text NOT NULL,
 signature text NOT NULL,
 reference text NOT NULL UNIQUE,
 note text NOT NULL DEFAULT '',
 created_by text NOT NULL,
 snapshot jsonb NOT NULL,
 created_at timestamptz(3) NOT NULL DEFAULT now(),
 updated_at timestamptz(3) NOT NULL DEFAULT now(),
 UNIQUE(company_id, request_key),
 CHECK(source_company_id <> destination_company_id)
);
CREATE INDEX stock_transfers_company_id_created_at_idx ON stock_transfers(company_id, created_at);
CREATE TABLE stock_transfer_catalog_links (
 id text PRIMARY KEY,
 head_office_id text NOT NULL,
 company_id text NOT NULL,
 kind text NOT NULL,
 family_id text NOT NULL,
 record_id text NOT NULL,
 created_at timestamptz(3) NOT NULL DEFAULT now(),
 updated_at timestamptz(3) NOT NULL DEFAULT now(),
 UNIQUE(head_office_id, kind, record_id),
 UNIQUE(head_office_id, kind, family_id, company_id)
);

-- Branch copies share the original physical label. The registry remains globally
-- unique; copies are resolved through their company-scoped items and lineage.
CREATE OR REPLACE FUNCTION generate_item_barcode() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE existing_barcode text; number_part int; prefix text := ''; base int := 999999;
 temp_num int; store_code int;
BEGIN
 IF current_setting('markit.stock_transfer',true)='on' AND NULLIF(NEW.barcode,'') IS NOT NULL THEN
   RETURN NEW;
 END IF;
 SELECT storecode, barcode_counter INTO store_code, number_part FROM companies
   WHERE id=NEW.company_id FOR UPDATE;
 SELECT barcode INTO existing_barcode FROM items WHERE company_id=NEW.company_id
   AND variant_id=NEW.variant_id AND size IS NOT DISTINCT FROM NEW.size
   AND barcode IS NOT NULL ORDER BY created_at,id LIMIT 1;
 IF existing_barcode IS NULL THEN
   SELECT barcode INTO existing_barcode FROM variant_size_barcodes
     WHERE variant_id=NEW.variant_id AND size IS NOT DISTINCT FROM NEW.size LIMIT 1;
 END IF;
 IF existing_barcode IS NOT NULL THEN NEW.barcode:=existing_barcode; RETURN NEW; END IF;
 temp_num := (number_part - 1) / base;
 WHILE temp_num >= 0 LOOP
   prefix := CHR(65 + (temp_num % 26)) || prefix;
   temp_num := (temp_num / 26)::int - 1;
 END LOOP;
 NEW.barcode := store_code::text || prefix || LPAD((number_part % base)::text,6,'0');
 INSERT INTO variant_size_barcodes(variant_id,size,barcode) VALUES(NEW.variant_id,NEW.size,NEW.barcode);
 UPDATE companies SET barcode_counter=barcode_counter+1 WHERE id=NEW.company_id;
 RETURN NEW;
END;
$$;

-- Reconcile pre-existing differences before changing quantities. Subsequent
-- transfer journals then explain the stock delta without a P&L adjustment.
CREATE FUNCTION branch_stock_transfer_prepare(s text,d text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c text;
BEGIN
 IF to_regclass('public.accountant_v2_stock_control') IS NULL THEN RETURN; END IF;
 FOR c IN SELECT value FROM unnest(ARRAY[s,d]) value ORDER BY value LOOP
   IF EXISTS(SELECT 1 FROM accountant_v2_stock_control WHERE company_id=c AND enabled) THEN
     PERFORM accountant_v2_sync_stock(c);
   END IF;
 END LOOP;
END;
$$;

CREATE FUNCTION branch_stock_transfer_post(t text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE doc stock_transfers; c text; peer text; outgoing boolean; cfg record;
 clear_id text; jid text; currency_code text; total_value numeric; group_row record;
 stock_rows jsonb; entry_notes text; account_name text; account_kind text; account_category text;
BEGIN
 SELECT * INTO STRICT doc FROM stock_transfers WHERE id=t;
 IF to_regclass('public.accountant_v2_stock_control') IS NULL THEN RETURN; END IF;
 FOR c IN SELECT value FROM unnest(ARRAY[doc.source_company_id,doc.destination_company_id]) value ORDER BY value LOOP
   SELECT * INTO cfg FROM accountant_v2_stock_control WHERE company_id=c AND enabled FOR UPDATE;
   IF NOT FOUND THEN CONTINUE; END IF;
   PERFORM pg_advisory_xact_lock(hashtext('accountant-v2:'||c));
   outgoing:=c=doc.source_company_id;
   peer:=CASE WHEN outgoing THEN doc.destination_company_id ELSE doc.source_company_id END;
   SELECT COALESCE(currency,'INR') INTO currency_code FROM companies WHERE id=c;
   jid:='c'||substr(md5(t||':stock-transfer:'||c),1,24);
   IF EXISTS(SELECT 1 FROM accountant_v2_manual_journals WHERE id=jid) THEN CONTINUE; END IF;
   SELECT COALESCE(jsonb_agg(to_jsonb(g) ORDER BY g.account_id),'[]') INTO stock_rows FROM (
     SELECT snap->>'account_id' account_id,round(sum((line->>'quantity')::numeric*(line->>'unitCost')::numeric),2) amount
     FROM jsonb_array_elements(doc.snapshot->'lines') line
     JOIN items i ON i.company_id=c AND i.id=CASE WHEN outgoing THEN line->>'id' ELSE line->>'destinationItemId' END
     JOIN variants v ON v.id=i.variant_id AND v.company_id=c
     JOIN jsonb_array_elements(accountant_v2_stock_snapshot(c)) snap ON snap->>'product_id'=v.product_id
     GROUP BY snap->>'account_id'
   ) g WHERE g.amount>0;
   SELECT COALESCE(sum((value->>'amount')::numeric),0) INTO total_value FROM jsonb_array_elements(stock_rows);
   IF total_value=0 THEN CONTINUE; END IF;
   PERFORM accountant_v2_distributor_check_date(c,localtimestamp,false);
   clear_id:='c'||substr(md5(c||':stock-transfer-clearing:'||peer||':'||outgoing::text),1,24);
   account_kind:=CASE WHEN outgoing THEN 'OTHER_CURRENT_ASSET' ELSE 'OTHER_CURRENT_LIABILITY' END;
   account_category:=CASE WHEN outgoing THEN 'ASSET' ELSE 'LIABILITY' END;
   SELECT (CASE WHEN outgoing THEN 'Stock due from ' ELSE 'Stock due to ' END)||name INTO account_name FROM companies WHERE id=peer;
   INSERT INTO accountant_v2_accounting_accounts(id,company_id,name,category,account_type,currency,is_system,is_active,code,description,updated_at)
     VALUES(clear_id,c,account_name,account_category::"AccountantAccountingAccountCategory",account_kind::"AccountantAccountingAccountType",
       currency_code,true,true,'ST-'||substr(md5(peer||':'||outgoing::text),1,16),'Interbranch stock transfer clearing',now()) ON CONFLICT(id) DO NOTHING;
   IF NOT EXISTS(SELECT 1 FROM accountant_v2_accounting_accounts WHERE id=clear_id AND company_id=c AND is_active AND deleted_at IS NULL
     AND account_type::text=account_kind AND category::text=account_category) THEN
     RAISE EXCEPTION 'Activate the matching interbranch stock clearing account before transferring';
   END IF;
   entry_notes:=CASE WHEN outgoing THEN 'Stock sent: ' ELSE 'Stock received: ' END||doc.reference;
   INSERT INTO accountant_v2_manual_journals(id,company_id,entry_number,journal_date,reference_number,notes,currency,total,status,published_at,is_system_generated,source_type,source_id,created_by_id,updated_at)
     VALUES(jid,c,doc.reference,localtimestamp,doc.reference,entry_notes,currency_code,total_value,'PUBLISHED',now(),true,'BRANCH_STOCK_TRANSFER',t,doc.created_by,now());
   FOR group_row IN SELECT * FROM jsonb_to_recordset(stock_rows) x(account_id text,amount numeric) LOOP
     IF NOT EXISTS(SELECT 1 FROM accountant_v2_accounting_accounts WHERE id=group_row.account_id AND company_id=c AND account_type='STOCK' AND is_active AND deleted_at IS NULL) THEN
       RAISE EXCEPTION 'Configure an active stock account before transferring';
     END IF;
     INSERT INTO accountant_v2_manual_journal_lines(id,company_id,journal_id,account_id,side,amount,description,updated_at)
       VALUES('c'||substr(md5(jid||':'||group_row.account_id),1,24),c,jid,group_row.account_id,
         (CASE WHEN outgoing THEN 'CREDIT' ELSE 'DEBIT' END)::"AccountantJournalEntrySide",group_row.amount,entry_notes,now());
   END LOOP;
   INSERT INTO accountant_v2_manual_journal_lines(id,company_id,journal_id,account_id,side,amount,description,updated_at)
     VALUES('c'||substr(md5(jid||':clearing'),1,24),c,jid,clear_id,
       (CASE WHEN outgoing THEN 'DEBIT' ELSE 'CREDIT' END)::"AccountantJournalEntrySide",total_value,entry_notes,now());
   INSERT INTO accountant_v2_accountant_audit(id,company_id,"userId",action,resource,"resourceId","after",updated_at)
     VALUES('c'||substr(md5(jid||':audit'),1,24),c,doc.created_by,'transfer','branch-stock-transfer',jid,
       jsonb_build_object('transferId',t,'reference',doc.reference,'peerCompanyId',peer,'outgoing',outgoing,'stockAccounts',stock_rows,'clearingAccountId',clear_id,'transfer',doc.snapshot),now());
 END LOOP;
END;
$$;
COMMIT;
