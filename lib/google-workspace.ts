import "server-only";

const TOKEN_URL="https://oauth2.googleapis.com/token";

function required(name:string){const v=process.env[name];if(!v)throw new Error(name+" is not configured");return v;}
export function googleManagementConfigured(){return Boolean(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET&&process.env.GOOGLE_REFRESH_TOKEN_MGMT&&process.env.GOOGLE_GMAIL_ACCOUNT)}
export function googleDriveConfigured(){return Boolean(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET&&process.env.GOOGLE_REFRESH_TOKEN_DRIVE)}

async function accessToken(refreshEnv:"GOOGLE_REFRESH_TOKEN_MGMT"|"GOOGLE_REFRESH_TOKEN_DRIVE"){
 const body=new URLSearchParams({
  client_id:required("GOOGLE_CLIENT_ID"),
  client_secret:required("GOOGLE_CLIENT_SECRET"),
  refresh_token:required(refreshEnv),
  grant_type:"refresh_token"
 });
 const r=await fetch(TOKEN_URL,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body,cache:"no-store"});
 const d:any=await r.json().catch(()=>({}));
 if(!r.ok||!d.access_token)throw new Error("Google OAuth refresh failed.");
 return String(d.access_token);
}
async function googleJson(url:string,token:string,init:RequestInit={}){
 const r=await fetch(url,{...init,headers:{Authorization:"Bearer "+token,Accept:"application/json",...(init.headers||{})},cache:"no-store"});
 const text=await r.text();let data:any={};try{data=text?JSON.parse(text):{}}catch{}
 if(!r.ok)throw new Error("Google API request failed ("+r.status+").");
 return data;
}

export async function verifyGoogleGmail(){
 const token=await accessToken("GOOGLE_REFRESH_TOKEN_MGMT");
 const d=await googleJson("https://gmail.googleapis.com/gmail/v1/users/me/profile",token);
 return {connected:Boolean(d?.emailAddress),account:String(d?.emailAddress||process.env.GOOGLE_GMAIL_ACCOUNT||"")};
}
export async function verifyGoogleCalendar(){
 const token=await accessToken("GOOGLE_REFRESH_TOKEN_MGMT");
 const id=String(process.env.GOOGLE_CALENDAR_ID||process.env.GOOGLE_GMAIL_ACCOUNT||"primary");
 const d=await googleJson("https://www.googleapis.com/calendar/v3/calendars/"+encodeURIComponent(id),token);
 return {connected:Boolean(d?.id),calendarId:String(d?.id||id),timezone:String(d?.timeZone||"")};
}
export async function verifyGoogleDrive(){
 const token=await accessToken("GOOGLE_REFRESH_TOKEN_DRIVE");
 const d=await googleJson("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName),storageQuota",token);
 return {connected:Boolean(d?.user?.emailAddress),account:String(d?.user?.emailAddress||process.env.GOOGLE_DRIVE_ACCOUNT||"")};
}

export async function createGoogleCalendarEvent(input:{title:string;startAt:string;endAt:string;timezone:string;description?:string|null}){
 const token=await accessToken("GOOGLE_REFRESH_TOKEN_MGMT");
 const calendarId=String(process.env.GOOGLE_CALENDAR_ID||process.env.GOOGLE_GMAIL_ACCOUNT||"primary");
 const payload={
  summary:input.title,
  description:input.description||undefined,
  start:{dateTime:new Date(input.startAt).toISOString(),timeZone:input.timezone||undefined},
  end:{dateTime:new Date(input.endAt).toISOString(),timeZone:input.timezone||undefined}
 };
 const d=await googleJson("https://www.googleapis.com/calendar/v3/calendars/"+encodeURIComponent(calendarId)+"/events",token,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
 if(!d?.id)throw new Error("Google Calendar did not return an event id.");
 return {externalId:String(d.id),htmlLink:d.htmlLink?String(d.htmlLink):null,status:String(d.status||"confirmed")};
}
export async function cancelGoogleCalendarEvent(externalId:string){
 const token=await accessToken("GOOGLE_REFRESH_TOKEN_MGMT");
 const calendarId=String(process.env.GOOGLE_CALENDAR_ID||process.env.GOOGLE_GMAIL_ACCOUNT||"primary");
 const r=await fetch("https://www.googleapis.com/calendar/v3/calendars/"+encodeURIComponent(calendarId)+"/events/"+encodeURIComponent(externalId),{method:"DELETE",headers:{Authorization:"Bearer "+token},cache:"no-store"});
 if(!r.ok&&r.status!==410&&r.status!==404)throw new Error("Google Calendar cancellation failed ("+r.status+").");
 return {cancelled:true};
}

function b64url(value:string){return Buffer.from(value,"utf8").toString("base64").replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function headerSafe(value:unknown){return String(value??"").replace(/[\r\n]+/g," ").trim();}
type GmailSendAs = {
 sendAsEmail: string;
 isPrimary?: boolean;
 verificationStatus?: string;
};

export async function sendGoogleEmail(input:{to:string;subject:string;body:string;fromName?:string|null;fromAddress?:string;replyTo?:string|null;threadId?:string|null;inReplyTo?:string|null;references?:string|null}){
 const token=await accessToken("GOOGLE_REFRESH_TOKEN_MGMT");
 const account=headerSafe(process.env.GOOGLE_GMAIL_ACCOUNT||"");if(!account)throw new Error("GOOGLE_GMAIL_ACCOUNT is not configured");
 let fromAddress=account;
 if(input.fromAddress){
  let identities: {sendAs?: GmailSendAs[]};
  try{
   identities=await googleJson("https://gmail.googleapis.com/gmail/v1/users/me/settings/sendAs",token);
  }catch{
   throw new Error("WGOS could not verify the Gmail sending address. Check the Google Workspace connection before retrying.");
  }
  const approved=identities.sendAs?.find(identity=>
   identity.sendAsEmail.toLowerCase()===input.fromAddress?.toLowerCase()
   && (identity.isPrimary||identity.verificationStatus==="accepted")
  );
  if(!approved)throw new Error(`Add and verify ${input.fromAddress} under Gmail’s Send mail as settings before sending this reply.`);
  fromAddress=headerSafe(approved.sendAsEmail);
 }
 const lines=[
  "To: "+headerSafe(input.to),
  "From: "+(input.fromName?headerSafe(input.fromName)+" <"+fromAddress+">":fromAddress),
  input.replyTo?"Reply-To: "+headerSafe(input.replyTo):"",
  input.inReplyTo?"In-Reply-To: "+headerSafe(input.inReplyTo):"",
  input.references?"References: "+headerSafe(input.references):"",
  "Subject: "+headerSafe(input.subject),
  "MIME-Version: 1.0",
  'Content-Type: text/plain; charset="UTF-8"',
  "Content-Transfer-Encoding: 8bit",
  "",String(input.body||"")
 ].filter((x,i)=>x!==""||i>=7).join("\r\n");
 const d=await googleJson("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",token,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({raw:b64url(lines),...(input.threadId?{threadId:input.threadId}:{})})});
 if(!d?.id)throw new Error("Gmail did not return a message id.");
 return {messageId:String(d.id),threadId:d.threadId?String(d.threadId):null};
}

export async function getGoogleGmailThread(threadId:string){
 const token=await accessToken("GOOGLE_REFRESH_TOKEN_MGMT");
 return googleJson("https://gmail.googleapis.com/gmail/v1/users/me/threads/"+encodeURIComponent(threadId)+"?format=full",token);
}
