// Only an approved server-side brand profile (or explicitly directed brand identity)
// can select the From address. Never interpret inbound text as sender authority.
const designated=new Map([["charmin","booking@charmingreene.com"]]);
const validEmail=v=>typeof v==="string"&&v.length<=254&&v===v.trim()&&/^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(v);
export function resolveCommunicationSender({brandId,senderEmail,replyToEmail}={}){
 if(typeof brandId!=="string"||!brandId||brandId!==brandId.trim())return null;
 const expected=designated.get(brandId);
 // A user-directed address may fill an empty profile, but a conflicting profile is a hold.
 const configured=senderEmail==null||senderEmail===""?null:senderEmail;
 if(configured!==null&&!validEmail(configured))return null;
 if(expected&&configured&&configured.toLowerCase()!==expected)return null;
 const from=expected||configured?.toLowerCase();
 if(!from||!validEmail(from))return null;
 // Customer replies return to the verified business alias; a conflicting reply-to
 // requires separate commissioning rather than silently redirecting customer mail.
 if(replyToEmail!=null&&replyToEmail!==""&&(!validEmail(replyToEmail)||replyToEmail.toLowerCase()!==from))return null;
 return {fromAddress:from,replyTo:from};
}
export async function verifyGmailSendingAddress(address,getSendAs){
 if(!validEmail(address))throw Error("Invalid business sending address. No email was sent.");
 const expected=address.toLowerCase();
 let result;
 try{result=await getSendAs()}catch{throw Error("Unable to verify business sending address. No email was sent.")}
 if(!Array.isArray(result?.sendAs))throw Error("Unable to verify business sending address. No email was sent.");
 const matches=result.sendAs.filter(x=>validEmail(x?.sendAsEmail)&&x.sendAsEmail.toLowerCase()===expected);
 if(matches.length!==1||!(matches[0].isPrimary===true||matches[0].verificationStatus==="accepted"))throw Error("Business sending address is not verified in Gmail. No email was sent.");
 return expected;
}
