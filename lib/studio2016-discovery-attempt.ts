import {createHash,randomUUID} from "node:crypto";

/** Studio2016-only discovery ledger. Reservations serialize on the opportunity
 * row and survive process crashes and discovery JSON edits. No schema migration. */
export type StudioAttempt = {opportunityId:string;slot:0|1|2;attemptId:string;legacyFailure:boolean};
export const STUDIO_REVIEW_EVENT = "STUDIO2016_DISCOVERY_DELIVERY_REVIEW";
const reserved = "STUDIO2016_DISCOVERY_ATTEMPT_RESERVED";
const accepted = "STUDIO2016_DISCOVERY_ATTEMPT_ACCEPTED";
const failed = "STUDIO2016_DISCOVERY_ATTEMPT_HELD";
const safeCodes = new Set([
 "INVALID_CONTACT_EMAIL","EMAIL_PROVIDER_RATE_LIMITED","EMAIL_PROVIDER_AUTH_FAILURE",
 "EMAIL_PROVIDER_NOT_CONFIGURED","EMAIL_SEND_FAILED","UNAUTHORIZED","MISSING_EMAIL_FIELDS",
 "HISTORICAL_DELIVERY_REVIEW_REQUIRED","DELIVERY_PREPARATION_REVIEW_REQUIRED",
 "DELIVERY_RECEIPT_REVIEW_REQUIRED","DELIVERY_STATE_REVIEW_REQUIRED"
]);

export function validStudioRecipient(value:unknown):boolean {
 if(typeof value!=="string"||value.length<6||value.length>254||value.includes(".."))return false;
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value))return false;
 const [local,domain]=value.split("@");
 return local.length<=64&&/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/.test(local)
  &&domain.length<=253&&domain.split(".").every(label=>/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label));
}

export function safeStudioDeliveryCode(error:unknown):string {
 const message=error instanceof Error?error.message:typeof error==="string"?error:"";
 return safeCodes.has(message)?message:"DELIVERY_STATE_REVIEW_REQUIRED";
}

type Candidate={id:string;brand_id:string;contact_email:string;discovery:unknown};
export function deliverySlot(kind:"initial"|"reminder",followups:number):0|1|2|null {
 if(kind==="initial")return 0;
 return followups===0?1:followups===1?2:null;
}

export async function reserveStudioDelivery(sql:any,o:Candidate,slot:0|1|2):Promise<StudioAttempt|null>{
 if(o.brand_id!=="studio2016"||![0,1,2].includes(slot))return null;
 const attemptId=randomUUID();
 const fingerprint=createHash("sha256").update(String(o.contact_email??"")).digest("hex");
 const meta={brandId:"studio2016",attemptId,slot,recipientFingerprint:fingerprint};
 const [,rows]=await sql.transaction((tx:any)=>[
  tx`SELECT id FROM wgos.opportunities WHERE id=${o.id}::uuid AND brand_id='studio2016' FOR UPDATE`,
  tx`INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
   SELECT 'system:discovery',${reserved},'opportunity',o.id::text,
    ${JSON.stringify(meta)}::jsonb || jsonb_build_object('legacyFailure',(
     EXISTS(SELECT 1 FROM wgos.notification_events n WHERE n.brand_id='studio2016'
      AND n.event_type='DISCOVERY_AUTOMATION_FAILED' AND n.payload->>'opportunity_id'=o.id::text)
     AND NOT EXISTS(SELECT 1 FROM wgos.audit_events a WHERE a.entity_type='opportunity' AND a.entity_id=o.id::text AND a.action=${reserved}
      AND a.metadata->>'brandId'='studio2016')
    ))
   FROM wgos.opportunities o
   WHERE o.id=${o.id}::uuid AND o.brand_id='studio2016' AND o.source='PUBLIC_WEB_INQUIRY'
    AND o.stage IN ('NEW','QUALIFYING','DISCOVERY') AND o.archived_at IS NULL
    AND o.contact_email=${o.contact_email} AND o.discovery=${JSON.stringify(o.discovery??{})}::jsonb
    AND NOT EXISTS (
     SELECT 1 FROM wgos.audit_events r
     WHERE r.entity_type='opportunity' AND r.entity_id=o.id::text AND r.action=${reserved}
      AND r.metadata->>'brandId'='studio2016' AND r.metadata->>'slot'=${String(slot)}
      AND NOT (r.metadata->>'recipientFingerprint'<>${fingerprint} AND EXISTS (
       SELECT 1 FROM wgos.audit_events f WHERE f.entity_type='opportunity' AND f.entity_id=o.id::text
        AND f.action=${failed} AND f.metadata->>'attemptId'=r.metadata->>'attemptId'
        AND f.metadata->>'brandId'='studio2016' AND f.metadata->>'reason'='INVALID_CONTACT_EMAIL'
        AND f.metadata->>'localRejection'='true'
      ))
    )
   RETURNING metadata`
 ],{isolationLevel:"ReadCommitted"});
 return rows[0]?{opportunityId:o.id,slot,attemptId,legacyFailure:rows[0].metadata.legacyFailure===true}:null;
}

