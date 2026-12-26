"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {dollars,labels,type Briefing,type Adapter} from "../../lib/enterprise/briefing";
import styles from "./workspace.module.css";

async function request(brand:string,body?:object,signal?:AbortSignal){
 const r=await fetch("/api/enterprise"+(brand?"?brand="+encodeURIComponent(brand):""),{
  signal,cache:"no-store",method:body?"POST":"GET",
  ...(body?{headers:{"Content-Type":"application/json","x-wgos-enterprise":"1"},body:JSON.stringify(body)}:{})
 });
 if(!r.ok)throw Error(r.status===409?"The evidence or decision changed. Reload before reviewing.":"Report unavailable. Check your session and business access.");
 return r.json();
}
export default function Workspace({masterPanel}:{masterPanel?:ReactNode}){
 const [brands,setBrands]=useState<{id:string;name:string}[]>([]);
 const [id,select]=useState("");
 const [notice,setNotice]=useState("Loading businesses…");
 useEffect(()=>{
  const controller=new AbortController();
  request("",undefined,controller.signal).then(({brands})=>{
   setBrands(brands);select(brands[0]?.id??"");setNotice(brands.length?"":"No eligible businesses configured.");
  }).catch(e=>{if(!controller.signal.aborted)setNotice(e.message)});
  return ()=>controller.abort();
 },[]);
 return <main className={styles.root}>
  <header><div><small>WGOS / OWNER</small><h1>Executive briefing</h1></div>
  {brands.length>0&&<label>Business <select value={id} onChange={e=>select(e.target.value)}>
   {brands.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
  </select></label>}</header>
  {masterPanel}
  {brands.length>0&&<BriefingCheck brands={brands}/>}
  {notice&&<p role="status">{notice}</p>}
  {id&&<Report key={id} id={id}/>}
 </main>;
}
function Report({id}:{id:string}){
 const [data,setData]=useState<Briefing>();
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [question,setQuestion]=useState("");
 const [useModel,setUseModel]=useState(false);
 const [topic,setTopic]=useState<Adapter>();
 const [turns,setTurns]=useState<{q:string;a:string;mode:string}[]>([]);
 useEffect(()=>{
  const c=new AbortController();
  request(id,undefined,c.signal).then(setData).catch(e=>{if(!c.signal.aborted)setError(e.message)});
  return ()=>c.abort();
 },[id]);
 async function act(body:Record<string,string>){
  setBusy(true);setError("");
  try{
   const ask=body.action==="ASK";
   if(ask)setUseModel(false);
   const response=await request(id,ask?{...body,useModel:useModel&&data?.modelAvailable===true}:body);
   if(body.action==="ASK"){
    if(response.brandId!==id)throw Error("Answer unavailable for this business.");
    setTurns(t=>[...t.slice(-4),{q:body.question??"",a:response.text,mode:response.mode}]);setTopic(response.topic);setQuestion("");
   }else setData(await request(id));
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 if(!data||error)return <section role="status">{error||"Loading report…"} {error&&<button onClick={()=>location.reload()}>Reload</button>}</section>;
 const {report,grants,reviews,digests}=data;
 const {counts}=report.operations;
 const {coverage}=report;
 return <>
  <div className={styles.metrics}>{Object.entries(counts).map(([key,n])=>
   <div key={key}><small>{key.replaceAll("_"," ")}</small><strong>{n}</strong></div>)}</div>
  <section><small>FINANCIAL EVIDENCE</small><h2>Invoice records</h2>
   <p>All statuses included. Amounts describe invoice records only. Bank settlement and profit remain unverified.</p>
   {report.invoices.groups.length?<div className={styles.scroll}><table><thead><tr>
    {["Currency","Records","Recorded","Due","Evidence"].map(x=><th key={x}>{x}</th>)}
   </tr></thead><tbody>{report.invoices.groups.map(g=><tr key={g.currency}>
    <th>{g.currency}</th><td>{g.invoiceRecords}</td><td>{dollars(g.recordedTotalCents)}</td>
    <td>{dollars(g.recordedDueCents)}</td><td>{g.amountStatus.toLowerCase().replaceAll("_"," ")}</td>
   </tr>)}</tbody></table></div>:<p>No invoices recorded.</p>}
   <h3>Payment comparison</h3><p>{coverage.matched} matched · {coverage.different} different · {coverage.unverified} unverified</p>
   <p>Matches compare invoice reductions with same-currency payments on one signed agreement snapshot. Ambiguous links and refunds need review.</p>
  </section>
  <div className={styles.columns}>
   <section><small>READ ONLY</small><h2>Ask about this business</h2>
    <p>Try “Give me an overview” or “What needs attention?” Answers use the latest saved records.</p>
    <div aria-live="polite">{turns.map((t,i)=><div key={i}><b>{t.q}</b><p>{t.a}</p>
     {t.mode==="model"&&<small>Topic interpreted by OpenAI</small>}
     {t.mode==="fallback"&&<small>Model unavailable · answered locally</small>}</div>)}</div>
    {data.modelAvailable&&<label><input type="checkbox" checked={useModel} disabled={busy}
      onChange={e=>setUseModel(e.target.checked)}/> Send this question and the previous topic to OpenAI for interpretation. Leave out sensitive details.</label>}
    <form onSubmit={e=>{e.preventDefault();void act({action:"ASK",question,previous:topic??""})}}>
     <input aria-label="Question" maxLength={500} value={question} onChange={e=>setQuestion(e.target.value)} disabled={busy} placeholder="How many payments match?"/>
     <button disabled={busy||!question.trim()}>Ask</button>
    </form>
   </section>
   <section><small>INTERNAL ONLY</small><h2>Owner reviews</h2>
    <p>Decisions record your assessment of this snapshot. They never move funds, contact clients or publish changes.</p>
    {!grants.length&&<p>Review permissions are disabled for this business.</p>}
    {grants.map(adapter=>{
     const digest=digests[adapter];
     const current=reviews.find(r=>r.adapter===adapter&&r.digest===digest);
     return <div key={adapter} className={styles.review}>
      <b>{labels[adapter]}</b>
      {current?.decision?<span>{current.decision==="ACCEPT"?"Accepted":"Rejected"}</span>:
       (current?["ACCEPT","REJECT"]:["OPEN"]).map(action=>
        <button key={action} disabled={busy} onClick={()=>act({action,adapter,digest,id:current?.id??""})}>{action==="OPEN"?"Start review":action==="ACCEPT"?"Accept":"Reject"}</button>)}
     </div>;
    })}
    {reviews.length>0&&<details><summary>Review history</summary>{reviews.map(r=><p key={r.id}>
     {labels[r.adapter]} · {new Date(r.opened_at).toLocaleDateString()} · {r.decision??(r.digest===digests[r.adapter]?"Pending":"Superseded")}
    </p>)}</details>}
   </section>
  </div>
 </>;
}

type Business = {id:string;name:string};
type CheckResult = {name:string;status:string};

async function checkBusiness(id:string,signal:AbortSignal):Promise<string>{
 const {report}:Briefing=await request(id,undefined,signal);
 if(report.brandId!==id||report.operations.brandId!==id||report.invoices.brandId!==id)
  return "Business mismatch";
 const {invoice_records,non_archived_opportunities}=report.operations.counts;
 const {matched,different,unverified}=report.coverage;
 const counts=[invoice_records,non_archived_opportunities,matched,different,unverified];
 if(!counts.every(n=>typeof n==="string"&&/^\d+$/.test(n))||
    BigInt(invoice_records)!==BigInt(matched)+BigInt(different)+BigInt(unverified))
  return "Check invoice counts";
 const reply=await request(id,{action:"ASK",question:"What is the pipeline?"},signal);
 if(reply.brandId!==id||reply.topic!=="pipeline")return "Unexpected answer";
 if(!reply.text.startsWith(non_archived_opportunities+" non-archived opportunities."))
  return "Pipeline count changed or differs";
 return "Passed";
}

function BriefingCheck({brands}:{brands:Business[]}){
 const active=useRef<AbortController|null>(null);
 const [running,setRunning]=useState(false);
 const [results,setResults]=useState<CheckResult[]>([]);
 useEffect(()=>()=>{active.current?.abort();active.current=null},[]);

 async function run(){
  if(active.current)return;
  const controller=new AbortController();
  active.current=controller;
  setRunning(true);
  setResults([]);
  try{
   for(const {id,name} of brands){
    let status:string;
    try{
     const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]);
     status=await checkBusiness(id,signal);
    }catch{
     status="Unavailable · check session and retry";
    }
    if(controller.signal.aborted)break;
    setResults(previous=>[...previous,{name,status}]);
   }
  }finally{
   if(active.current===controller){
    active.current=null;
    setRunning(false);
   }
  }
 }

 const passed=results.filter(r=>r.status==="Passed").length;
 return <details className={styles.check}>
  <summary>Verify business reports</summary>
  <p>Check invoice counts and compare each pipeline answer with its report. This won’t start a review or record a decision.</p>
  {running?<button onClick={()=>active.current?.abort()}>Stop check</button>:
    <button onClick={run}>Check all {brands.length} businesses</button>}
  <div role="status">{running?`Checking business ${Math.min(results.length+1,brands.length)} of ${brands.length}…`:
    results.length>0&&`${passed} of ${brands.length} passed${results.length<brands.length?" · stopped":""}`}</div>
  {results.length>0&&<ul>{results.map((r,i)=><li key={brands[i].id}><span>{r.name}</span><strong>{r.status}</strong></li>)}</ul>}
 </details>;
}
