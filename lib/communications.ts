import "server-only";
import {db} from "./db";
import {resolveCommunicationSender} from "./communication-sender.mjs";
import {dispatchOwnerAlerts} from "./owner-inbound-server";
import {sendGoogleEmail,getGoogleGmailThread,googleManagementConfigured} from "./google-workspace";

const channels=new Set(["EMAIL","SMS","PHONE","PORTAL","OTHER"]);
const directions=new Set(["INBOUND","OUTBOUND"]);
const emailAddressPattern="^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+([.][a-z0-9-]+)+$";

export async function listCommunicationThreads(brandId?:string,trash:boolean|null=false,allowedBrandIds?:string[],threadId?:string){
 const sql=db();
 return sql`
  SELECT t.*, b.name brand_name, o.name organization_name,
   COALESCE(i.contact_name,CASE WHEN i.message_id IS NULL OR lower(i.contact_email)=lower(btrim(c.email))
    THEN NULLIF(trim(concat_ws(' ',c.first_name,c.last_name)),'') END) contact_name,
   CASE WHEN recipient.email ~* ${emailAddressPattern} THEN recipient.email END reply_email,
   COALESCE(i.phone,CASE WHEN i.message_id IS NULL OR (NOT i.has_snapshot AND lower(i.contact_email)=lower(btrim(c.email)))
    THEN NULLIF(btrim(c.phone),'') END) contact_phone,
   i.event_date inquiry_event_date,
   i.accommodations inquiry_accommodations, i.budget inquiry_budget,
   x.sender_name, x.sender_email, x.reply_to_email,
   m.direction recent_direction, m.body_ref recent_body, m.occurred_at recent_at
  FROM wgos.communication_threads t
  JOIN wgos.brands b ON b.id=t.brand_id
  LEFT JOIN wgos.organizations o ON o.id=t.organization_id
  LEFT JOIN wgos.contacts c ON c.id=t.contact_id
  LEFT JOIN wgos.brand_experience_profiles x ON x.brand_id=t.brand_id
  LEFT JOIN LATERAL (
   SELECT direction,body_ref,occurred_at FROM wgos.communication_messages cm
   WHERE cm.thread_id=t.id ORDER BY occurred_at DESC LIMIT 1
  ) m ON true
  LEFT JOIN LATERAL (
   SELECT cm.id message_id,cm.metadata ? 'inquiryContact' has_snapshot,
    COALESCE(NULLIF(btrim(cm.metadata#>>'{inquiryContact,name}'),''),NULLIF(btrim(p.contact_name),'')) contact_name,
    COALESCE(NULLIF(btrim(cm.metadata#>>'{inquiryContact,email}'),''),
     CASE WHEN btrim(cm.sender_ref) ~* ${emailAddressPattern} THEN btrim(cm.sender_ref) END,
     NULLIF(btrim(p.contact_email),'')) contact_email,
    CASE WHEN cm.metadata ? 'inquiryContact' THEN NULLIF(btrim(cm.metadata#>>'{inquiryContact,phone}'),'')
     WHEN jsonb_typeof(p.discovery->'phone')='string' THEN NULLIF(btrim(p.discovery->>'phone'),'') END phone,
    p.target_date::text event_date,
    CASE WHEN jsonb_typeof(p.discovery->'accommodations')='string' THEN p.discovery->>'accommodations' END accommodations,
    CASE WHEN jsonb_typeof(p.discovery->'budget')='string' THEN p.discovery->>'budget' END budget
   FROM wgos.communication_messages cm
   LEFT JOIN wgos.opportunities p ON p.id=CASE
    WHEN cm.metadata->>'opportunityId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN (cm.metadata->>'opportunityId')::uuid END
     AND p.brand_id=t.brand_id AND p.source='PUBLIC_WEB_INQUIRY'
   WHERE cm.thread_id=t.id AND cm.direction='INBOUND' AND cm.metadata->>'source'='PUBLIC_WEB_INQUIRY'
   ORDER BY cm.occurred_at,cm.id LIMIT 1
  ) i ON true
  CROSS JOIN LATERAL (
   SELECT CASE WHEN i.message_id IS NOT NULL THEN i.contact_email ELSE NULLIF(btrim(c.email),'') END email
  ) recipient
  WHERE (${trash}::boolean IS NULL OR (t.status='DELETED')=${trash})
    AND (${threadId??null}::uuid IS NULL OR t.id=${threadId??null}::uuid)
    AND (${brandId??null}::text IS NULL OR t.brand_id=${brandId??null})
    AND (${allowedBrandIds??null}::text[] IS NULL OR t.brand_id=ANY(${allowedBrandIds??null}::text[]))
  ORDER BY t.updated_at DESC
 `;
}

