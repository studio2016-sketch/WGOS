"use client";
import {useState} from "react";
import Link from "next/link";
import {masterBusinessLinks} from "../../lib/enterprise/master-navigation.mjs";
import styles from "./workspace.module.css";
type Business={brandId:string;name:string;relationshipType:string|null;groupRef:string|null;displayLabel:string|null};
type Inventory={groups:{groupRef:string;businesses:Business[]}[];unassigned:Business[];total:number};

type Attention={brandId:string;pending:number;processing:number;failed:number;processed:number;attention:string};
type Health={started:number;finished:number;completed:number;attention:number;overdue:number;restored:number};
export default function MasterPanel({inventory,labels,attention,health}:{inventory:Inventory;labels:Record<string,string>;attention?:Attention[];health?:Health}){
 const [group,setGroup]=useState("ALL");
 const businesses=group==="ALL"?[...inventory.groups.flatMap(g=>g.businesses),...inventory.unassigned]:group==="UNASSIGNED"?inventory.unassigned:inventory.groups.find(g=>g.groupRef===group)?.businesses??[];
 return <section aria-label="Master Command" className={styles.masterPanel}>
 <header><div><small>WGOS / MASTER COMMAND</small><h2>Business administration</h2></div><label>Ownership group <select value={group} onChange={e=>setGroup(e.target.value)}><option value="ALL">All registered businesses</option>{inventory.groups.map(g=><option key={g.groupRef} value={g.groupRef}>{labels[g.groupRef]??g.groupRef}</option>)}<option value="UNASSIGNED">Unassigned</option></select></label></header>
 <p>{businesses.length} of {inventory.total} registered businesses. Ownership assignments are separate from administrative access.</p>
 <h3>Automation service health</h3><p>Portfolio-wide recorded recovery telemetry, not independent proof of service availability or business outcomes.</p>
 {!health?<p role="status">Recovery health evidence unavailable.</p>:<div className={styles.scroll}><table><thead><tr>{["Started","Finished","Completed","Attention","Overdue starts","Reported corrections"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody><tr>{[health.started,health.finished,health.completed,health.attention,health.overdue,health.restored].map((v,i)=><td key={i}>{v}</td>)}</tr></tbody></table></div>}
 <h3>Workflow attention</h3><p>Recorded event counts, not verified business outcomes. Processing may be normal; reconcile failures before retrying.</p>
 {!attention?<p role="status">Workflow evidence unavailable.</p>:<div className={styles.scroll}><table><thead><tr>{["Business","Pending","Processing","Failed","Processed","Recommendation"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{businesses.map(b=>{const a=attention.find(x=>x.brandId===b.brandId);return <tr key={b.brandId}><th>{b.name}</th><td>{a?.pending??"—"}</td><td>{a?.processing??"—"}</td><td>{a?.failed??"—"}</td><td>{a?.processed??"—"}</td><td>{a?.attention.replaceAll("_"," ").toLowerCase()??"Unavailable"}</td></tr>})}</tbody></table></div>}
 <div className={styles.masterGrid}>{businesses.map(b=><article key={b.brandId}><small>{b.groupRef?labels[b.groupRef]??b.groupRef:"Ownership unassigned"}</small><h3>{b.displayLabel||b.name}</h3><p>{b.relationshipType?.replaceAll("_"," ")||"Relationship not classified"}</p><nav aria-label={b.name+" administration"}>{masterBusinessLinks(b.brandId).map(l=><Link key={l.href} href={l.href}>{l.label}</Link>)}</nav></article>)}</div>
 {!businesses.length&&<p role="status">No businesses assigned to this group.</p>}
 <p>Existing administrative tools retain their own authorization and scope checks. This directory does not grant new permissions or change ownership.</p>
 </section>;
}
