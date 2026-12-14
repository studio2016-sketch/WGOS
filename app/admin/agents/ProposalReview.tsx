"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {proposal} from "../../../lib/agent-proposals";
import type {SiteAuditFinding} from "../../../lib/agent-audits";

export default function ProposalReview({finding,runId,owner,saved}:{
 finding:SiteAuditFinding;runId:string;owner:boolean;saved?:{decision:string;proposal:string}
}){
 const router=useRouter();
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [recorded,setRecorded]=useState("");
 const suggestion=saved?.proposal??proposal(finding.check);
 const decision=saved?.decision??recorded;
 async function submit(choice:string){
  setBusy(true);setError("");
  try{
   const response=await fetch("/api/admin/agents/decision",{method:"POST",
    headers:{"Content-Type":"application/json","x-wgos-audit":"1"},
    body:JSON.stringify({runId,check:finding.check,decision:choice,suggestion})});
   if(!response.ok||!(await response.json()).ok)throw new Error();
   setRecorded(choice);
  }catch{setError("Could not save this review. Refresh to check its current status.")}
  finally{setBusy(false);router.refresh()}
 }
 return <article>
  <strong>{finding.status} · {finding.check}</strong>
  <p>{finding.detail}</p><p>{suggestion}</p>
  {decision?<b>{decision==="APPROVE"?"Approved for planning":"Rejected"}</b>
   :owner?<div className="filterRow">
    <button type="button" className="primaryButton" disabled={busy} onClick={()=>submit("APPROVE")}>Approve proposal</button>
    <button type="button" disabled={busy} onClick={()=>submit("REJECT")}>Reject</button>
   </div>:<small>Awaiting owner review</small>}
  {error&&<p role="alert">{error}</p>}
 </article>;
}
