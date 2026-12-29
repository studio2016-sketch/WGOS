// Trusted provider adapter must cryptographically verify a fresh, action-bound proof.
// No client-supplied assertion, session ID, or MFA flag is trusted directly.
export function createStepUpVerifier({getSession,verifyProviderProof,sha256,sql,now}){
 return async ({actorId,action,request})=>{
 try{
 const fields=action==="SET_DISPLAY_LABEL"?["expectedRevision","label","reason","scopeId"]:action==="SET_OPERATIONS_PAUSE"?["expectedRevision","paused","reason"]:null;
 if(!fields||!request||Object.keys(request).sort().join(",")!==fields.join(",")||!fields.every(k=>["string","number","boolean"].includes(typeof request[k])))return false;
 const session=await getSession();
 if(!session||session.actorId!==actorId||typeof session.sessionId!=="string"||!session.sessionId)return false;
 const sessionDigest=sha256(session.sessionId),requestDigest=sha256(JSON.stringify([action,...fields.map(k=>request[k])]));
 const digest=v=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
 if(!digest(sessionDigest)||!digest(requestDigest))return false;
 const p=await verifyProviderProof({actorId,sessionDigest,action,requestDigest});
 const t=now(),v=Date.parse(p?.verifiedAt),e=Date.parse(p?.expiresAt);
 if(!p||p.actorId!==actorId||p.sessionDigest!==sessionDigest||p.action!==action||p.requestDigest!==requestDigest||p.userVerified!==true||p.method!=="PASSKEY"||typeof p.proofId!=="string"||!p.proofId.trim()||p.proofId.length>256||!Number.isFinite(t)||!Number.isFinite(v)||!Number.isFinite(e)||v>t||e<=t||e<=v||e-v>300000)return false;
 const rows=await sql`INSERT INTO wgos.genesis_step_up_receipts(proof_id,actor_id,session_digest,action,request_digest,verified_at,expires_at)
 SELECT ${p.proofId},u.auth_user_id,${sessionDigest},${action},${requestDigest},${p.verifiedAt}::timestamptz,${p.expiresAt}::timestamptz FROM wgos.app_users u
 WHERE u.auth_user_id=${actorId} AND u.active AND u.role='OWNER' AND ${p.verifiedAt}::timestamptz<=now() AND ${p.expiresAt}::timestamptz>now()
 ON CONFLICT(proof_id) DO NOTHING RETURNING proof_id`;
 return Array.isArray(rows)&&rows.length===1&&rows[0].proof_id===p.proofId;
 }catch{return false;}
 };
}
