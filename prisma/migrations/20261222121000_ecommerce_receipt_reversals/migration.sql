DO $ecommerce_receipt_reversals$
DECLARE
  definition text := pg_get_functiondef('accountant_v2_sync_ecommerce(text,text,boolean)'::regprocedure);
  old_filter text := $filter$signature->'metadata'->>'action'='RECEIPT';$filter$;
  new_filter text := $filter$signature->'metadata'->>'action' IN ('RECEIPT','RECEIPT_REVERSAL');$filter$;
BEGIN
  IF strpos(definition,'net-ecommerce-receipts-v1')>0 THEN RETURN; END IF;
  IF (length(definition)-length(replace(definition,old_filter,'')))/length(old_filter)<>1 THEN
    RAISE EXCEPTION 'Unknown ecommerce receipt filter; refusing a partial receipt reversal upgrade';
  END IF;
  EXECUTE replace(definition,old_filter,new_filter||' -- net-ecommerce-receipts-v1');
END $ecommerce_receipt_reversals$;
