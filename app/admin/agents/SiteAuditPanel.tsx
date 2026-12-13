"use client";
import {agentDefinitions} from "../../../lib/agent-registry";
import type {SiteAuditResult} from "../../../lib/agent-audits";
import {useRouter} from "next/navigation";
import {useState} from "react";

export default function SiteAuditPanel({brands,initialBrand}:{brands:any[];initialBrand:string}){
 const router=useRouter();
 const [brand,setBrand]=useState(initialBrand||brands[0]?.id||"");const [state,setState]=useState<{ok:true;brand:{name:string};audit:SiteAuditResult}|{ok:false;error:string}|null>(null);const [loading,setLoading]=useState(false);
 async function run(){if(!brand)return;setLoading(true);setState(null);try{const r=await fetch("/api/admin/agents/site-audit?brand="+encodeURIComponent(brand),{method:"POST",headers:{"x-wgos-audit":"1"},cache:"no-store"});setState(await r.json());if(r.ok)router.refresh()}catch(e){setState({ok:false,error:e instanceof Error?e.message:"AUDIT_FAILED"})}finally{setLoading(false)}}
 return <div>
  <div className="filterRow"><label>Brand <select disabled={loading} value={brand} onChange={e=>{setBrand(e.target.value);setState(null)}}>{brands.map((b:any)=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><button className="primaryButton" onClick={run} disabled={!brand||loading}>{loading?"Inspecting…":"Run read-only audit"}</button></div>
  {!state&&<p>Inspect the selected homepage without submitting forms or changing the website. WGOS saves results when run history is enabled.</p>}
  {state&&!state.ok&&<p><b>Audit unavailable:</b> {state.error}</p>}
  {state?.ok && <AuditReport audit={state.audit} brandName={state.brand.name}/>}
 </div>
}

export function AuditReport({audit,brandName}:{audit:Pick<SiteAuditResult,"url"|"review"|"findings"|"latencyMs">;brandName:string}){
 const {review,findings} = audit;
 return <section aria-live="polite">
  <h3>Web Director · {brandName}</h3>
  <p>{audit.url} · {audit.latencyMs!=null && audit.latencyMs+" ms · "} {review.specialists.length} specialists · {review.failures} failed checks · {review.warnings} warnings</p>
  <p><strong>{review.decision}</strong></p>
  {review.priority.length>0 && <p>Review first · {review.priority.join(" · ")}</p>}
  <p>Static page and header checks only. Layout, transactions and source code require separate review.</p>
  {agentDefinitions.map(agent=>{
   const checks=findings.filter(f=>f.agentId===agent.id);
   if(!checks.length)return null;
   return <details key={agent.id} open={checks.some(f=>f.status!=="PASS")}>
    <summary>{agent.name} · {checks.length} checks</summary>
    <div className="todayList">{checks.map(f=><div key={f.check}>
     <time>{f.status}</time><strong>{f.check}</strong><small>{f.detail}</small>
    </div>)}</div>
   </details>
  })}
 </section>
}
