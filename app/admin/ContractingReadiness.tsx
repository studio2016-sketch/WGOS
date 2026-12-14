"use client";
import Link from "next/link";
import CountBars from "./CountBars";
const short:{[k:string]:string}={bassOne:"B1",cgSuccess:"CG",charminJermaine:"C&J",charmin:"CG",dionnesBoutique:"DB",jermaine:"JW",soundLegacy:"SLI",studio2016:"S16"};
export default function ContractingReadiness({rows}:{rows:any[]}){
 const legal=(r:any)=>Boolean(r.complete_for_signing)&&Number(r.verified_signers||0)>0&&Number(r.active_entities||0)>0;
 const fullyReady=(r:any)=>legal(r)&&r.terms_status==="APPROVED"&&Boolean(r.complete_for_payment);
 const ready=rows.filter(fullyReady).length,drafts=rows.filter(r=>r.terms_status==="DRAFT").length,missing=rows.filter(r=>!r.terms_status).length,payments=rows.filter(r=>r.complete_for_payment).length;
 return <section className="readinessWorkspace"><div className="readinessHero"><div><p className="eyebrow">CONTRACTS & PAYMENTS</p><h2>Contracting Readiness</h2><p>See exactly what is ready, what needs review, and what must happen next for every brand.</p></div></div>
 <div className="overviewChart countBarPanel">
  {rows.length===0?<p>No business readiness records in this view.</p>:<>
   <p className="countBarNote">Across {rows.length} {rows.length===1?"business":"businesses"} · Measures can overlap</p>
   <CountBars label="Contracting readiness counts" total={rows.length} rows={[
    {label:"Transaction ready",value:ready,tone:"sage"},
    {label:"Terms in review",value:drafts,tone:"blue"},
    {label:"Terms missing",value:missing,tone:"amber"},
    {label:"Payments active",value:payments,tone:"teal"}
   ]}/>
  </>}
 </div>
 <div className="readinessTable"><div className="readinessHead"><span>BRAND</span><span>CONTRACTING</span><span>LEGAL TERMS</span><span>PAYMENTS</span><span>NEXT STEP</span><span/></div>{[...rows].sort((a,b)=>Number(fullyReady(a))-Number(fullyReady(b))||Number(b.terms_status==="DRAFT")-Number(a.terms_status==="DRAFT")).map(r=>{const l=legal(r),terms=r.terms_status||"NOT CONFIGURED",pay=r.complete_for_payment?"READY":(r.payment_mode||"NOT CONFIGURED"),allReady=fullyReady(r);return <article className={"readinessRow "+(allReady?"complete":"attention")} key={r.id}><div className="brandIdentity"><i>{short[r.id]||r.name.slice(0,2)}</i><div><strong>{r.name}</strong><small>{r.contracting_name&&r.contracting_name!==r.name?r.contracting_name:"Brand account"}</small></div></div><div><span className={"statePill "+(l?"ready":"missing")}>{l?"✓ READY":"! INCOMPLETE"}</span><small>{l?"Configured":"Needs setup"}</small></div><div><span className={"statePill "+(terms==="APPROVED"?"ready":terms==="DRAFT"?"draft":"missing")}>{terms==="DRAFT"?"◷ ":terms==="APPROVED"?"✓ ":"! "}{terms}</span><small>{terms==="DRAFT"?"Needs review":terms==="APPROVED"?"Approved":"No terms created"}</small></div><div><span className={"statePill "+(r.complete_for_payment?"ready":"neutral")}>{pay}</span><small>{r.complete_for_payment?"Enabled":pay==="EXTERNAL"?"Outside WGOS":"Not enabled"}</small></div><div className="nextStep"><b className={allReady?"dotReady":terms==="DRAFT"?"dotDraft":"dotMissing"}/><span>{!l?"Complete contracting identity":terms==="DRAFT"?"Review & approve master terms":terms!=="APPROVED"?"Create master terms":!r.complete_for_payment?"Commission payments":"Ready for transactions"}</span></div><div>{terms==="DRAFT"?<Link className="goldAction reviewLink" href={"/admin/agreement-terms/"+r.terms_id}>Review →</Link>:<span className="quietAction">{terms==="APPROVED"?"READY":"SET UP"}</span>}</div></article>})}</div></section>;
}