// A deleted conversation remains recoverable; its messages and linked business records stay intact.
export async function setCommunicationDeleted(input:{threadId:string;deleted:boolean;actor:string}){
 const sql=db(),status=input.deleted?"DELETED":"OPEN",action=input.deleted?"COMMUNICATION_THREAD_DELETED":"COMMUNICATION_THREAD_RESTORED";
 const rows:any[]=await sql`WITH changed AS (
  UPDATE wgos.communication_threads SET status=${status},updated_at=now()
  WHERE id=${input.threadId}::uuid AND (status='DELETED')<>${input.deleted}
  RETURNING id,brand_id,status
 ), logged AS (
  INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
  SELECT ${input.actor},${action},'communication_thread',id::text,jsonb_build_object('brandId',brand_id,'recoverable',true) FROM changed RETURNING id
 ) SELECT * FROM changed`;
 if(!rows[0])throw new Error("Conversation not found or already in that state.");
 return rows[0];
}

export async function listThreadMessages(threadId:string){
 const sql=db();return sql`SELECT * FROM wgos.communication_messages WHERE thread_id=${threadId}::uuid ORDER BY occurred_at ASC`;
}

export async function createCommunicationThread(input:{brandId:string;channel:string;subject?:string;organizationId?:string|null;contactId?:string|null;actor:string}){
 if(!channels.has(input.channel))throw new Error("Unsupported communication channel.");
 const sql=db();if(input.contactId){const contact:any[]=await sql`SELECT id,organization_id FROM wgos.contacts WHERE id=${input.contactId}::uuid LIMIT 1`;if(!contact[0])throw new Error("Contact not found.");if(input.organizationId&&String(contact[0].organization_id||"")!==String(input.organizationId))throw new Error("Contact is outside the selected organization.");}const rows=await sql`WITH created AS (
 INSERT INTO wgos.communication_threads(brand_id,organization_id,contact_id,channel,subject,status)
 VALUES(${input.brandId},${input.organizationId||null}::uuid,${input.contactId||null}::uuid,${input.channel},${input.subject?.trim()||null},'OPEN') RETURNING *
 ), logged AS (
 INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
 SELECT ${input.actor},'COMMUNICATION_THREAD_CREATED','communication_thread',id::text,jsonb_build_object('brandId',brand_id,'channel',channel) FROM created RETURNING id
 ) SELECT * FROM created`;
 return rows[0];
}

export async function addCommunicationMessage(input:{threadId:string;direction:string;body:string;actor:string}){
 if(!directions.has(input.direction))throw new Error("Unsupported message direction.");
 const body=input.body.trim();if(!body)throw new Error("Message text is required.");
 const sql=db();const rows=await sql`INSERT INTO wgos.communication_messages(thread_id,direction,sender_ref,body_ref) SELECT id,${input.direction},${input.actor},${body} FROM wgos.communication_threads WHERE id=${input.threadId}::uuid AND status<>'DELETED' RETURNING *`;
 if(!rows[0])throw new Error("Restore the conversation before adding messages.");
 await sql`UPDATE wgos.communication_threads SET updated_at=now(),status='OPEN' WHERE id=${input.threadId}::uuid AND status<>'DELETED'`;
 await sql`INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata) VALUES(${input.actor},'COMMUNICATION_MESSAGE_LOGGED','communication_thread',${input.threadId},jsonb_build_object('direction',${input.direction}))`;if(input.direction==='INBOUND')await dispatchOwnerAlerts(String(rows[0].id));return rows[0];
}

export async function sendCommunicationEmail(input:{threadId:string;body:string;actor:string}){
 const body=input.body.trim();if(!body)throw new Error("Message text is required.");const sql=db();
 const [t]=await listCommunicationThreads(undefined,null,undefined,input.threadId);
 if(!t)throw new Error("Communication thread not found.");
 if(t.status==="DELETED")throw new Error("Restore the conversation before sending email.");
 if(String(t.channel)!=="EMAIL")throw new Error("Only email threads can be sent through Gmail.");
 const recipient=t.reply_email;
 if(!recipient)throw new Error("A contact email is required before sending.");
 // Sender identity comes from the authorized thread and its approved brand profile.
 const sender=resolveCommunicationSender({brandId:t.brand_id,senderEmail:t.sender_email,replyToEmail:t.reply_to_email});
 if(!sender)throw new Error("The business sending address is not commissioned. No email was sent.");
 let threadId=t.external_thread_ref?String(t.external_thread_ref):null,inReplyTo="",references="";if(threadId){try{const remote:any=await getGoogleGmailThread(threadId);const msgs=Array.isArray(remote?.messages)?remote.messages:[];const latest=msgs[msgs.length-1];inReplyTo=gmailHeader(latest,"Message-ID");references=[gmailHeader(latest,"References"),inReplyTo].filter(Boolean).join(" ");}catch{}}
 const result=await sendGoogleEmail({to:recipient,subject:String(t.subject||"Message from "+t.brand_name),body,fromName:t.sender_name||t.brand_name,fromAddress:sender.fromAddress,replyTo:sender.replyTo,threadId,inReplyTo:inReplyTo||null,references:references||null});
 const inserted:any[]=await sql`INSERT INTO wgos.communication_messages(thread_id,direction,sender_ref,recipient_refs,body_ref,external_message_ref,metadata) VALUES(${input.threadId}::uuid,'OUTBOUND',${input.actor},${JSON.stringify([recipient])}::jsonb,${body},${result.messageId},${JSON.stringify({provider:"GOOGLE_GMAIL",gmailThreadId:result.threadId,fromAddress:sender.fromAddress})}::jsonb) RETURNING *`;
 await sql`UPDATE wgos.communication_threads SET external_thread_ref=COALESCE(external_thread_ref,${result.threadId}),updated_at=now(),status='OPEN' WHERE id=${input.threadId}::uuid AND status<>'DELETED'`;
 await sql`INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata) VALUES(${input.actor},'COMMUNICATION_EMAIL_SENT','communication_thread',${input.threadId},jsonb_build_object('messageId',${result.messageId}::text,'recipient',${recipient}::text))`;return inserted[0];
}

