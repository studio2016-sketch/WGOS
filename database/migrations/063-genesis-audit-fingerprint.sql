CREATE FUNCTION wgos.genesis_audit_fingerprint() RETURNS TABLE(table_name text,row_count bigint,digest text)
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog SET timezone='UTC' AS $$
 DECLARE t text;
 BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolbypassrls) THEN RAISE EXCEPTION 'COMPLETE_AUDIT_ACCESS_REQUIRED' USING ERRCODE='42501'; END IF;
 FOREACH t IN ARRAY ARRAY['genesis_automation_audit','genesis_master_audit','genesis_master_changes','genesis_review_audit'] LOOP
 EXECUTE format('SELECT count(*) FROM (SELECT 1 FROM wgos.%I LIMIT 10001) x',t) INTO row_count;
 IF row_count>10000 THEN RAISE EXCEPTION 'AUDIT_CHECKPOINT_LIMIT'; END IF;
 EXECUTE format('SELECT count(*),encode(sha256(convert_to(coalesce(string_agg(encode(sha256(convert_to(to_jsonb(x)::text,''UTF8'')),''hex''),'''' ORDER BY x.id),''''),''UTF8'')),''hex'') FROM (SELECT * FROM wgos.%I ORDER BY id LIMIT 10001) x',t) INTO row_count,digest;
 IF row_count>10000 THEN RAISE EXCEPTION 'AUDIT_CHECKPOINT_LIMIT'; END IF;
 table_name:=t; RETURN NEXT;
 END LOOP;
 END; $$;
REVOKE ALL ON FUNCTION wgos.genesis_audit_fingerprint() FROM PUBLIC;
