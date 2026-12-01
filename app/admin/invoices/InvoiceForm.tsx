"use client";
import {useState} from "react";
import {issueInvoice} from "./actions";
import {quoteCents} from "./pricing";
export default function InvoiceForm({brands,selected}:{brands:{id:string,name:string}[],selected?:string}) {
  const [net,N]=useState(""),[rate,R]=useState("0"),[fixed,F]=useState("0");
  const [busy,B]=useState(false),[message,M]=useState(""),[url,U]=useState("");
  const [request,K]=useState("");
  let cents=0;
  try {cents=quoteCents(Math.round(Number(net)*100),Math.round(Number(rate)*100),Math.round(Number(fixed)*100));} catch {}
  return <form className="panel" onChange={()=>{K("");U("");M("")}} onSubmit={async e=>{
    e.preventDefault();if(busy||url||!cents)return;
    const data=new FormData(e.currentTarget),key=request||crypto.randomUUID();K(key);B(true);M("");
    try {const result=await issueInvoice(data,key,cents);if(result.url)U(result.url);else M(result.error||"Invoice unavailable.");}
    catch {M("Creation could not be confirmed. Retry with the same details.");} finally {B(false)}
  }}><fieldset disabled={busy}><label>Issuing business<select name="brand" defaultValue={selected||""} required><option value="">Choose business</option>{brands.map(b=><option value={b.id} key={b.id}>{b.name}</option>)}</select></label>
  <label>Invoice provider<select name="provider"><option value="stripe">Stripe · card</option><option value="paypal">PayPal</option></select></label>
  <label>Client email<input name="email" type="email" required/></label>
  <label>Service or product<input name="description" maxLength={120} required/></label>
  <label>Amount (USD)<input type="number" min=".01" step=".01" required value={net} onChange={e=>N(e.target.value)}/></label>
  <details><summary>Price new work to cover estimated processing costs</summary><p>Use your merchant rate when setting a new price for all payment methods. For an agreed invoice total, leave both fields at zero.</p>
  <label>Estimated rate (%)<input type="number" min="0" max="99.99" step=".01" value={rate} onChange={e=>R(e.target.value)}/></label>
  <label>Fixed processing cost (USD)<input type="number" min="0" step=".01" value={fixed} onChange={e=>F(e.target.value)}/></label></details>
  <p>Client invoice total <strong>${(cents/100).toFixed(2)}</strong></p>
  <button disabled={!cents||busy||!!url}>{busy?"Creating…":"Create payable link"}</button></fieldset>
  <p role="status">{message}</p>{url&&<label>Shareable invoice link<input readOnly value={url} onFocus={e=>e.target.select()}/><a href={url} target="_blank" rel="noreferrer">Open invoice</a></label>}</form>
}