function gmailHeader(message:any,name:string){const rows=message?.payload?.headers||[];const hit=rows.find((x:any)=>String(x?.name||"").toLowerCase()===name.toLowerCase());return String(hit?.value||"");}
function decodeGmailData(data:any){if(!data)return "";try{const normalized=String(data).replace(/-/g,"+").replace(/_/g,"/");return Buffer.from(normalized,"base64").toString("utf8");}catch{return ""}}
function gmailPlainBody(payload:any):string{if(!payload)return "";if(String(payload.mimeType||"").toLowerCase()==="text/plain"&&payload.body?.data)return decodeGmailData(payload.body.data);for(const p of payload.parts||[]){const found=gmailPlainBody(p);if(found)return found}return ""}
export async function syncGmailReplies(input:{limit?:number}={}){
 if(!googleManagementConfigured())return {configured:false,threads:0,ingested:0,errors:0};
 const sql=db(),limit=Math.max(1,Math.min(Number(input.limit||50),100));
 const threads:any[]=await sql`SELECT id,brand_id,external_thread_ref FROM wgos.communication_threads WHERE channel='EMAIL' AND status='OPEN' AND external_thread_ref IS NOT NULL ORDER BY updated_at DESC LIMIT ${limit}`;
 let ingested=0,errors=0;const account=String(process.env.GOOGLE_GMAIL_ACCOUNT||"").toLowerCase();
 for(const t of threads){try{
  const remote:any=await getGoogleGmailThread(String(t.external_thread_ref));
  const known:any[]=await sql`SELECT external_message_ref FROM wgos.communication_messages WHERE thread_id=${t.id}::uuid AND external_message_ref IS NOT NULL`;const seen=new Set(known.map((x:any)=>String(x.external_message_ref)));
  for(const m of remote?.messages||[]){const id=String(m?.id||"");if(!id||seen.has(id))continue;const labels=new Set((m?.labelIds||[]).map((x:any)=>String(x)));const from=gmailHeader(m,"From"),to=gmailHeader(m,"To");if(labels.has("SENT")||from.toLowerCase().includes(account))continue;const body=(gmailPlainBody(m?.payload)||String(m?.snippet||"")).trim();if(!body)continue;const occurredAt=m?.internalDate?new Date(Number(m.internalDate)).toISOString():new Date().toISOString();
   const inserted:any[]=await sql`INSERT INTO wgos.communication_messages(thread_id,direction,sender_ref,recipient_refs,body_ref,external_message_ref,occurred_at,metadata) VALUES(${t.id}::uuid,'INBOUND',${from||"client:email"},${JSON.stringify(to?[to]:[])}::jsonb,${body},${id},${occurredAt},jsonb_build_object('provider','GOOGLE_GMAIL','gmailThreadId',${String(t.external_thread_ref)})) RETURNING id`;
   await sql`UPDATE wgos.communication_threads SET updated_at=now() WHERE id=${t.id}::uuid AND status='OPEN'`;
   await sql`INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata) VALUES('service:gmail','COMMUNICATION_EMAIL_RECEIVED','communication_thread',${String(t.id)},jsonb_build_object('messageId',${id},'from',${from}))`;
   await sql`INSERT INTO wgos.notification_events(brand_id,recipient_subject,channel,event_type,status,payload) VALUES(${t.brand_id},'OWNER','IN_APP','CLIENT_EMAIL_RECEIVED','PENDING',jsonb_build_object('thread_id',${String(t.id)},'message_id',${String(inserted[0]?.id||"")}))`;seen.add(id);ingested++;if(inserted[0]?.id)await dispatchOwnerAlerts(String(inserted[0].id));
  }
 }catch{errors++;}}
 return {configured:true,threads:threads.length,ingested,errors};
}
