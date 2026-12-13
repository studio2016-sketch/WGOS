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
 return <main className="admin"><AdminNav active="agents" brands={brands} brand={selectedBrand}/>
  <header className="adminHead commandHero"><div>
   <p className="eyebrow">WGOS · AGENTS</p><h1>Website audits</h1>
   <p>Web Director coordinates eight specialists and prioritizes the findings for your review. Agents cannot publish changes.</p>
   <div className="heroSignals"><span>{ready} AGENTS READY</span><span>READ-ONLY</span></div>
  </div></header>
  <section className="adminPanel"><h2>Check a homepage</h2>
   <SiteAuditPanel key={selectedBrand} brands={brands} initialBrand={selectedBrand}/>
  </section>
  <section className="adminPanel"><h2>Recent audits</h2>
   {!durable?<p>History is unavailable. New results will appear only in this session.</p>
    :runs.length===0?<p>No saved reports yet.</p>
    :runs.map(r=><details key={r.id}>
      <summary>{r.brand_name} · {new Date(r.created_at).toLocaleString("en-US",{timeZone:"UTC"})} UTC · {r.status}
       {r.report?.review && " · "+r.report.review.failures+" failed checks · "+r.report.review.warnings+" warnings"}</summary>
      {r.report?.review ? <AuditReport audit={r.report} brandName={r.brand_name}/> : <p>No report available for this run.</p>}
     </details>)}
  </section>
  <section className="adminPanel"><p className="eyebrow">SPECIALIST ROSTER</p><h2>Who is responsible for what</h2><div className="quickGrid">{agentDefinitions.map(a=><article key={a.id}><small>{a.domain} · CLASS {a.riskClass}</small><h3>{a.name}</h3><p>{a.purpose}</p><p><b>{a.status==="ready"?"READ-ONLY READY":"PLANNED"}</b> · {a.mode.toUpperCase()}</p><small>Completion proof: {a.checks.join(" · ")}</small></article>)}</div></section>
  <section className="adminPanel"><p className="eyebrow">APPROVAL POLICY</p><h2>What agents are allowed to do</h2><div className="todayList">{riskPolicies.map(p=><div key={p.riskClass}><time>CLASS {p.riskClass}</time><strong>{p.label}</strong><small>{p.rule}</small></div>)}</div></section>
 </main>;
}
