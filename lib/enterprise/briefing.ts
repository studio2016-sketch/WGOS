import type {Intent} from "./question-model";
import type {ExecutiveReport} from "./executive-report.mjs";

export const adapters=["finance","operations","pipeline"] as const;
export type Adapter=typeof adapters[number];
export const labels={finance:"Invoice review",operations:"Operations review",pipeline:"Pipeline review"};
export type Review={id:string;adapter:Adapter;digest:string;decision:"ACCEPT"|"REJECT"|null;opened_at:string;decided_at:string|null};
export type Briefing={modelAvailable?:boolean;report:ExecutiveReport;reviews:Review[];grants:Adapter[];digests:Record<Adapter,string>};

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


export function limitation(question:string){
 const q=question.normalize("NFKC").toLowerCase();
 if(/\b(send|transfer|publish|approve|delete|pay|execute|sign|reject|refund|email|cancel|wire|issue|change|schedule|buy|sell)\b/.test(q))
  return "I can explain the report. I cannot carry out instructions.";
 if(/\b(profits?|income|cash|revenue|settlement|earnings|margin|bank|ebitda)\b/.test(q))
  return "This report has no verified settlement or profit evidence. Invoice totals cannot establish those amounts.";
 if(/\b(last|next|this|previous|past) (week|month|quarter|year|day|[0-9]+)|\b(yesterday|tomorrow|forecast|trend|growth|20[0-9]{2})\b/.test(q))
  return "This snapshot covers all recorded dates. It cannot show a time period, trend or forecast.";
 if(/\b(other|every|all|across|another) (business|brand|compan)|\bportfolio\b/.test(q))
  return "I can answer for the selected business only. Switch businesses to see another report.";
}

// Every sentence and figure comes from local code and the current authorized report.
export function answer(report:ExecutiveReport,question:string,previous?:Adapter,intent?:Intent){
 const q=question.trim().toLowerCase();
 const blocked=limitation(q);
 if(blocked)return {text:blocked};
 const c=report.operations.counts;
 const {matched,different,unverified}=report.coverage;
 const operations=c.project_records+" projects, "+c.approval_records+" approval records and "+c.workflow_run_records+" workflow runs. These counts include all statuses.";
 const pipeline=c.non_archived_opportunities+" non-archived opportunities. This count includes any closed opportunities that remain unarchived.";
 const comparison="Payment comparison by invoice — "+matched+" matched, "+different+" different, "+unverified+" unverified.";
 const explain=/\b(why|explain|mean|meaning|defined|counts as)\b/.test(q);
 const topics:Adapter[]=[];
 if(/invoice|amount|due|payment|match|balance|currenc|billed|billing|unverified|outstanding/.test(q))topics.push("finance");
 if(/pipeline|opportunit|\bdeals?\b/.test(q))topics.push("pipeline");
 if(/operation|project|approval|workflow|workload/.test(q))topics.push("operations");
 const inferred=intent??(/attention|prioriti|anomal|exception|red flag|what should i review/.test(q)?"attention":
  /overview|summar|briefing|at a glance|how are we doing|status update/.test(q)||topics.length>1?"overview":
  topics[0]??(/^(and |what about |why|more|details|how many|explain|what does|tell me more)/.test(q)?previous:undefined));
 if(inferred==="overview")return {text:pipeline+" "+operations+" "+c.invoice_records+" invoice records. "+comparison};
 if(inferred==="attention"){
  const total=BigInt(different)+BigInt(unverified);
  const note=total>BigInt(0)?"Check the different amounts first, then verify payment links and refunds.":"No comparison exceptions recorded. This does not confirm settlement.";
  return {topic:"finance" as const,text:total+" invoices need a closer look. "+comparison+" "+note};
 }
 if(inferred==="finance"){
  if(explain)return {topic:inferred,text:comparison+" Different means the invoice reduction and recorded payments disagree. Unverified means the evidence is incomplete or ambiguous, including unsupported currencies or refund activity. A match does not establish bank settlement."};
  const totals=report.invoices.groups.map(g=>g.currency+" · "+g.invoiceRecords+" record(s) · recorded "+dollars(g.recordedTotalCents)+" · due "+dollars(g.recordedDueCents)).join(". ");
  return {topic:inferred,text:(totals||"No invoices recorded")+". "+comparison+" These are recorded amounts across all statuses."};
 }
 if(inferred==="operations")return {topic:inferred,text:operations+(explain?" An approval record may already be decided. Workflow runs may include retries.":"")};
 if(inferred==="pipeline")return {topic:inferred,text:pipeline+(explain?" This is a record count. It cannot establish deal value or likelihood of closing.":"")};
 return {text:"Ask for a business overview, payment exceptions, opportunities, projects or approval records for the selected business."};
}
