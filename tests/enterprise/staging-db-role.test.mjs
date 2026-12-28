import test from "node:test";
import assert from "node:assert/strict";
import {attestStagingReader} from "../../lib/enterprise/staging-db-role.mjs";
test("attests only the explicitly restricted inspection role",async()=>{
 let calls=0;
 assert.equal(await attestStagingReader(async(parts,...params)=>{
  calls++;assert.equal(params.length,0);
  const query=parts.join("");
  for(const term of ["current_database()='wgos_staging'","current_user='wgos_stage_reader'","session_user=current_user","rolbypassrls","pg_has_role","has_schema_privilege","has_table_privilege","has_any_column_privilege","has_sequence_privilege","has_function_privilege","prosecdef"])assert.ok(query.includes(term),term);
  return [{eligible:true}];
 }),true);
 assert.equal(calls,1);
});
for(const [name,result] of [["empty",[]],["denied",[{eligible:false}]],["ambiguous",[{eligible:true},{eligible:true}]],["string instead of boolean",[{eligible:"true"}]],["missing evidence",[{}]],["malformed",null]])
 test("fails closed for "+name,async()=>assert.equal(await attestStagingReader(async()=>result),false));
test("fails closed on a database error",async()=>assert.equal(await attestStagingReader(async()=>{throw Error("fixture failure")}),false));
