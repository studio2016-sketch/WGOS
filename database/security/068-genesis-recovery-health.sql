-- One-time DBA script after 067; requires SET ROLE authority to function owner.
BEGIN;
CREATE TABLE wgos.genesis_recovery_health(
 run_id uuid NOT NULL,phase text NOT NULL CHECK(phase IN ('STARTED','FINISHED')),
 status text NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 duration_ms bigint,examined integer,restored integer,held integer,http_status integer,
 PRIMARY KEY(run_id,phase),
 CHECK((phase='STARTED' AND status='STARTED' AND duration_ms IS NULL AND examined IS NULL AND restored IS NULL AND held IS NULL AND http_status IS NULL)
 OR (phase='FINISHED' AND status IN ('COMPLETE','DISABLED','UNAVAILABLE','RECONCILIATION_REQUIRED') AND duration_ms IS NOT NULL AND duration_ms>=0 AND examined IS NOT NULL AND examined BETWEEN 0 AND 20 AND restored IS NOT NULL AND restored BETWEEN 0 AND examined AND held IS NOT NULL AND held BETWEEN 0 AND examined-restored AND http_status IS NOT NULL AND ((status IN ('COMPLETE','DISABLED') AND http_status=200) OR (status IN ('UNAVAILABLE','RECONCILIATION_REQUIRED') AND http_status=503)) AND (status<>'COMPLETE' OR restored+held=examined)))
);
REVOKE ALL ON wgos.genesis_recovery_health FROM PUBLIC;
ALTER TABLE wgos.genesis_recovery_health ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.genesis_recovery_health FORCE ROW LEVEL SECURITY;
CREATE TRIGGER recovery_health_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON wgos.genesis_recovery_health FOR EACH STATEMENT EXECUTE FUNCTION wgos.genesis_reject_audit_mutation();
ALTER TABLE wgos.genesis_recovery_health ENABLE ALWAYS TRIGGER recovery_health_immutable;
GRANT SELECT,INSERT ON wgos.genesis_recovery_health TO wgos_genesis_notice_recovery;
CREATE POLICY recovery_health_read ON wgos.genesis_recovery_health FOR SELECT TO wgos_genesis_notice_recovery USING(true);
CREATE POLICY recovery_health_insert ON wgos.genesis_recovery_health FOR INSERT TO wgos_genesis_notice_recovery WITH CHECK(true);
GRANT CREATE ON SCHEMA wgos TO wgos_genesis_notice_recovery;
CREATE FUNCTION wgos.recovery_record_health(p_run uuid,p_phase text,p_status text,p_duration bigint,p_examined integer,p_restored integer,p_held integer,p_http integer)
 RETURNS TABLE(run_id uuid) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 INSERT INTO wgos.genesis_recovery_health AS h(run_id,phase,status,duration_ms,examined,restored,held,http_status)
 SELECT p_run,p_phase,p_status,p_duration,p_examined,p_restored,p_held,p_http
 WHERE p_phase='STARTED' OR (p_phase='FINISHED' AND EXISTS(SELECT 1 FROM wgos.genesis_recovery_health s WHERE s.run_id=p_run AND s.phase='STARTED'))
 ON CONFLICT DO NOTHING RETURNING h.run_id
 $fn$;
ALTER FUNCTION wgos.recovery_record_health(uuid,text,text,bigint,integer,integer,integer,integer) OWNER TO wgos_genesis_notice_recovery;
REVOKE CREATE ON SCHEMA wgos FROM wgos_genesis_notice_recovery;
REVOKE ALL ON FUNCTION wgos.recovery_record_health(uuid,text,text,bigint,integer,integer,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wgos.recovery_record_health(uuid,text,text,bigint,integer,integer,integer,integer) TO wgos_genesis_recovery_caller;
COMMIT;
