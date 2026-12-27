-- One-time DBA provisioning, after 065/066. No login credentials.
BEGIN;
CREATE ROLE wgos_genesis_notice_recovery NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
CREATE ROLE wgos_genesis_recovery_caller NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA wgos TO wgos_genesis_notice_recovery,wgos_genesis_recovery_caller;
GRANT CREATE ON SCHEMA wgos TO wgos_genesis_notice_recovery;
GRANT SELECT(id,brand_id,status,topic) ON wgos.outbox_events TO wgos_genesis_notice_recovery;
GRANT SELECT(outbox_event_id,resolved_at) ON wgos.dead_letter_events TO wgos_genesis_notice_recovery;
GRANT SELECT(brand_id,event_type,channel,recipient_subject,payload,id),INSERT(brand_id,recipient_subject,channel,event_type,status,payload) ON wgos.notification_events TO wgos_genesis_notice_recovery;
GRANT SELECT(auth_user_id,active,role) ON wgos.app_users TO wgos_genesis_notice_recovery;
GRANT SELECT ON wgos.genesis_automation_control,wgos.genesis_workflow_grants,wgos.genesis_brand_scope,wgos.genesis_scopes,wgos.genesis_recovery_grants TO wgos_genesis_notice_recovery;
GRANT SELECT(event_id),INSERT(event_id,brand_id,actor_subject,grant_revision) ON wgos.genesis_notice_recovery TO wgos_genesis_notice_recovery;
CREATE POLICY recovery_read_control ON wgos.genesis_automation_control FOR SELECT TO wgos_genesis_notice_recovery USING(control_id='OPERATIONS_CRON');
CREATE POLICY recovery_read_workflow ON wgos.genesis_workflow_grants FOR SELECT TO wgos_genesis_notice_recovery USING(true);
CREATE POLICY recovery_read_mapping ON wgos.genesis_brand_scope FOR SELECT TO wgos_genesis_notice_recovery USING(true);
CREATE POLICY recovery_read_scopes ON wgos.genesis_scopes FOR SELECT TO wgos_genesis_notice_recovery USING(scope_class='COMMERCIAL');
CREATE POLICY recovery_read_grants ON wgos.genesis_recovery_grants FOR SELECT TO wgos_genesis_notice_recovery USING(operation='RESTORE_FAILURE_NOTICE');
CREATE POLICY recovery_read_receipts ON wgos.genesis_notice_recovery FOR SELECT TO wgos_genesis_notice_recovery USING(true);
CREATE POLICY recovery_insert_receipts ON wgos.genesis_notice_recovery FOR INSERT TO wgos_genesis_notice_recovery WITH CHECK(actor_subject='system:notice-recovery' AND grant_revision>0);
CREATE FUNCTION wgos.recovery_discover(p_limit integer) RETURNS TABLE(id uuid,brand_id text)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT e.id,e.brand_id FROM wgos.outbox_events e
 JOIN pg_roles role ON role.rolname=current_user
 JOIN wgos.genesis_recovery_grants r ON r.brand_id=e.brand_id AND r.operation='RESTORE_FAILURE_NOTICE' AND r.active AND r.valid_from<=now() AND r.valid_through>now()
 JOIN wgos.app_users a ON a.auth_user_id=r.approved_by AND a.active AND a.role='OWNER'
 WHERE current_user='wgos_genesis_notice_recovery' AND NOT role.rolsuper AND NOT role.rolbypassrls AND NOT role.rolcreaterole AND NOT role.rolcreatedb
 AND e.status='FAILED' AND e.topic IN ('CLIENT_DECISION','PROPOSAL_ACCEPTED','AGREEMENT_SIGNED','PAYMENT_CONFIRMED')
 AND EXISTS(SELECT 1 FROM wgos.genesis_automation_control c WHERE c.control_id='OPERATIONS_CRON' AND NOT c.paused)
 AND EXISTS(SELECT 1 FROM wgos.genesis_workflow_grants g JOIN wgos.app_users u ON u.auth_user_id=g.approved_by
 JOIN wgos.genesis_brand_scope m ON m.brand_id=g.brand_id JOIN wgos.genesis_scopes s ON s.scope_id=m.scope_id
 WHERE g.brand_id=e.brand_id AND g.topic=e.topic AND g.active AND g.valid_from<=now() AND g.valid_through>now()
 AND u.active AND u.role='OWNER' AND s.active AND s.scope_class='COMMERCIAL')
 AND (SELECT count(*) FROM wgos.dead_letter_events d WHERE d.outbox_event_id=e.id AND d.resolved_at IS NULL)=1
 AND NOT EXISTS(SELECT 1 FROM wgos.genesis_notice_recovery x WHERE x.event_id=e.id)
 AND NOT EXISTS(SELECT 1 FROM wgos.notification_events n WHERE n.brand_id=e.brand_id AND n.event_type='WORKFLOW_FAILED' AND n.channel='IN_APP' AND n.recipient_subject='OWNER' AND n.payload->>'outbox_event_id'=e.id::text)
 ORDER BY e.id LIMIT CASE WHEN p_limit BETWEEN 1 AND 50 THEN p_limit ELSE 0 END
 $fn$;
