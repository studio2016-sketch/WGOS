"use client";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import InquiryContactDetails from "./InquiryContactDetails";

export default function CommunicationWorkspace({threads,messages,brands,organizations,contacts,selectedId,selectedBrand="",trash=false}:{threads:any[];messages:any[];brands:any[];organizations:any[];contacts:any[];selectedId?:string;selectedBrand?:string;trash?:boolean}){
 const router=useRouter();const conversationRef=useRef<HTMLDivElement>(null);const composerRef=useRef<HTMLTextAreaElement>(null);const [composerError,setComposerError]=useState("");const [confirmDelete,setConfirmDelete]=useState(false);const [busy,setBusy]=useState("");const [note,setNote]=useState("");const [error,setError]=useState("");const [newThread,setNewThread]=useState({brandId:brands[0]?.id||"",channel:"EMAIL",subject:"",organizationId:"",contactId:""});
 const selected=threads.find(t=>String(t.id)===String(selectedId))||threads[0];const scopedContacts=contacts.filter((c:any)=>!newThread.organizationId||String(c.organization_id||"")===String(newThread.organizationId));const waiting=threads.filter(t=>String(t.recent_direction||"").toUpperCase()==="INBOUND").length;
 useEffect(()=>{setNote("");setConfirmDelete(false);setError("");setComposerError("")},[selectedId,trash]);
 const scope=selectedBrand?"&brand="+encodeURIComponent(selectedBrand):"";
 const folderUrl="/admin/communications"+(trash?"?view=trash"+(scope||""):selectedBrand?"?brand="+encodeURIComponent(selectedBrand):"");
 function threadUrl(id:string){return "/admin/communications?thread="+encodeURIComponent(id)+scope+(trash?"&view=trash":"")}
 async function changeDeleted(deleted:boolean){if(!selected)return;setBusy("delete");setError("");try{const response=await fetch("/api/admin/communications/"+encodeURIComponent(selected.id),{method:deleted?"DELETE":"PATCH",headers:{"content-type":"application/json"},...(deleted?{}:{body:JSON.stringify({action:"restore"})})});const result=await response.json();if(!response.ok)throw new Error(result.error||"Unable to update conversation");setConfirmDelete(false);setNote("");router.replace(folderUrl);router.refresh()}catch(e){setError(e instanceof Error?e.message:"Unable to update conversation")}finally{setBusy("")}}
 useEffect(()=>{if(!selectedId||!conversationRef.current)return;const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;requestAnimationFrame(()=>conversationRef.current?.scrollIntoView({behavior:reduced?"auto":"smooth",block:"start"}));},[selectedId]);
 async function createThread(){setBusy("thread");setError("");try{const response=await fetch("/api/admin/communications",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(newThread)});const result=await response.json();if(!response.ok)throw new Error(result.error||"Unable to create thread");router.push("/admin/communications?thread="+encodeURIComponent(result.thread.id)+scope);router.refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to create thread");}finally{setBusy("");}}
 const submittingMessage=busy==="message"||busy==="send";

 function readMessage(){
  const body=note.trim();
  if(body)return body;
  setComposerError("Write a message or call note first.");
  composerRef.current?.focus();
  return null;
 }

 async function submitMessage(action:"send"|"message",direction?:string){
  if(!selected||trash||submittingMessage)return;
  const isEmail=action==="send";
  const body=readMessage();
  if(!body)return;
  if(isEmail&&!selected.contact_email?.trim()){
   setComposerError("This conversation needs a contact email before you can send a reply.");
   return;
  }
  const fallback=isEmail?"Unable to send email":"Unable to log message";
  setBusy(action);setComposerError("");
  try{
   const endpoint=isEmail?"send":"messages";
   const response=await fetch("/api/admin/communications/"+encodeURIComponent(selected.id)+"/"+endpoint,{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify(isEmail?{body}:{direction,body})
   });
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||fallback);
   setNote("");router.refresh();
  }catch(e){
   setComposerError(e instanceof Error?e.message:fallback);
  }finally{
   setBusy("");
  }
 }
 return <section className="communicationsWorkspace"><div className="workspaceTitle"><div><p className="eyebrow">UNIFIED CONVERSATIONS</p><h2>{trash?"Deleted conversations":"Communications"}</h2><p className="muted">A brand-safe record for client email, text, calls, portal conversations and their next actions.</p></div></div>{error&&<p className="lifecycleMessage">{error}</p>}<div className="conversationSignals"><span><b>{waiting}</b> CLIENT REPLIES</span><span><b>{threads.filter(t=>String(t.status).toUpperCase()==="OPEN").length}</b> OPEN THREADS</span><span><b>{threads.filter(t=>String(t.channel).toUpperCase()==="EMAIL").length}</b> EMAIL</span></div><div className="communicationsLayout"><aside className="adminPanel communicationRail">{!trash&&<div><p className="eyebrow">NEW THREAD</p><label>Brand<select value={newThread.brandId} onChange={e=>setNewThread({...newThread,brandId:e.target.value})}>{brands.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label>Channel<select value={newThread.channel} onChange={e=>setNewThread({...newThread,channel:e.target.value})}>{["EMAIL","SMS","PHONE","PORTAL","OTHER"].map(x=><option key={x}>{x}</option>)}</select></label><label>Subject<input value={newThread.subject} onChange={e=>setNewThread({...newThread,subject:e.target.value})} placeholder="Client or project conversation"/></label><label>Organization<select value={newThread.organizationId} onChange={e=>setNewThread({...newThread,organizationId:e.target.value,contactId:""})}><option value="">Direct / unassigned</option>{organizations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label><label>Contact<select value={newThread.contactId} onChange={e=>setNewThread({...newThread,contactId:e.target.value})}><option value="">No contact selected</option>{scopedContacts.map((c:any)=><option key={c.id} value={c.id}>{[c.first_name,c.last_name].filter(Boolean).join(" ")||c.email||"Contact"}{c.email?" · "+c.email:""}</option>)}</select></label><button className="primary" disabled={busy==="thread"||!newThread.brandId} onClick={createThread}>{busy==="thread"?"Creating…":"Create Thread"}</button></div>}<div className="threadList">{threads.map(t=><button key={t.id} className={String(t.id)===String(selected?.id)?"threadSelect active":"threadSelect"} onClick={()=>router.push(threadUrl(t.id))}><span>{t.channel}</span><strong>{t.subject||t.organization_name||"Untitled conversation"}</strong><InquiryContactDetails thread={t} compact/><small>{t.brand_name} · {t.recent_direction||"NO MESSAGES"}</small></button>)}</div></aside><div className="adminPanel conversationPanel" ref={conversationRef} tabIndex={-1}>{!selected?<div className="emptyAttention"><h2>{trash?"Trash is empty.":"No conversations yet."}</h2><p>{trash?"Deleted conversations will appear here.":"Create the first client conversation above."}</p></div>:<><div className="conversationHead"><div><p className="eyebrow">{selected.channel} · {selected.brand_name}</p><h2>{selected.subject||selected.organization_name||"Conversation"}</h2><p className="muted">{selected.organization_name||"Direct client conversation"}</p></div><div className="conversationControls"><span className="status">{selected.status}</span>{trash?<button disabled={Boolean(busy)} onClick={()=>changeDeleted(false)}>{busy==="delete"?"Restoring…":"Restore conversation"}</button>:<button className="deleteConversation" disabled={Boolean(busy)} onClick={()=>setConfirmDelete(true)}>Delete conversation</button>}</div></div><InquiryContactDetails thread={selected}/>{confirmDelete&&<div className="deleteConfirmation" role="alertdialog" aria-label="Delete conversation" aria-describedby="delete-description"><strong>Move this conversation to Trash?</strong><p id="delete-description">You can restore it from Trash. This only removes the conversation from WGOS active views; it does not delete email from Gmail or remove clients, proposals, or contracts.</p><div><button disabled={Boolean(busy)} onClick={()=>setConfirmDelete(false)}>Cancel</button><button className="deleteConversation" disabled={Boolean(busy)} onClick={()=>changeDeleted(true)}>{busy==="delete"?"Deleting…":"Move to Trash"}</button></div></div>}<div className="messageTimeline">{messages.length===0?<p className="muted">No messages logged yet.</p>:messages.map(m=><article className={"messageCard "+String(m.direction||"").toLowerCase()} key={m.id}><small>{m.direction} · {new Date(m.occurred_at).toLocaleString()}</small><p>{m.body_ref}</p></article>)}</div>{!trash&&<div className="messageComposer"><label>Message or call note<textarea ref={composerRef} rows={4} value={note} aria-describedby={composerError?"message-composer-error":undefined} onChange={e=>{setNote(e.target.value);setComposerError("")}} placeholder="Capture the decision, promise, or follow-up while it is fresh."/></label>{composerError&&<p id="message-composer-error" role="alert">{composerError}</p>}<div><button disabled={submittingMessage} onClick={()=>submitMessage("message","INBOUND")}>{busy==="message"?"Saving…":"Log Inbound"}</button><button disabled={submittingMessage} onClick={()=>submitMessage("message","OUTBOUND")}>Log Outbound</button>{String(selected.channel).toUpperCase()==="EMAIL"&&<button className="primary" disabled={submittingMessage} onClick={()=>submitMessage("send")}>{busy==="send"?"Sending…":"Send Email →"}</button>}</div></div>}</>}</div></div></section>;
}