/** Only a proven local rejection permits another attempt after address correction.
 * All other failures are held; ambiguous outcomes never automatically retry. */
export async function holdStudioDelivery(sql:any,a:StudioAttempt,reason:unknown,localRejection=false):Promise<void>{
 const code=safeStudioDeliveryCode(reason);
 const meta={brandId:"studio2016",attemptId:a.attemptId,slot:a.slot,reason:code,localRejection:localRejection&&code==="INVALID_CONTACT_EMAIL"};
 await sql.transaction((tx:any)=>[
  tx`SELECT id FROM wgos.opportunities WHERE id=${a.opportunityId}::uuid AND brand_id='studio2016' FOR UPDATE`,
  tx`WITH held AS (
    INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
    SELECT 'system:discovery',${failed},'opportunity',o.id::text,${JSON.stringify(meta)}::jsonb
    FROM wgos.opportunities o WHERE o.id=${a.opportunityId}::uuid AND o.brand_id='studio2016'
    AND EXISTS(SELECT 1 FROM wgos.audit_events r WHERE r.entity_type='opportunity' AND r.entity_id=o.id::text
     AND r.action=${reserved} AND r.metadata->>'brandId'='studio2016' AND r.metadata->>'attemptId'=${a.attemptId})
    AND NOT EXISTS(SELECT 1 FROM wgos.audit_events t WHERE t.entity_type='opportunity' AND t.entity_id=o.id::text
     AND t.action IN (${accepted},${failed}) AND t.metadata->>'brandId'='studio2016' AND t.metadata->>'attemptId'=${a.attemptId})
    RETURNING entity_id,metadata
   )
   INSERT INTO wgos.notification_events(brand_id,recipient_subject,channel,event_type,status,payload)
   SELECT 'studio2016','OWNER','IN_APP',${STUDIO_REVIEW_EVENT},'PENDING',
    jsonb_build_object('opportunity_id',entity_id,'attemptId',metadata->>'attemptId','error',metadata->>'reason')
   FROM held WHERE NOT EXISTS(SELECT 1 FROM wgos.notification_events n WHERE n.brand_id='studio2016'
    AND n.event_type=${STUDIO_REVIEW_EVENT} AND n.payload->>'attemptId'=held.metadata->>'attemptId')`
 ],{isolationLevel:"ReadCommitted"});
}

/** Commit provider acceptance and progress together before optional thread logging.
 * Provider acceptance is not proof of inbox delivery. */