CREATE FUNCTION wgos.recovery_restore(p_event uuid,p_brand text) RETURNS TABLE(id uuid)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 WITH eligible AS (
 SELECT e.id,e.brand_id,e.topic,r.revision FROM wgos.outbox_events e
 JOIN wgos.genesis_recovery_grants r ON r.brand_id=e.brand_id AND r.operation='RESTORE_FAILURE_NOTICE' AND r.active AND r.valid_from<=now() AND r.valid_through>now()
 JOIN wgos.app_users approver ON approver.auth_user_id=r.approved_by AND approver.active AND approver.role='OWNER'
 WHERE e.id=p_event::uuid AND e.brand_id=p_brand AND e.status='FAILED'
 AND current_user='wgos_genesis_notice_recovery'
 AND e.topic IN ('CLIENT_DECISION','PROPOSAL_ACCEPTED','AGREEMENT_SIGNED','PAYMENT_CONFIRMED')
 AND EXISTS(SELECT 1 FROM wgos.genesis_automation_control c WHERE c.control_id='OPERATIONS_CRON' AND NOT c.paused)
 AND EXISTS(SELECT 1 FROM wgos.genesis_workflow_grants g JOIN wgos.app_users u ON u.auth_user_id=g.approved_by
 JOIN wgos.genesis_brand_scope m ON m.brand_id=g.brand_id JOIN wgos.genesis_scopes s ON s.scope_id=m.scope_id
 WHERE g.brand_id=e.brand_id AND g.topic=e.topic AND g.active AND g.valid_from<=now() AND g.valid_through>now()
 AND u.active AND u.role='OWNER' AND s.active AND s.scope_class='COMMERCIAL')
 AND (SELECT count(*) FROM wgos.dead_letter_events d WHERE d.outbox_event_id=e.id AND d.resolved_at IS NULL)=1
 AND NOT EXISTS(SELECT 1 FROM wgos.notification_events n WHERE n.brand_id=e.brand_id AND n.event_type='WORKFLOW_FAILED' AND n.channel='IN_APP' AND n.recipient_subject='OWNER' AND n.payload->>'outbox_event_id'=e.id::text)
 ), receipt AS (
 INSERT INTO wgos.genesis_notice_recovery(event_id,brand_id,actor_subject,grant_revision) SELECT id,brand_id,'system:notice-recovery'::text,revision FROM eligible
 ON CONFLICT(event_id) DO NOTHING RETURNING event_id
 ), notice AS (
 INSERT INTO wgos.notification_events(brand_id,recipient_subject,channel,event_type,status,payload)
 SELECT e.brand_id,'OWNER','IN_APP','WORKFLOW_FAILED','PENDING',jsonb_build_object('outbox_event_id',e.id::text,'topic',e.topic,'error','WORKFLOW_RECONCILIATION_REQUIRED','restored',true)
 FROM eligible e JOIN receipt r ON r.event_id=e.id RETURNING id
 ) SELECT id FROM notice
 $fn$;
ALTER FUNCTION wgos.recovery_discover(integer) OWNER TO wgos_genesis_notice_recovery;
ALTER FUNCTION wgos.recovery_restore(uuid,text) OWNER TO wgos_genesis_notice_recovery;
REVOKE CREATE ON SCHEMA wgos FROM wgos_genesis_notice_recovery;
REVOKE ALL ON FUNCTION wgos.recovery_discover(integer),wgos.recovery_restore(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wgos.recovery_discover(integer),wgos.recovery_restore(uuid,text) TO wgos_genesis_recovery_caller;
COMMIT;
