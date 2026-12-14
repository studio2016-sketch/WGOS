import type {ExecutiveReport} from "./executive-report.mjs";

export const adapters=["finance","operations","pipeline"] as const;
export type Adapter=typeof adapters[number];
export const labels={finance:"Invoice review",operations:"Operations review",pipeline:"Pipeline review"};
export type Review={id:string;adapter:Adapter;digest:string;decision:"ACCEPT"|"REJECT"|null;opened_at:string;decided_at:string|null};
export type Briefing={report:ExecutiveReport;reviews:Review[];grants:Adapter[];digests:Record<Adapter,string>};

export function evidence(report:ExecutiveReport,adapter:Adapter){
 const counts=report.operations.counts;
 switch(adapter){
  case "finance":return {invoices:report.invoices,coverage:report.coverage};
  case "operations":return {projects:counts.project_records,approvals:counts.approval_records,workflows:counts.workflow_run_records};
  case "pipeline":return {opportunities:counts.non_archived_opportunities};
 }
}

export function dollars(cents:string|null){
 if(cents===null)return "Withheld";
 const digits=cents.padStart(3,"0");
 return "$"+BigInt(digits.slice(0,-2)).toLocaleString("en-US")+"."+digits.slice(-2);
}

// Local intent matching keeps questions and financial evidence out of external services.
export function answer(report:ExecutiveReport,question:string,previous?:Adapter){
 const q=question.trim().toLowerCase();
 const c=report.operations.counts;
 const coverage=report.coverage;
 if(/\b(send|transfer|publish|approve|delete|pay|execute|sign|reject|refund|email)\b/.test(q))
  return {text:"I can explain the report. I cannot carry out instructions."};
 if(/\b(profit|income|cash|revenue|settlement)\b/.test(q))
  return {text:"This report has no verified settlement or profit evidence. Invoice totals cannot establish those amounts."};
 const topic:Adapter|undefined=/invoice|amount|due|payment|match|balance|currenc/.test(q)?"finance":
  /pipeline|opportunit/.test(q)?"pipeline":/operation|project|approval|workflow/.test(q)?"operations":
  /^(and |what about |why|more|details|how many)/.test(q)?previous:undefined;
 if(topic==="finance"){
  const totals=report.invoices.groups.map(g=>g.currency+" · "+g.invoiceRecords+" record(s) · recorded "+dollars(g.recordedTotalCents)+" · due "+dollars(g.recordedDueCents)).join(". ");
  return {topic,text:(totals||"No invoices recorded")+". Payment comparison by invoice — "+coverage.matched+" matched, "+coverage.different+" different, "+coverage.unverified+" unverified. These are recorded amounts across all statuses."};
 }
 if(topic==="operations")return {topic,text:c.project_records+" projects, "+c.approval_records+" approval records and "+c.workflow_run_records+" workflow runs. These counts include all statuses."};
 if(topic==="pipeline")return {topic,text:c.non_archived_opportunities+" non-archived opportunities. This count includes any closed opportunities that remain unarchived."};
 return {text:"Ask about recorded invoices, payment comparisons, opportunities, projects or approval records for this business."};
}
