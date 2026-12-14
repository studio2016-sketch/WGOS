import {monitored,scheduleId} from "../../../lib/agent-schedule";
import {db} from "../../../lib/db";
import type {SiteAuditFinding} from "../../../lib/agent-audits";
import ProposalReview from "./ProposalReview";
import SiteAuditPanel,{AuditReport} from "./SiteAuditPanel";
import AdminNav from "../AdminNav";
import {commandAccess} from "../../../lib/authz";
import {getOperationsReferenceData} from "../../../lib/operations-board";
import {agentDefinitions,riskPolicies} from "../../../lib/agent-registry";
import {agentSchemaReady,listAgentRuns} from "../../../lib/agent-runs";

export default async function AgentsPage({searchParams}:{searchParams:Promise<{brand?:string}>}){
 const query=await searchParams;const access=await commandAccess();
 const refs:any=await getOperationsReferenceData(access.identity.auth_user_id,access.isGlobal);
 const brands:any[]=refs.brands||[];const selectedBrand=brands.some((b:any)=>b.id===query.brand)?String(query.brand):"";
 const ready=agentDefinitions.filter(a=>a.status==="ready").length;
 const durable=await agentSchemaReady();const runs:any[]=durable?await listAgentRuns(selectedBrand?[selectedBrand]:brands.map((b:any)=>String(b.id)),access.isGlobal&&!selectedBrand,20):[];
 const scope=brands.filter(b=>monitored.has(b.id)&&(!selectedBrand||b.id===selectedBrand));
 const now=new Date();
 const day=new Date(now.getTime()-(now.getUTCHours()<12?86400000:0)).toISOString().slice(0,10);
 const ids=scope.map(b=>scheduleId(b.id,day));
 const daily=durable&&ids.length?await db()`
  SELECT r.brand_id,r.status,e.payload->'review' AS review
  FROM wgos.agent_runs r LEFT JOIN wgos.agent_events e ON e.run_id=r.id AND e.event_type='AUDIT_RESULT'
  WHERE r.id=ANY(${ids}::uuid[]) AND r.brand_id=ANY(${scope.map(b=>b.id)}::text[])
  AND r.agent_id='web-director'`:[];
 const completed=daily.filter(r=>r.status==="SUCCEEDED"&&r.review?.complete);
 return <main className="admin"><AdminNav active="agents" brands={brands} brand={selectedBrand}/>
  <header className="adminHead commandHero"><div>
   <p className="eyebrow">WGOS · AGENTS</p><h1>Website audits</h1>
   <p>Web Director coordinates eight specialists and prioritizes the findings for your review. Agents cannot publish changes.</p>
   <div className="heroSignals"><span>{ready} AGENTS READY</span><span>READ-ONLY</span></div>
  </div></header>
  {durable&&scope.length>0&&<section className="adminPanel">
   <p className="eyebrow">DAILY REPORT · {day} · 12:00 UTC</p>
   <h2>{completed.length} of {scope.length} scheduled audits complete</h2>
   <p>Each report covers one homepage. Open a saved audit below to review proposed fixes.</p>
   <div className="todayList">{scope.map(b=>{
    const row=daily.find(r=>r.brand_id===b.id);
    const review=row?.review;
    return <div key={b.id}><time>{!row?"No run":row.status==="SUCCEEDED"?"Complete":row.status}</time>
     <strong>{b.name}</strong>
     <small>{review?review.failures+" failed checks · "+review.warnings+" warnings · "+(review.priority.join(", ")||"No issues flagged"):"No results yet"}</small>
    </div>;
   })}</div>
  </section>}
  <section className="adminPanel"><h2>Check a homepage</h2>
   <SiteAuditPanel key={selectedBrand} brands={brands} initialBrand={selectedBrand}/>
  </section>
  <section className="adminPanel"><h2>Recent audits</h2>
   {!durable?<p>History is unavailable. New results will appear only in this session.</p>
    :runs.length===0?<p>No saved reports yet.</p>
    :runs.map(r=><details key={r.id}>
      <summary>{r.brand_name} · {r.objective==="Scheduled homepage audit"?"Daily":"On demand"} · {new Date(r.created_at).toLocaleString("en-US",{timeZone:"UTC"})} UTC · {r.status}
       {r.report?.review && " · "+r.report.review.failures+" failed checks · "+r.report.review.warnings+" warnings"}</summary>
      {r.status==="SUCCEEDED"&&r.report?.findings?.some((f:SiteAuditFinding)=>f.status!=="PASS")&&<>
       <h3>Proposed fixes</h3>
       <p>Only the owner can decide. Decisions are final for this report and never publish changes.</p>
       <div className="quickGrid">{r.report.findings.filter((f:SiteAuditFinding)=>f.status!=="PASS").map((f:SiteAuditFinding)=>
        <ProposalReview key={f.check} runId={r.id} owner={access.identity.role==="OWNER"} finding={f} saved={r.decisions?.[f.check]}/>
       )}</div>
      </>}
      {r.report?.review ? <AuditReport audit={r.report} brandName={r.brand_name}/> : <p>No report available for this run.</p>}
     </details>)}
  </section>
  <section className="adminPanel"><p className="eyebrow">SPECIALIST ROSTER</p><h2>Who is responsible for what</h2><div className="quickGrid">{agentDefinitions.map(a=><article key={a.id}><small>{a.domain} · CLASS {a.riskClass}</small><h3>{a.name}</h3><p>{a.purpose}</p><p><b>{a.status==="ready"?"READ-ONLY READY":"PLANNED"}</b> · {a.mode.toUpperCase()}</p><small>Completion proof: {a.checks.join(" · ")}</small></article>)}</div></section>
  <section className="adminPanel"><p className="eyebrow">APPROVAL POLICY</p><h2>What agents are allowed to do</h2><div className="todayList">{riskPolicies.map(p=><div key={p.riskClass}><time>CLASS {p.riskClass}</time><strong>{p.label}</strong><small>{p.rule}</small></div>)}</div></section>
 </main>;
}
