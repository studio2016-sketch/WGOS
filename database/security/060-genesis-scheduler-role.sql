CREATE ROLE wgos_genesis_scheduler NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA wgos TO wgos_genesis_scheduler;
GRANT SELECT ON wgos.genesis_automation_control TO wgos_genesis_scheduler;
CREATE POLICY genesis_scheduler_read ON wgos.genesis_automation_control FOR SELECT TO wgos_genesis_scheduler USING (control_id='OPERATIONS_CRON');
