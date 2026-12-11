import test from 'node:test';
import {readExistingOwner} from '../../lib/enterprise/existing-owner.mjs';
function cases(read) {
 const session={user:{id:"actor",email:"fixture@example.invalid"}};
 const good={auth_user_id:"actor",role:"OWNER",active:true};
 const check=(v)=>{if(!v)throw Error("assertion failed")};
 const never=async()=>{throw Error("SQL must not run")};
 const rejects=async(fn)=>{let threw=false;try{await fn()}catch{threw=true}check(threw)};
 return [
 ["existing active owner resolves only actor ID",async()=>{const r=await read(session,async()=>[good]);check(r.actorId==="actor"&&Object.keys(r).length===1)}],
 ["missing session denied",async()=>check(await read(null,never)===null)],
 ["email-only session cannot provision",async()=>check(await read({user:{email:"fixture@example.invalid"}},never)===null)],
 ["nonstring subject denied",async()=>check(await read({user:{id:12}},never)===null)],
 ["empty subject denied",async()=>check(await read({user:{id:""}},never)===null)],
 ["whitespace subject denied",async()=>check(await read({user:{id:" actor "}},never)===null)],
 ["oversized subject denied",async()=>check(await read({user:{id:"a".repeat(257)}},never)===null)],
 ["unknown or inactive owner denied",async()=>check(await read(session,async()=>[])===null)],
 ["admin cannot pass as owner",async()=>rejects(()=>read(session,async()=>[{...good,role:"ADMIN"}]))],
 ["inactive row rejected",async()=>rejects(()=>read(session,async()=>[{...good,active:false}]))],
 ["cross-subject row rejected",async()=>rejects(()=>read(session,async()=>[{...good,auth_user_id:"other"}]))],
 ["duplicate results rejected",async()=>rejects(()=>read(session,async()=>[good,good]))],
 ["malformed database result rejected",async()=>rejects(()=>read(session,async()=>null))],
 ["database failure propagates",async()=>rejects(()=>read(session,async()=>{throw Error("unavailable")}))],
 ["one parameterized read only; never invite claim",async()=>{let calls=0;const id="x' OR 1=1 --";const r=await read({user:{id,email:"fixture@example.invalid"}},async(parts,...values)=>{calls++;const q=parts.join("?");check(values.length===1&&values[0]===id&&!q.includes(id));check(/^\s*SELECT\b/i.test(q)&&q.includes("active=true")&&q.includes("role='OWNER'")&&!/\b(INSERT|UPDATE|DELETE|invite|membership)\b/i.test(q));return []});check(r===null&&calls===1)}]
 ];
}
for(const [name,run] of cases(readExistingOwner)) test(name,run);
