-- Owner-authorized routing; never infer ownership from an email or customer message.
BEGIN;
CREATE TABLE wgos.owner_inbound_routes(
 brand_id text NOT NULL REFERENCES wgos.brands(id),actor_id text NOT NULL REFERENCES wgos.app_users(auth_user_id),
 verified_email text NOT NULL,active boolean NOT NULL DEFAULT false,approval_ref text NOT NULL,
 PRIMARY KEY(brand_id,actor_id),CHECK(length(trim(approval_ref))>0)
);
CREATE TABLE wgos.owner_inbound_events(
 message_id uuid PRIMARY KEY REFERENCES wgos.communication_messages(id),thread_id uuid NOT NULL REFERENCES wgos.communication_threads(id),
 brand_id text NOT NULL REFERENCES wgos.brands(id),created_at timestamptz NOT NULL DEFAULT now(),
 response_mode text NOT NULL DEFAULT 'UNDECIDED' CHECK(response_mode IN ('UNDECIDED','PERSONAL','AI_DRAFT')),
 decided_by text REFERENCES wgos.app_users(auth_user_id),decided_at timestamptz
);
CREATE TABLE wgos.owner_inbound_deliveries(
 message_id uuid NOT NULL REFERENCES wgos.owner_inbound_events(message_id),actor_id text NOT NULL REFERENCES wgos.app_users(auth_user_id),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','SENDING','SENT','RECONCILIATION_REQUIRED')),
 provider_ref text,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(message_id,actor_id)
);
CREATE INDEX owner_inbound_pending ON wgos.owner_inbound_deliveries(message_id) WHERE status='PENDING';
REVOKE ALL ON wgos.owner_inbound_routes,wgos.owner_inbound_events,wgos.owner_inbound_deliveries FROM PUBLIC;
ALTER TABLE wgos.owner_inbound_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.owner_inbound_routes FORCE ROW LEVEL SECURITY;
ALTER TABLE wgos.owner_inbound_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.owner_inbound_events FORCE ROW LEVEL SECURITY;
ALTER TABLE wgos.owner_inbound_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE wgos.owner_inbound_deliveries FORCE ROW LEVEL SECURITY;
CREATE FUNCTION wgos.capture_owner_inbound() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
 IF NEW.direction='INBOUND' THEN
 INSERT INTO wgos.owner_inbound_events(message_id,thread_id,brand_id)
 SELECT NEW.id,t.id,t.brand_id FROM wgos.communication_threads t WHERE t.id=NEW.thread_id AND t.brand_id IS NOT NULL;
 INSERT INTO wgos.owner_inbound_deliveries(message_id,actor_id)
 SELECT NEW.id,r.actor_id FROM wgos.owner_inbound_events e JOIN wgos.owner_inbound_routes r ON r.brand_id=e.brand_id
 JOIN wgos.app_users u ON u.auth_user_id=r.actor_id AND u.active AND lower(trim(u.email))=lower(trim(r.verified_email))
 WHERE e.message_id=NEW.id AND r.active AND (u.role='OWNER' OR EXISTS(SELECT 1 FROM wgos.brand_memberships m WHERE m.brand_id=r.brand_id AND m.auth_user_id=r.actor_id AND m.active AND m.membership_role='BRAND_ADMIN'));
 END IF;
 RETURN NEW;
END;
$fn$;
CREATE TRIGGER capture_owner_inbound AFTER INSERT ON wgos.communication_messages FOR EACH ROW EXECUTE FUNCTION wgos.capture_owner_inbound();
COMMIT;
