import Link from "next/link";
import AdminNav from "../AdminNav";
import {commandAccess,canManageBrand} from "../../../lib/authz";
import {configured,validBrand} from "../../../lib/entertainment-commerce";
import EntertainmentWorkspace from "./EntertainmentWorkspace";
export const dynamic="force-dynamic";
const choices=[{id:"jermaine",name:"Jermaine Williams"},{id:"charminJermaine",name:"Charmin & Jermaine"}] as const;
export default async function EntertainmentPage({searchParams}:{searchParams:Promise<{brand?:string}>}){
 const access=await commandAccess(),q=await searchParams;
 const eligible=[];
 for(const b of choices){if(configured(b.id)&&await canManageBrand(access.identity,b.id))eligible.push(b);}
 const brand=eligible.find(b=>b.id===q.brand)??(!q.brand?eligible[0]:undefined);
 return <main className="admin"><AdminNav active="inventory" brands={eligible} brand={brand?.id}/><header className="adminHead commandHero"><div><p className="eyebrow">WGOS · STAGING ONLY</p><h1>Entertainment commerce</h1><p>Manage synthetic concert tickets and merchandise, verify payments and check in guests. No real transactions or fulfillment.</p></div></header>
 <section className="adminPanel"><div className="adminActions">{eligible.map(b=><Link key={b.id} href={"/admin/entertainment?brand="+b.id} aria-current={b.id===brand?.id?"page":undefined}>{b.name}</Link>)}</div>{!brand?<p role="status">No configured and authorized test storefront is available. Production payments remain disabled.</p>:null}</section>
 {brand&&validBrand(brand.id)&&<EntertainmentWorkspace key={brand.id} brandId={brand.id}/>}</main>;
}
