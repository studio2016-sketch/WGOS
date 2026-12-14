import Link from "next/link";

export const pipelineStages = [
 {id:"NEW", label:"New", tone:"sage"},
 {id:"QUALIFYING", label:"Qualifying", tone:"teal"},
 {id:"DISCOVERY", label:"Discovery", tone:"blue"},
 {id:"PROPOSAL", label:"Proposal", tone:"violet"},
 {id:"NEGOTIATION", label:"Negotiation", tone:"amber"},
] as const;

const deliveryStatuses = [
 {id:"ACTIVE", label:"Active", tone:"sage"},
 {id:"PLANNING", label:"Planning", tone:"blue"},
 {id:"BLOCKED", label:"Blocked", tone:"amber"},
] as const;

type Opportunity = {stage:string};
type Project = {brand_id:string;status:string};
type Brand = {id:string;name:string};
type ChartsProps = {
 opportunities:Opportunity[];
 projects:Project[];
 brands:Brand[];
 selectedBrand?:string;
 pipelineAvailable:boolean;
 deliveryAvailable:boolean;
};

export function pipelineHref(brand?:string,stage?:string){
 const params=new URLSearchParams();
 if(brand)params.set("brand",brand);
 if(stage)params.set("stage",stage);
 const query=params.toString();
 return "/admin"+(query?"?"+query:"")+"#commercial";
}

export default function OverviewCharts({opportunities,projects,brands,selectedBrand,pipelineAvailable,deliveryAvailable}:ChartsProps){
 const stages=pipelineStages.map(stage=>({...stage,count:opportunities.filter(o=>o.stage===stage.id).length}));
 const pipelineTotal=stages.reduce((total,stage)=>total+stage.count,0);
 const maxStage=Math.max(1,...stages.map(stage=>stage.count));

 const delivery=brands.filter(brand=>!selectedBrand||brand.id===selectedBrand).map(brand=>{
  const statuses=deliveryStatuses.map(status=>({...status,count:projects.filter(p=>p.brand_id===brand.id&&p.status===status.id).length}));
  return {...brand,statuses,total:statuses.reduce((total,status)=>total+status.count,0)};
 }).filter(brand=>brand.total>0).sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name));
 const maxDelivery=Math.max(1,...delivery.map(brand=>brand.total));
 const projectHref="/admin/operations"+(selectedBrand?"?brand="+encodeURIComponent(selectedBrand):"");

 function renderDelivery(rows:typeof delivery){
  return <ul className="overviewChartRows">{rows.map(brand=><li key={brand.id}>
   <Link href={"/admin/operations?brand="+encodeURIComponent(brand.id)}>
    <div className="overviewChartRowHead"><span>{brand.name}</span><strong>{brand.total}</strong></div>
    <div className="overviewChartTrack" aria-hidden="true">{brand.statuses.map(status=>status.count>0&&<span key={status.id} data-tone={status.tone} style={{width:100*status.count/maxDelivery+"%"}}/>)}</div>
    <small>{brand.statuses.map(status=>status.count+" "+status.label.toLowerCase()).join(" · ")}</small>
   </Link>
  </li>)}</ul>;
 }

 return <section className="overviewCharts" aria-label="Business charts">
  <article className="overviewChart" aria-labelledby="overview-pipeline-title">
   <div className="overviewChartHead">
    <div><h2 id="overview-pipeline-title">Sales pipeline</h2><p>Open opportunities by stage</p></div>
    <Link href={pipelineHref(selectedBrand)}>View pipeline <span aria-hidden="true">→</span></Link>
   </div>
   {!pipelineAvailable?<p role="status">Pipeline records could not be loaded.</p>:!pipelineTotal?<p>No open opportunities in this view.</p>:
    <ul className="overviewChartRows">{stages.map(stage=><li key={stage.id}>
     <Link href={pipelineHref(selectedBrand,stage.id)}>
      <div className="overviewChartRowHead"><span>{stage.label}</span><strong>{stage.count}</strong></div>
      <div className="overviewChartTrack" aria-hidden="true"><span data-tone={stage.tone} style={{width:100*stage.count/maxStage+"%"}}/></div>
     </Link>
    </li>)}</ul>}
  </article>
  <article className="overviewChart" aria-labelledby="overview-delivery-title">
   <div className="overviewChartHead">
    <div><h2 id="overview-delivery-title">Project delivery</h2><p>Current work by business</p></div>
    <Link href={projectHref}>View projects <span aria-hidden="true">→</span></Link>
   </div>
   {!deliveryAvailable?<p role="status">Project records could not be loaded.</p>:!delivery.length?<p>No current projects in this view.</p>:<>
    <ul className="overviewChartLegend" aria-label="Project statuses">{deliveryStatuses.map(status=><li key={status.id}><span data-tone={status.tone} aria-hidden="true"/>{status.label}</li>)}</ul>
    {renderDelivery(delivery.slice(0,4))}
    {delivery.length>4&&<details className="overviewChartExtra"><summary>Show {delivery.length-4} more {delivery.length===5?"business":"businesses"}</summary>{renderDelivery(delivery.slice(4))}</details>}
   </>}
  </article>
 </section>;
}
