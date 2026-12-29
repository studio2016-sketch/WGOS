import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {appendStagingMasterRead} from "../../lib/enterprise/staging-master-audit.mjs";
import {attestStagingReader} from "../../lib/enterprise/staging-db-role.mjs";

test("staging audit SQL denies permission drift and incomplete read evidence",async()=>{
 const pg=new PGlite();
 try{
  await pg.exec(`CREATE SCHEMA wgos;
   CREATE ROLE wgos_stage_reader NOLOGIN NOINHERIT NOBYPASSRLS;
   CREATE TABLE wgos.app_users(auth_user_id text PRIMARY KEY,active boolean,role text);
   INSERT INTO wgos.app_users VALUES('master',true,'OWNER'),('other',true,'OWNER');
   CREATE TABLE wgos.brands(id text PRIMARY KEY,name text);
   INSERT INTO wgos.brands VALUES('a','Fixture');
   CREATE TABLE wgos.genesis_master_audit(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id text NOT NULL REFERENCES wgos.app_users(auth_user_id),action text NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now());
   CREATE FUNCTION wgos.reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'append-only'; END $$;
   CREATE TRIGGER genesis_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON wgos.genesis_master_audit FOR EACH STATEMENT EXECUTE FUNCTION wgos.reject_audit_mutation();
   ALTER TABLE wgos.genesis_master_audit ENABLE ALWAYS TRIGGER genesis_append_only;
   ALTER TABLE wgos.genesis_master_audit ENABLE ROW LEVEL SECURITY;
   ALTER TABLE wgos.genesis_master_audit FORCE ROW LEVEL SECURITY;
   GRANT USAGE ON SCHEMA wgos TO wgos_stage_reader;
   GRANT SELECT ON wgos.brands TO wgos_stage_reader;`);
  for(const name of ["genesis_brand_scope","genesis_scopes","genesis_scope_ownership","genesis_scope_display","genesis_recovery_health"]){
   await pg.exec(`CREATE TABLE wgos.${name}(id text);ALTER TABLE wgos.${name} ENABLE ROW LEVEL SECURITY;ALTER TABLE wgos.${name} FORCE ROW LEVEL SECURITY;GRANT SELECT ON wgos.${name} TO wgos_stage_reader;`);
  }
  const file=readFileSync(new URL("../../database/verification/d03-6-staging-audit-capability.sql",import.meta.url),"utf8");
  // Reuse the candidate DDL; do not invoke its real staging-only environment guard.
  const start=file.indexOf("CREATE ROLE wgos_stage_audit_writer");
  assert.ok(start>=0);
  // Reproduce the staging owner default SELECT grant on new tables and views.
  await pg.exec("ALTER DEFAULT PRIVILEGES IN SCHEMA wgos GRANT SELECT ON TABLES TO wgos_stage_reader");
  await pg.exec(file.slice(start).replace(/COMMIT;\s*$/,""));
  const lockdown=(await pg.query("SELECT has_any_column_privilege('wgos_stage_reader','wgos.genesis_staging_audit_principal','SELECT,INSERT,UPDATE,REFERENCES') AS principal_access,has_any_column_privilege('wgos_stage_reader','wgos.genesis_staging_audit_owner','SELECT,INSERT,UPDATE,REFERENCES') AS view_access,(SELECT rolcanlogin FROM pg_roles WHERE rolname='wgos_stage_audit_writer') AS writer_login")).rows[0];
  assert.deepEqual(lockdown,{principal_access:false,view_access:false,writer_login:false});
  await pg.exec("INSERT INTO wgos.genesis_staging_audit_principal(actor_id) VALUES('master')");
  // PGlite uses a local administrative session. Adapt only the database and
  // session identity predicates in this test adapter, never in application SQL.
  const adapter=(adaptSession)=>async(parts,...params)=>{
   let q=parts.join("$1").replace("current_database()='wgos_staging'","current_database()=current_database()");
   if(adaptSession)q=q.replace("session_user=current_user","session_user<>current_user");
   return (await pg.query(q,params)).rows;
  };
  const as=async(role,fn)=>{
   await pg.exec("SET ROLE "+role);
   try{return await fn()}finally{await pg.exec("RESET ROLE")}
  };
  const append=()=>appendStagingMasterRead(adapter(true),"master","master");
  assert.equal(await as("wgos_stage_reader",()=>attestStagingReader(adapter(true))),true);
  await pg.exec("GRANT UPDATE(name) ON wgos.brands TO wgos_stage_reader");
  assert.equal(await as("wgos_stage_reader",()=>attestStagingReader(adapter(true))),false);
  await pg.exec("REVOKE UPDATE(name) ON wgos.brands FROM wgos_stage_reader");
  assert.deepEqual(await as("wgos_stage_audit_writer",()=>appendStagingMasterRead(adapter(false),"master","master")),[]);
  const accepted=await as("wgos_stage_audit_writer",append);
  assert.equal(accepted.length,1);
  await pg.exec("GRANT UPDATE(name) ON wgos.brands TO wgos_stage_audit_writer");
  assert.deepEqual(await as("wgos_stage_audit_writer",append),[]);
  await pg.exec("REVOKE UPDATE(name) ON wgos.brands FROM wgos_stage_audit_writer");
  await pg.exec("GRANT SELECT(name) ON wgos.brands TO wgos_stage_audit_writer");
  assert.deepEqual(await as("wgos_stage_audit_writer",append),[]);
  await pg.exec("REVOKE SELECT(name) ON wgos.brands FROM wgos_stage_audit_writer");
  const receiptDDL=readFileSync(new URL("../../database/verification/d03-6-staging-receipt-function.sql",import.meta.url),"utf8");
  const body=receiptDDL.split("$receipt$")[1];
  const install=source=>"CREATE OR REPLACE FUNCTION wgos.genesis_append_staging_receipt(text) RETURNS SETOF uuid LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $receipt$"+source+"$receipt$";
  await pg.exec("GRANT CREATE ON SCHEMA wgos TO wgos_stage_audit_writer");
  await pg.exec(install(body));
  await pg.exec("ALTER FUNCTION wgos.genesis_append_staging_receipt(text) OWNER TO wgos_stage_audit_writer; REVOKE CREATE ON SCHEMA wgos FROM wgos_stage_audit_writer; REVOKE ALL ON FUNCTION wgos.genesis_append_staging_receipt(text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION wgos.genesis_append_staging_receipt(text) TO wgos_stage_reader");
  assert.equal(await as("wgos_stage_reader",()=>attestStagingReader(adapter(true))),true);
  assert.deepEqual((await pg.query("SELECT wgos.genesis_append_staging_receipt('master') AS id")).rows,[]);
  await pg.exec(install(body.replace("current_database()='wgos_staging'","current_database()=current_database()").replace("session_user='wgos_stage_reader'","session_user<>current_user")));
  assert.equal(await as("wgos_stage_reader",()=>attestStagingReader(adapter(true))),false);
  assert.equal((await pg.query("SELECT wgos.genesis_append_staging_receipt('master') AS id")).rows.length,1);
  assert.deepEqual((await pg.query("SELECT wgos.genesis_append_staging_receipt('other') AS id")).rows,[]);
  await pg.exec("GRANT UPDATE(name) ON wgos.brands TO wgos_stage_audit_writer");
  assert.deepEqual((await pg.query("SELECT wgos.genesis_append_staging_receipt('master') AS id")).rows,[]);
  await pg.exec("REVOKE UPDATE(name) ON wgos.brands FROM wgos_stage_audit_writer");
  await pg.exec("CREATE POLICY fixture_restrict ON wgos.genesis_scopes AS RESTRICTIVE FOR SELECT TO wgos_stage_reader USING(false)");
  assert.deepEqual((await pg.query("SELECT wgos.genesis_append_staging_receipt('master') AS id")).rows,[]);
  assert.deepEqual(await as("wgos_stage_audit_writer",append),[]);
  assert.equal(Number((await pg.query("SELECT count(*) FROM wgos.genesis_master_audit")).rows[0].count),2);
 }finally{await pg.close()}
});
