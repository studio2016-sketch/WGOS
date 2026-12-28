"use client";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import InquiryContactDetails from "./InquiryContactDetails";

function needsReply(thread:any){
 return thread.recent_direction==="INBOUND"&&!["CLOSED","ARCHIVED","DELETED"].includes(String(thread.status).toUpperCase());
}

export default function CommunicationWorkspace({threads,messages,brands,organizations,contacts,selectedId,focusConversation=false,selectedBrand="",trash=false,ownerResponseEnabled=false,ownerDraftEnabled=false}:{threads:any[];messages:any[];brands:any[];organizations:any[];contacts:any[];selectedId?:string;focusConversation?:boolean;selectedBrand?:string;trash?:boolean;ownerResponseEnabled?:boolean;ownerDraftEnabled?:boolean}){
 const router=useRouter();const conversationRef=useRef<HTMLDivElement>(null);const composerRef=useRef<HTMLTextAreaElement>(null);const [composerError,setComposerError]=useState("");const [confirmDelete,setConfirmDelete]=useState(false);const [busy,setBusy]=useState("");const [note,setNote]=useState("");const [error,setError]=useState("");const [newThread,setNewThread]=useState({brandId:brands[0]?.id||"",channel:"EMAIL",subject:"",organizationId:"",contactId:""});
 const [threadError,setThreadError]=useState("");
 const [prepared,setPrepared]=useState<{threadId:string;messageId:string;body:string;reviewChecks:string[]}|null>(null);
 const selected=threads.find(t=>String(t.id)===String(selectedId))||threads[0];const scopedContacts=contacts.filter((c:any)=>!newThread.organizationId||String(c.organization_id||"")===String(newThread.organizationId));const waiting=threads.filter(needsReply);
 const inbox=trash?threads:[...waiting,...threads.filter(t=>!needsReply(t))];
 useEffect(()=>{setNote("");setConfirmDelete(false);setError("");setComposerError("")},[selectedId,trash]);
 const scope=selectedBrand?"&brand="+encodeURIComponent(selectedBrand):"";
 const folderUrl="/admin/communications"+(trash?"?view=trash"+(scope||""):selectedBrand?"?brand="+encodeURIComponent(selectedBrand):"");
 function threadUrl(id:string){return "/admin/communications?thread="+encodeURIComponent(id)+scope+(trash?"&view=trash":"")}
 async function changeDeleted(deleted:boolean){if(!selected)return;setBusy("delete");setError("");try{const response=await fetch("/api/admin/communications/"+encodeURIComponent(selected.id),{method:deleted?"DELETE":"PATCH",headers:{"content-type":"application/json"},...(deleted?{}:{body:JSON.stringify({action:"restore"})})});const result=await response.json();if(!response.ok)throw new Error(result.error||"Unable to update conversation");setConfirmDelete(false);setNote("");router.replace(folderUrl);router.refresh()}catch(e){setError(e instanceof Error?e.message:"Unable to update conversation")}finally{setBusy("")}}
 useEffect(()=>{if(!focusConversation||!selectedId||!conversationRef.current)return;const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;requestAnimationFrame(()=>conversationRef.current?.scrollIntoView({behavior:reduced?"auto":"smooth",block:"start"}));},[focusConversation,selectedId]);
 async function createThread(){setBusy("thread");setThreadError("");try{const response=await fetch("/api/admin/communications",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(newThread)});const result=await response.json();if(!response.ok)throw new Error(result.error||"Unable to create thread");router.push(threadUrl(result.thread.id),{scroll:false});router.refresh();}catch(e){setThreadError(e instanceof Error?e.message:"Unable to create thread");}finally{setBusy("");}}
 const latest=messages.at(-1);
 const currentDraft=prepared&&prepared.threadId===String(selected?.id)&&prepared.messageId===String(latest?.id)&&latest?.direction==="INBOUND"&&!trash?prepared:null;
 useEffect(()=>{setPrepared(null)},[selected?.id,latest?.id,trash]);
 async function chooseResponse(mode:"PERSONAL"|"AI_DRAFT"){
 if(!selected||latest?.direction!=="INBOUND"||busy||(mode==="AI_DRAFT"&&!ownerDraftEnabled))return;
 setBusy("response");setComposerError("");
 try{const r=await fetch("/api/admin/communications/"+encodeURIComponent(selected.id)+"/response-choice",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({messageId:latest.id,mode})});if(!r.ok)throw Error("Response choice unavailable, superseded or already recorded.");const result=await r.json();
 if(mode==="AI_DRAFT"){
  const d=result?.draft;
  if(d?.threadId!==String(selected.id)||d?.messageId!==String(latest.id)||d?.externalExecution!==false||d?.reviewRequired!==true||d?.draftKind!=="RULES_BASED"||typeof d?.body!=="string"||!Array.isArray(d?.reviewChecks)||!d.reviewChecks.every((x:unknown)=>typeof x==="string"))throw Error("Draft could not be verified.");
  setPrepared({threadId:d.threadId,messageId:d.messageId,body:d.body,reviewChecks:d.reviewChecks});
 }else{setPrepared(null);setComposerError("Personal response selected. Write your reply below.");composerRef.current?.focus()}}catch(e){setComposerError(e instanceof Error?e.message:"Unable to record choice")}finally{setBusy("")}
 }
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
  if(isEmail&&!selected.reply_email?.trim()){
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
 return <section className="communicationsWorkspace" aria-label="Conversations">
  <div className="communicationsLayout">
   <aside className="adminPanel communicationRail" id="conversation-list" aria-labelledby="conversation-list-heading">
    <header className="conversationListHead">
     <h2 id="conversation-list-heading">{trash?"Deleted conversations":"Conversations"}</h2>
     <p>{threads.length} total{!trash&&waiting.length>0?" · "+waiting.length+" awaiting reply":""}</p>
    </header>
    <div className="threadList">
     {inbox.map(t=><button key={t.id} className={String(t.id)===String(selected?.id)?"threadSelect active":"threadSelect"}
      aria-current={String(t.id)===String(selected?.id)?"true":undefined} onClick={()=>router.push(threadUrl(t.id),{scroll:false})}>
      <span>{t.brand_name||t.channel}{!trash&&needsReply(t)?" · Needs reply":""}</span>
      <strong>{t.subject||t.organization_name||"Untitled conversation"}</strong>
      <InquiryContactDetails thread={t} compact/>
     </button>)}
    </div>
    {!trash&&<details className="newConversation">
     <summary>New conversation</summary>
     <div>
      {threadError&&<p role="alert">{threadError}</p>}
      <label>Brand<select value={newThread.brandId} onChange={e=>setNewThread({...newThread,brandId:e.target.value})}>{brands.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label>Channel<select value={newThread.channel} onChange={e=>setNewThread({...newThread,channel:e.target.value})}>{["EMAIL","SMS","PHONE","PORTAL","OTHER"].map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Subject<input value={newThread.subject} onChange={e=>setNewThread({...newThread,subject:e.target.value})} placeholder="Client or project conversation"/></label>
      <label>Organization<select value={newThread.organizationId} onChange={e=>setNewThread({...newThread,organizationId:e.target.value,contactId:""})}><option value="">Direct / unassigned</option>{organizations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <label>Contact<select value={newThread.contactId} onChange={e=>setNewThread({...newThread,contactId:e.target.value})}><option value="">No contact selected</option>{scopedContacts.map((c:any)=><option key={c.id} value={c.id}>{[c.first_name,c.last_name].filter(Boolean).join(" ")||c.email||"Contact"}{c.email?" · "+c.email:""}</option>)}</select></label>
      <button className="primary" disabled={busy==="thread"||!newThread.brandId} onClick={createThread}>{busy==="thread"?"Creating…":"Create Thread"}</button>
     </div>
    </details>}
   </aside>
   <div className="adminPanel conversationPanel" ref={conversationRef} tabIndex={-1}>
    {error&&<p role="alert">{error}</p>}
    {!selected?<div className="emptyAttention"><h2>{trash?"Trash is empty.":"No conversations yet."}</h2></div>:<>
     <header className="conversationHead">
      <div>
       <a className="conversationListLink" href="#conversation-list">All conversations</a>
       <p className="conversationBrand">{selected.channel} · {selected.brand_name}</p>
       <h2>{selected.subject||selected.organization_name||"Conversation"}</h2>
      </div>
     </header>
     <InquiryContactDetails thread={selected}/>
     <div className="messageTimeline">
      {messages.length===0?<p className="muted">No messages logged yet.</p>:messages.map(m=><article className={"messageCard "+String(m.direction||"").toLowerCase()} key={m.id}>
       <small>{m.direction==="INBOUND"?"Received":"Sent"} · {new Date(m.occurred_at).toLocaleString()}</small>
       <p>{m.body_ref}</p>
      </article>)}
     </div>
     {!trash&&<div className="messageComposer">
      {ownerResponseEnabled&&latest?.direction==="INBOUND"&&<div><button disabled={Boolean(busy)} onClick={()=>chooseResponse("PERSONAL")}>Respond personally</button>{ownerDraftEnabled&&<button disabled={Boolean(busy)} onClick={()=>chooseResponse("AI_DRAFT")}>Prepare response draft</button>}</div>}
      {currentDraft&&<section className="principle" aria-label="Prepared response for review">
       <h3>Prepared response — review only</h3><p>Rules-based suggestion. Nothing has been sent. This editable draft is separate from the send composer and is not saved automatically.</p>
       <label>Draft text<textarea rows={8} value={currentDraft.body} onChange={e=>setPrepared({...currentDraft,body:e.target.value})}/></label>
       <ul>{currentDraft.reviewChecks.map(check=><li key={check}>{check}</li>)}</ul>
       <button type="button" onClick={()=>setPrepared(null)}>Dismiss draft</button>
      </section>}
      <label>Message or call note<textarea ref={composerRef} rows={4} value={note} aria-describedby={composerError?"message-composer-error":undefined} onChange={e=>{setNote(e.target.value);setComposerError("")}} placeholder="Write your reply or log a call."/></label>
      {composerError&&<p id="message-composer-error" role="alert">{composerError}</p>}
      <div>
       <button disabled={submittingMessage} onClick={()=>submitMessage("message","INBOUND")}>{busy==="message"?"Saving…":"Log Inbound"}</button>
       <button disabled={submittingMessage} onClick={()=>submitMessage("message","OUTBOUND")}>Log Outbound</button>
       {String(selected.channel).toUpperCase()==="EMAIL"&&<button className="primary" disabled={submittingMessage} onClick={()=>submitMessage("send")}>{busy==="send"?"Sending…":"Send Email →"}</button>}
      </div>
     </div>}
     <footer className="conversationControls">
      <span className="status">{selected.status}</span>
      {trash?<button disabled={Boolean(busy)} onClick={()=>changeDeleted(false)}>{busy==="delete"?"Restoring…":"Restore conversation"}</button>:<button className="deleteConversation" disabled={Boolean(busy)} onClick={()=>setConfirmDelete(true)}>Delete conversation</button>}
     </footer>
     {confirmDelete&&<div className="deleteConfirmation" role="alertdialog" aria-label="Delete conversation" aria-describedby="delete-description">
      <strong>Move this conversation to Trash?</strong>
      <p id="delete-description">You can restore the conversation from Trash. Emails and client records stay available.</p>
      <div><button disabled={Boolean(busy)} onClick={()=>setConfirmDelete(false)}>Cancel</button><button className="deleteConversation" disabled={Boolean(busy)} onClick={()=>changeDeleted(true)}>{busy==="delete"?"Deleting…":"Move to Trash"}</button></div>
     </div>}
    </>}
   </div>
  </div>
 </section>;
}
