-- Project the investor snapshot alongside the other Receive / Pay party types.
-- No financial journals, lines, or existing documents are rewritten.
DO $money_source_investor$
DECLARE
  definition text := replace(pg_get_functiondef('accountant_v2_sync_money_source(text,text,boolean)'::regprocedure),E'\r\n',E'\n');
  anchor text := $branch$    v_kind:='user';v_person_id:=m.source_parties->'user'->>'id';v_name:=m.source_parties->'user'->>'name';
  END IF;$branch$;
  replacement text := $branch$    v_kind:='user';v_person_id:=m.source_parties->'user'->>'id';v_name:=m.source_parties->'user'->>'name';
  ELSIF nullif(m.source_parties->'investor'->>'id','') IS NOT NULL THEN
    v_kind:='investor';v_person_id:=m.source_parties->'investor'->>'id';v_name:=m.source_parties->'investor'->>'name';
  END IF;$branch$;
BEGIN
  IF strpos(definition,'money-source-investor-party-v1')>0 THEN RETURN; END IF;
  IF (length(definition)-length(replace(definition,anchor,'')))/length(anchor)<>1 THEN
    RAISE EXCEPTION 'Unknown Receive / Pay party projection, refusing partial update';
  END IF;
  definition:=replace(definition,anchor,'    -- money-source-investor-party-v1'||E'\n'||replacement);
  EXECUTE definition;
END $money_source_investor$;
