// Identity must originate from the authenticated server session and active app_users record.
export function platformAuthority(identity,strict,masterActorId){
 if(!identity||identity.active!==true||typeof identity.auth_user_id!=="string"||!identity.auth_user_id.trim())return false;
 if(strict!==true)return ["OWNER","ADMIN"].includes(identity.role);
 return identity.role==="OWNER"&&typeof masterActorId==="string"&&masterActorId.length>0&&masterActorId.trim()===masterActorId&&identity.auth_user_id===masterActorId;
}
