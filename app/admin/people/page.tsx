import AdminNav from "../AdminNav";
import {commandAccess} from "../../../lib/authz";
import {db} from "../../../lib/db";
import {getOperationsReferenceData} from "../../../lib/operations-board";
import {readPeopleDirectory} from "../../../lib/enterprise/people-evidence.mjs";

export default async function PeoplePage({searchParams}:{searchParams:Promise<{brand?:string}>}){
 const q=await searchParams;
 const access=await commandAccess();
 const refs:any=await getOperationsReferenceData(access.identity.auth_user_id,access.isGlobal);
 const brands:any[]=refs.brands||[];
 const selectedBrand=brands.some((b:any)=>b.id===q.brand)?String(q.brand):"";
 const sql=db();
 const people=await readPeopleDirectory((parts,...params)=>sql(parts,...params),String(access.identity.auth_user_id),selectedBrand||null);
 return <main className="admin">
  <AdminNav active="people" brands={brands} brand={selectedBrand}/>
  <header className="adminHead commandHero"><div><p className="eyebrow">WGOS · PEOPLE</p><h1>People & Responsibility</h1><p>See who is involved, which businesses they can access, and where ownership or assignment belongs.</p><div className="heroSignals"><span>● {people.length} PEOPLE</span><span>◈ {selectedBrand?"1 BUSINESS":"PORTFOLIO"}</span><span>↗ ROLE-AWARE</span></div></div></header>
  <section className="principle"><strong>Simple rule:</strong> people live here once. Projects, tasks, schedules and communications reference the same person record instead of duplicating personnel data.</section>
  <section className="peopleGrid">
   {people.map((p:any)=><article className="peopleCard" key={p.auth_user_id}>
    <div className="peopleAvatar">{String(p.display_name||p.email||"?").slice(0,1).toUpperCase()}</div>
    <div className="peopleIdentity"><small>{p.role||"TEAM"}</small><h2>{p.display_name||p.email}</h2><p>{p.email}</p></div>
    <div className="peopleScopes"><small>BUSINESS ACCESS</small><div>{(p.brands||[]).map((b:any)=><span key={b.id}>{b.name}<em>{b.membershipRole||""}</em></span>)}</div></div>
   </article>)}
   {!people.length&&<article className="adminPanel"><h2>No people in this scope yet.</h2><p className="muted">Add or assign personnel when the business is ready.</p></article>}
  </section>
 </main>;
}
