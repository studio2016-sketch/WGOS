import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {appendStagingMasterReadViaCapability} from "../../lib/enterprise/staging-master-audit.mjs";
import {attestStagingReader} from "../../lib/enterprise/staging-db-role.mjs";
const id="00000000-0000-4000-8000-000000000001";
test("receipt function fingerprint binds the checked source to the installed function",async()=>{
 const ddl=readFileSync(new URL("../../database/verification/d03-6-staging-receipt-function.sql",import.meta.url),"utf8");
 const body=ddl.split("$receipt$")[1];
 const hash=createHash("sha256").update(body).digest("hex");
 assert.equal(hash,"599062328fdca9f4227ef0f5739823fd27e02a5632b5dbf08aa4897f5be20d82");
 assert.equal(await attestStagingReader(async(parts)=>{
  const sql=parts.join("");
  for(const token of [hash,"genesis_append_staging_receipt(text)","NOT rolcanlogin","aclexplode","search_path=pg_catalog","p.proretset","a.is_grantable"])assert.ok(sql.includes(token),token);
  return [{eligible:true}];
 }),true);
});
test("receipt capability performs role attestation before requesting one bound receipt",async()=>{
 let calls=0;
 const result=await appendStagingMasterReadViaCapability(async(parts,...params)=>{
  calls++;
  if(calls===1){assert.equal(params.length,0);return [{eligible:true}]}
  assert.deepEqual(params,["master"]);
  assert.equal(parts.join("$1"),"SELECT wgos.genesis_append_staging_receipt($1::text) AS id");
  return [{id}];
 },"master","master");
 assert.deepEqual(result,[{id}]);assert.equal(calls,2);
});
test("wrong actor, failed attestation or missing receipt never certifies master data",async()=>{
 let calls=0;
 const deny=async()=>{calls++;return [{eligible:false}]};
 assert.deepEqual(await appendStagingMasterReadViaCapability(deny,"other","master"),[]);
 assert.equal(calls,0);
 assert.deepEqual(await appendStagingMasterReadViaCapability(deny,"master","master"),[]);
 assert.equal(calls,1);
 for(const malformed of [[],[{id:"bad"}],[{id},{id}],null]){
  let n=0;assert.deepEqual(await appendStagingMasterReadViaCapability(async()=>++n===1?[{eligible:true}]:malformed,"master","master"),[]);
 }
});