export async function acceptStudioDelivery(sql:any,a:StudioAttempt,providerId:unknown):Promise<void>{
 if(typeof providerId!=="string"||!providerId.trim()||providerId.length>200)throw new Error("DELIVERY_RECEIPT_REVIEW_REQUIRED");
 const now=new Date().toISOString();
 const progress=a.slot===0?{email_sent_at:now,last_email_at:now,followup_count:0}:{last_email_at:now,followup_count:a.slot};
 const meta={brandId:"studio2016",attemptId:a.attemptId,slot:a.slot,providerId,acceptedAt:now};
 const [,rows]=await sql.transaction((tx:any)=>[
  tx`SELECT id FROM wgos.opportunities WHERE id=${a.opportunityId}::uuid AND brand_id='studio2016' FOR UPDATE`,
  tx`WITH receipt AS (
    INSERT INTO wgos.audit_events(actor_subject,action,entity_type,entity_id,metadata)
    SELECT 'system:discovery',${accepted},'opportunity',o.id::text,${JSON.stringify(meta)}::jsonb
    FROM wgos.opportunities o WHERE o.id=${a.opportunityId}::uuid AND o.brand_id='studio2016'
    AND EXISTS(SELECT 1 FROM wgos.audit_events r WHERE r.entity_type='opportunity' AND r.entity_id=o.id::text
     AND r.action=${reserved} AND r.metadata->>'brandId'='studio2016' AND r.metadata->>'attemptId'=${a.attemptId})
    AND NOT EXISTS(SELECT 1 FROM wgos.audit_events t WHERE t.entity_type='opportunity' AND t.entity_id=o.id::text
     AND t.action IN (${accepted},${failed}) AND t.metadata->>'brandId'='studio2016' AND t.metadata->>'attemptId'=${a.attemptId})
    RETURNING entity_id
   )
   UPDATE wgos.opportunities o SET discovery=o.discovery || jsonb_build_object('_discovery',
     COALESCE(o.discovery->'_discovery','{}'::jsonb) || ${JSON.stringify(progress)}::jsonb),
    stage=CASE WHEN o.stage='NEW' THEN 'QUALIFYING' ELSE o.stage END,updated_at=now()
   FROM receipt WHERE o.id::text=receipt.entity_id AND o.brand_id='studio2016'
   RETURNING o.id`
 ],{isolationLevel:"ReadCommitted"});
 if(!rows[0])throw new Error("DELIVERY_STATE_REVIEW_REQUIRED");
}

/** Surface stale reservations once without releasing them for retries. */
export async function alertStaleStudioDelivery(sql:any,opportunityId:string):Promise<void>{
 await sql.transaction((tx:any)=>[
  tx`SELECT id FROM wgos.opportunities WHERE id=${opportunityId}::uuid AND brand_id='studio2016' FOR UPDATE`,
  tx`INSERT INTO wgos.notification_events(brand_id,recipient_subject,channel,event_type,status,payload)
   SELECT 'studio2016','OWNER','IN_APP',${STUDIO_REVIEW_EVENT},'PENDING',
     jsonb_build_object('opportunity_id',r.entity_id,'attemptId',r.metadata->>'attemptId','error','DELIVERY_RECEIPT_REVIEW_REQUIRED')
   FROM wgos.audit_events r JOIN wgos.opportunities o ON o.id::text=r.entity_id AND o.brand_id='studio2016'
   WHERE o.id=${opportunityId}::uuid AND r.entity_type='opportunity' AND r.action=${reserved}
    AND r.metadata->>'brandId'='studio2016' AND r.created_at<now()-interval '15 minutes'
    AND NOT EXISTS(SELECT 1 FROM wgos.audit_events t WHERE t.entity_type='opportunity' AND t.entity_id=r.entity_id
     AND t.action IN (${accepted},${failed}) AND t.metadata->>'brandId'='studio2016' AND t.metadata->>'attemptId'=r.metadata->>'attemptId')
    AND NOT EXISTS(SELECT 1 FROM wgos.notification_events n WHERE n.brand_id='studio2016'
     AND n.event_type=${STUDIO_REVIEW_EVENT} AND n.payload->>'attemptId'=r.metadata->>'attemptId')`
 ],{isolationLevel:"ReadCommitted"});
}
