import Link from "next/link";
import AdminNav from "../AdminNav";
import CommunicationWorkspace from "../CommunicationWorkspace";
import {relationshipReferenceData} from "../../../lib/relationships";
import {listCommunicationThreads,listThreadMessages} from "../../../lib/communications";
import {commandAccess} from "../../../lib/authz";
export default async function CommunicationsPage({searchParams}:{searchParams:Promise<{thread?:string;brand?:string;view?:string}>}){
 const query=await searchParams;const access=await commandAccess();const trash=query.view==="trash";
 let refs:any={brands:[],organizations:[],contacts:[]},threads:any[]=[],messages:any[]=[];
 let unavailable=false;
 try{[refs,threads]=await Promise.all([relationshipReferenceData(),listCommunicationThreads(undefined,trash,access.isGlobal?undefined:access.brandIds||[])]);}catch{unavailable=true}
 if(!access.isGlobal){const allowed=new Set(access.brandIds||[]);refs={...refs,brands:refs.brands.filter((x:any)=>allowed.has(x.id)),organizations:refs.organizations.filter((x:any)=>(x.brand_ids||[]).some((id:string)=>allowed.has(id))),contacts:(refs.contacts||[]).filter((x:any)=>(x.brand_ids||[]).some((id:string)=>allowed.has(id)))};threads=threads.filter((x:any)=>allowed.has(x.brand_id));}
 const selectedBrand=refs.brands.some((b:any)=>b.id===query.brand)?String(query.brand):"";
 if(selectedBrand)threads=threads.filter((x:any)=>x.brand_id===selectedBrand);
 const selected=threads.find((x:any)=>String(x.id)===query.thread)||threads[0];
 if(selected)try{messages=await listThreadMessages(String(selected.id));}catch{unavailable=true}
 const scope=selectedBrand?"brand="+encodeURIComponent(selectedBrand):"";
 const inboxUrl="/admin/communications"+(scope?"?"+scope:"");const trashUrl="/admin/communications?view=trash"+(scope?"&"+scope:"");
 return <main className="admin communicationsPage">
  <AdminNav active="messages" brands={refs.brands} brand={selectedBrand}/>
  <header className="communicationsHeading">
   <h1>Communications</h1>
   <nav className="conversationViews" aria-label="Conversation folders">
    <Link aria-current={!trash?"page":undefined} href={inboxUrl}>Inbox</Link>
    <Link aria-current={trash?"page":undefined} href={trashUrl}>Trash</Link>
   </nav>
  </header>
  {unavailable&&<p role="status">Some conversations could not be loaded. Please refresh.</p>}
  <CommunicationWorkspace threads={threads} messages={messages} brands={refs.brands}
   organizations={refs.organizations} contacts={refs.contacts||[]} selectedId={selected?.id}
   focusConversation={Boolean(query.thread&&query.thread===String(selected?.id))} selectedBrand={selectedBrand} trash={trash} ownerResponseEnabled={process.env.WGOS_OWNER_INBOUND_ALERTS_ENABLED==="true"} ownerDraftEnabled={process.env.WGOS_OWNER_INBOUND_ALERTS_ENABLED==="true"&&process.env.WGOS_OWNER_RESPONSE_DRAFTS_ENABLED==="true"} ownerApprovalEnabled={process.env.WGOS_OWNER_RESPONSE_APPROVALS_ENABLED==="true"}/>
 </main>;
}
