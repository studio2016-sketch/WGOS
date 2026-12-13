import { db } from "../../lib/db";
import WorkspaceSection from "./WorkspaceSection";
import {studioPursuitBrand} from "../../lib/workspace-links";
import Link from "next/link";

type Brand = {id:string; name:string};
type Props = {brands:Brand[]; selectedBrand?:string; role:string};
const dollars = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
const cash = (cents:number) => dollars.format(cents/100);
const date = new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});

const updates = [
  ["Executive briefing","See upcoming shows and outstanding invoices. Expand Business health to review one company at a time.","","Dashboard added"],
  ["People","See shared business roles without duplicate memberships. Select a business to review its team.","/people","Database queries tested"],
  ["Show Prep","Save a show date, then open its checklist from Calendar to assign production work.","/show-prep","Deployed"],
  ["Boutique inventory","Select Dionne’s Boutique and use Product Photos to upload a photo for the exact listing.","/inventory","Deployed"]
];

async function briefingData(ids:string[]){
  const sql=db();
  const [health,activity,shows]=await Promise.allSettled([
    sql`WITH period AS (SELECT (now() AT TIME ZONE 'America/Chicago')::date AS today)
    SELECT b.id,
      (SELECT count(*)::int FROM wgos.opportunities o WHERE o.brand_id=b.id AND o.archived_at IS NULL AND o.stage NOT IN ('WON','LOST')) AS opportunities,
      (SELECT count(*)::int FROM wgos.tasks t JOIN wgos.projects p ON p.id=t.project_id WHERE p.brand_id=b.id AND t.status NOT IN ('DONE','CANCELLED') AND t.due_at<now()) AS overdue,
      (SELECT count(*)::int FROM wgos.calendar_events e WHERE e.brand_id=b.id AND e.status='SCHEDULED' AND e.start_at BETWEEN now() AND now()+interval '7 days') AS appointments,
      (SELECT coalesce(sum(due_cents),0) FROM wgos.invoices i WHERE i.brand_id=b.id AND i.status IN ('OPEN','PARTIALLY_PAID') AND upper(i.currency)='USD') AS due,
      l.revenue,l.expenses,l.refunds,l.adjustments
    FROM wgos.brands b CROSS JOIN period
    CROSS JOIN LATERAL (
      SELECT sum(amount_cents) FILTER(WHERE entry_type='REVENUE') AS revenue,
        sum(amount_cents) FILTER(WHERE entry_type='EXPENSE') AS expenses,
        sum(amount_cents) FILTER(WHERE entry_type='REFUND') AS refunds,
        count(*) FILTER(WHERE entry_type='ADJUSTMENT')::int AS adjustments
      FROM wgos.contract_ledger_entries WHERE brand_id=b.id AND posted
        AND entry_date BETWEEN date_trunc('month',period.today)::date AND period.today
    ) l WHERE b.id=ANY(${ids}::text[])`,
    sql`SELECT brand_id,topic,status,count(*)::int AS total,max(coalesce(processed_at,created_at)) AS latest
      FROM wgos.outbox_events WHERE brand_id=ANY(${ids}::text[])
      AND (coalesce(processed_at,created_at)>=now()-interval '24 hours' OR status IN ('FAILED','PENDING','DEAD','DEAD_LETTER'))
      GROUP BY brand_id,topic,status ORDER BY (status='PROCESSED'),latest DESC`,
    sql`SELECT id,brand_id,event_name,event_start FROM wgos.production_events
      WHERE brand_id=ANY(${ids}::text[]) AND event_start>=now() AND status<>'CANCELLED'
      ORDER BY event_start`
  ]);
  return {health:health.status==='fulfilled'?health.value:null,
    activity:activity.status==='fulfilled'?activity.value:null,
    shows:shows.status==='fulfilled'?shows.value:null};
}

