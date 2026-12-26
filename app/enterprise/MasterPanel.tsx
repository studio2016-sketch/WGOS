"use client";
import {useState} from "react";
import Link from "next/link";
import {masterBusinessLinks} from "../../lib/enterprise/master-navigation.mjs";
import styles from "./workspace.module.css";
type Business={brandId:string;name:string;relationshipType:string|null;groupRef:string|null;displayLabel:string|null};
type Inventory={groups:{groupRef:string;businesses:Business[]}[];unassigned:Business[];total:number};

export default function MasterPanel({inventory,labels}:{inventory:Inventory;labels:Record<string,string>}){
 const [group,setGroup]=useState("ALL");
 const businesses=group==="ALL"?[...inventory.groups.flatMap(g=>g.businesses),...inventory.unassigned]:group==="UNASSIGNED"?inventory.unassigned:inventory.groups.find(g=>g.groupRef===group)?.businesses??[];
 return <section aria-label="Master Command" className={styles.masterPanel}>
 <header><div><small>WGOS / MASTER COMMAND</small><h2>Business administration</h2></div><label>Ownership group <select value={group} onChange={e=>setGroup(e.target.value)}><option value="ALL">All registered businesses</option>{inventory.groups.map(g=><option key={g.groupRef} value={g.groupRef}>{labels[g.groupRef]??g.groupRef}</option>)}<option value="UNASSIGNED">Unassigned</option></select></label></header>
 <p>{businesses.length} of {inventory.total} registered businesses. Ownership assignments are separate from administrative access.</p>
 <div className={styles.masterGrid}>{businesses.map(b=><article key={b.brandId}><small>{b.groupRef?labels[b.groupRef]??b.groupRef:"Ownership unassigned"}</small><h3>{b.displayLabel||b.name}</h3><p>{b.relationshipType?.replaceAll("_"," ")||"Relationship not classified"}</p><nav aria-label={b.name+" administration"}>{masterBusinessLinks(b.brandId).map(l=><Link key={l.href} href={l.href}>{l.label}</Link>)}</nav></article>)}</div>
 {!businesses.length&&<p role="status">No businesses assigned to this group.</p>}
 <p>Existing administrative tools retain their own authorization and scope checks. This directory does not grant new permissions or change ownership.</p>
 </section>;
}
