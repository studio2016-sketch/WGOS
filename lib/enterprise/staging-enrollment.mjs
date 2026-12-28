// Pre-enrolled staging master only. Never provision identity from an OTP request.
function normalizedEmail(x){
 if(typeof x!=="string"||x.length>254)return null;
 const s=x.trim().toLowerCase();
 return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)?s:null;
}
function validId(x){return typeof x==="string"&&x.length>0&&x.length<=256&&x.trim()===x}
export function stagingOtpBody(path,input){
 if(!input||typeof input!=="object"||Array.isArray(input))return null;
 const email=normalizedEmail(input.email);
 if(!email)return null;
 if(path==="email-otp/send-verification-otp"&&input.type==="sign-in"&&Object.keys(input).length===2)return {email,type:"sign-in"};
 if(path==="sign-in/email-otp"&&typeof input.otp==="string"&&/^\d{6}$/.test(input.otp)&&Object.keys(input).length===2)return {email,otp:input.otp};
 return null;
}
export function verifiedStagingSession(session,master){
 const user=session?.user;
 return validId(master)&&user?.id===master&&user.emailVerified===true&&!!normalizedEmail(user.email);
}
export async function approvedStagingOwner(sql,master,email){
 const normalized=normalizedEmail(email);
 if(!validId(master)||!normalized)return false;
 try{
  const rows=await sql`SELECT auth_user_id FROM wgos.app_users WHERE auth_user_id=${master} AND lower(trim(email))=${normalized} AND role='OWNER' AND active LIMIT 2`;
  return Array.isArray(rows)&&rows.length===1&&rows[0]?.auth_user_id===master;
 }catch{return false}
}