async function systemEvidence(){
  const sql=db();
  return sql`SELECT DISTINCT ON (component) component,status,occurred_at,correlation_id
    FROM wgos.system_health_events
    WHERE component='operations_cron' OR (component ~ '^R([1-9][0-9]?|1[0-9][0-9]|200)$'
      AND status IN ('PLANNED','DEVELOPED','INTEGRATED','AWAITING_VERIFICATION','VERIFIED_IN_PRODUCTION','REQUIRES_REPAIR')
      AND nullif(trim(correlation_id),'') IS NOT NULL)
    ORDER BY component,occurred_at DESC`;
}

export default async function ExecutiveBriefing({brands,selectedBrand,role}:Props){
  const scope=brands.filter(b=>!selectedBrand||b.id===selectedBrand);
  if(!scope.length)return <p>Business data unavailable.</p>;

  const suffix=selectedBrand?"?brand="+encodeURIComponent(selectedBrand):"";
  const admin=role==="OWNER"||role==="ADMIN";
  const [{health,activity,shows},evidence]=await Promise.all([
    briefingData(scope.map(b=>b.id)).catch(()=>({health:null,activity:null,shows:null})),
    admin?systemEvidence().catch(()=>null):null
  ]);
  const cron=evidence?.find(row=>row.component==="operations_cron");
  const releases=new Map(evidence?.filter(row=>row.component!=="operations_cron").map(row=>[row.component,row]));
  const processed=activity?.reduce((n,a)=>n+(a.status==="PROCESSED"?a.total:0),0);
  const due=health?.reduce((n,b)=>n+Number(b.due),0);
  const studio=studioPursuitBrand(scope,selectedBrand);
  const visibleUpdates=updates.filter(([, ,path])=>{
    if(path==="/show-prep")return Boolean(studio);
    if(path==="/inventory")return admin&&scope.some(b=>b.id==="dionnesBoutique");
    return true;
  });
  const build=process.env.VERCEL_GIT_COMMIT_SHA?.slice(0,8);
  const releaseTitle=process.env.VERCEL_GIT_COMMIT_MESSAGE?.split("\n")[0].slice(0,140);
  const releaseId=releaseTitle?.match(/^\[R([1-9]\d?|1\d\d|200)\]/)?.[1];
  const exceptions=activity?.filter(a=>!["PROCESSED","PENDING"].includes(a.status)).reduce((sum,a)=>sum+a.total,0);
  return <section className="briefing" aria-label="Executive briefing">
    <style>{`
      .briefing{margin:16px 0 22px;color:inherit;font-size:16px;line-height:1.5}
      .admin .briefing .workspaceSection{margin:8px 0!important;width:100%;color:inherit;background:transparent;border-radius:0;box-shadow:none}
      .admin .briefing .workspaceSection>summary{min-height:44px;padding:6px 0}
      .admin .briefing .workspaceSection>summary :is(strong,small,b){color:inherit}
      .briefing details{border-bottom:1px solid #82978969;padding:11px 0;scroll-margin-top:160px}
      .briefing summary{cursor:pointer;font-weight:650;padding:6px 0}
      .briefing a{color:inherit;text-decoration:underline;text-underline-offset:3px}
      .briefing .briefLine{display:flex;gap:10px 22px;flex-wrap:wrap;align-items:center}
      .briefing .briefRow{padding:12px 0;overflow-wrap:anywhere}
      .briefing .briefRow+.briefRow{border-top:1px solid #82978942}
      .briefing progress{accent-color:#42805a;max-width:100%}
      .briefing small{font-size:14px}
    `}</style>
    <div className="briefLine">
      <Link href={"/admin/calendar"+suffix}>{shows?shows.length+" upcoming shows":"Show count unavailable"}</Link>
      {admin&&<a href="#company-health">{due==null?"Invoices unavailable":cash(due)+" in open USD invoices"}</a>}
      <a href="#activity">{processed==null?"Activity unavailable":processed+" events processed in 24h"}</a>
    </div>
    {shows?.slice(0,3).map(show=><div key={show.id} className="briefRow">
      <Link href={"/admin/show-prep?brand="+encodeURIComponent(show.brand_id)+"&show="+show.id+"#show-checklist"}>{show.event_name} · {date.format(new Date(show.event_start))} CT →</Link>
    </div>)}
    <WorkspaceSection id="company-health" title="Business health" description={scope.length+" in view · Monthly results and upcoming work"}>
      {admin&&<small>Month to date, Central time. Profit uses posted contract revenue less expenses and refunds. Missing revenue, expenses or unresolved adjustments prevent a profit calculation.</small>}
      {scope.map(b=>{
        const row=health?.find(h=>h.id===b.id);
        const query="?brand="+encodeURIComponent(b.id);
        const profit=row&&row.revenue!=null&&row.expenses!=null&&!row.adjustments?Number(row.revenue)-Number(row.expenses)-Number(row.refunds):null;
        return <div className="briefRow" key={b.id}><strong>{b.name}</strong>
          {!row?<p>Figures unavailable</p>:<>
            <div className="briefLine"><Link href={"/admin"+query}>{row.opportunities} open opportunities</Link>
            <Link href={"/admin/operations"+query}>{row.overdue} overdue tasks</Link>
            <Link href={"/admin/calendar"+query}>{row.appointments} calendar events in 7 days</Link></div>
            {admin&&<><div className="briefLine"><span>Posted revenue {row.revenue==null?"unavailable":cash(Number(row.revenue))}</span>
              <span>Contract profit {profit==null?"unavailable":cash(profit)}</span>
              <Link href={"/admin/operations"+query+"#finance"}>{cash(Number(row.due))} outstanding →</Link></div>
              {profit!=null&&<label>Progress toward $1,000 monthly benchmark · {Math.round(profit/1000)}% <progress max={100000} value={Math.max(0,profit)}/></label>}</>}
          </>}
        </div>
      })}
    </WorkspaceSection>
    <details><summary>What’s new</summary>
      {admin&&build&&<p>Current release · {build} {releaseTitle&&<span> · {releaseTitle}</span>}</p>}
      {visibleUpdates.map(([name,help,path,status])=><div key={name} className="briefRow"><strong>{name}</strong> · {status}
        <div>{help}</div><Link href={"/admin"+path+(path==="/inventory"?"?brand=dionnesBoutique":path==="/show-prep"?"?brand="+encodeURIComponent(studio!.id):suffix)+(path?"":"#company-health")}>Try it now →</Link></div>)}
    </details>
    <WorkspaceSection id="activity" title="Automation activity" description={exceptions==null?"Activity unavailable":exceptions+" events to investigate"}>
      <small>Processed events in the last 24 hours and outstanding work. Times show processing or queue entry in Central time. Time savings are unmeasured.</small>
      {!activity?<p>Activity unavailable</p>:!activity.length?<p>No recent or outstanding events.</p>:activity.map(a=>
        <div className="briefRow" key={[a.brand_id,a.topic,a.status].join(":")}><strong>{scope.find(b=>b.id===a.brand_id)?.name}</strong> · {a.topic.replaceAll("_"," ").toLowerCase()} · {a.total} {a.status.toLowerCase()} · {date.format(new Date(a.latest))} CT</div>)}
    </WorkspaceSection>
    {admin&&<details><summary>System Intelligence</summary>
      <p>Current build {build||"identifier unavailable"} · {process.env.VERCEL_ENV||"local"}</p>
      <div>Ledger and operations {health?"loaded":"unavailable"} · Automation {activity?"loaded":"unavailable"} · Shows {shows?"loaded":"unavailable"}</div>
      {cron&&<p>Last operations run · {date.format(new Date(cron.occurred_at))} CT · {cron.status}</p>}
      <p>R1–R200 · {evidence?releases.size+" documented milestones":"Evidence records unavailable"}. Missing evidence leaves the release status unknown.</p>
      {Array.from({length:10},(_,i)=><details key={i}><summary>R{i*20+1}–R{i*20+20}</summary>
        {Array.from({length:20},(_,j)=>{
          const id="R"+(i*20+j+1);
          const record=releases.get(id);
          return <div key={id}>{id} · {record
            ? record.status.replaceAll("_"," ").toLowerCase()+" · "+record.correlation_id
            : id==="R"+releaseId?"Current build · Awaiting verification":"Evidence needed"}</div>
        })}</details>)}
    </details>}
  </section>
}
