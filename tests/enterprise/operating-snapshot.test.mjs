import test from 'node:test';
import {readOperatingSnapshot} from '../../lib/enterprise/operating-snapshot.mjs';
function cases(read) {
  const good = {brand_id:"a",project_records:"2",non_archived_opportunities:"4",approval_records:"1",workflow_run_records:"0",invoice_records:"3"};
  const require = (v,m) => {if(!v)throw new Error(m||"assertion failed")};
  const denies = async(fn) => {let failed=false;try{await fn()}catch{failed=true}require(failed,"expected rejection")};
  const never = async()=>{throw new Error("query should not run")};
  return [
    ["owner single brand count mapping",async()=>{const r=await read(async()=>[good],"actor","a",["a"]);require(r.brandId==="a"&&r.counts.project_records==="2"&&r.counts.workflow_run_records==="0"&&r.externalExecution===false)}],
    ["missing actor rejected before query",async()=>require(await read(never,"","a",["a"])===null)],
    ["missing commercial allowlist fails closed",async()=>require(await read(never,"actor","a",undefined)===null)],
    ["unlisted brand rejected before query",async()=>require(await read(never,"actor","b",["a"])===null)],
    ["empty brand rejected before query",async()=>require(await read(never,"actor","",[""])===null)],
    ["whitespace identity rejected",async()=>require(await read(never," actor ","a",["a"])===null)],
    ["database denies nonowner, inactive or unknown subject",async()=>require(await read(async()=>[],"actor","a",["a"])===null)],
    ["database result cannot escape brand scope",async()=>denies(()=>read(async()=>[{...good,brand_id:"b"}],"actor","a",["a"]))],
    ["invalid numeric result rejected",async()=>denies(()=>read(async()=>[{...good,invoice_records:"-1"}],"actor","a",["a"]))],
    ["multiple rows rejected",async()=>denies(()=>read(async()=>[good,good],"actor","a",["a"]))],
    ["database errors propagate without fabricated data",async()=>denies(()=>read(async()=>{throw Error("unavailable")},"actor","a",["a"]))],
    ["query parameters and per-table brand filters",async()=>{const weird="a' OR 1=1 --";await read(async(parts,...params)=>{const q=parts.join("?");require(params.length===2&&params[0]===weird&&params[1]==="actor");require(!q.includes(weird));for(const alias of ["p","o","a","w","i"])require(q.includes(alias+".brand_id=b.id"));require(q.includes("u.active=true")&&q.includes("u.role='OWNER'")&&q.includes("g.relationship_type='CONTROLLED'")&&q.includes("g.ownership_claimed=true"));return []},"actor",weird,[weird])}],
    ["exact large count preserved as decimal string",async()=>{const r=await read(async()=>[{...good,invoice_records:"9007199254740993"}],"actor","a",["a"]);require(r.counts.invoice_records==="9007199254740993")}]
  ];
}
for (const [name,run] of cases(readOperatingSnapshot)) test(name,run);
