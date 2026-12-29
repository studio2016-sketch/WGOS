"use client";
import {FormEvent,useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import styles from "./login.module.css";

export default function LoginScreen({authConfigured,isPreview,returnToEnterprise,isStaging=false}:{authConfigured:boolean;isPreview:boolean;returnToEnterprise:boolean;isStaging?:boolean}){
 const router=useRouter();
 const [email,setEmail]=useState("");
 const [password,setPassword]=useState("");
 const [otp,setOtp]=useState("");
 const [showOtp,setShowOtp]=useState(false);
 const [stagingCodeSent,setStagingCodeSent]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 useEffect(()=>{
  if(new URLSearchParams(window.location.search).get("reset")==="success")
   setMessage("Your password has been set. Sign in with your email and new password.");
 },[]);

 async function sendStagingCode(){
  if(!email.trim()) {setError("Enter your authorized staging email.");return;}
  setBusy(true);setError("");setMessage("");setOtp("");
  try{
   const r=await fetch("/api/auth/email-otp/send-verification-otp",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:email.trim(),type:"sign-in"}),signal:AbortSignal.timeout(20000)});
   if(r.ok){setStagingCodeSent(true);setMessage("Request accepted. Check your authorized staging inbox for the newest sign-in code.");}
   else setError("Staging code could not be requested. Use the authorized staging email.");
  }catch{setError("Unable to request a staging code. Try again.")}
  finally{setBusy(false)}
 }
 async function verifyStagingCode(e:FormEvent){
  e.preventDefault();setBusy(true);setError("");setMessage("");
  try{
   const r=await fetch("/api/auth/sign-in/email-otp",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:email.trim(),otp}),signal:AbortSignal.timeout(20000)});
   if(r.ok){setOtp("");window.location.replace("/enterprise");return;}
   setError("The code could not be accepted. Use the newest code or request another.");
  }catch{setError("Staging sign-in could not complete. Try again.")}
  finally{setBusy(false)}
 }
 async function signIn(e:FormEvent){
  e.preventDefault();setBusy(true);setError("");setMessage("");
  const r=await fetch("/api/auth/sign-in/email",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password,rememberMe:true})});
  let d:any={};try{d=await r.json()}catch{}
  if(r.ok){
   if(isStaging){window.location.replace("/enterprise");return;}
   const me=await fetch("/api/me",{cache:"no-store"});
   let who:any={};try{who=await me.json()}catch{}
   const role=String(who?.user?.role||"");
   // A full navigation discards any pre-login redirect cached by the app router.
   if(returnToEnterprise && role==="OWNER" && who?.authenticated===true){
    window.location.replace("/enterprise");
    return;
   }
   const ownerWorkspace=Boolean(who?.user?.ownerWorkspace);
   router.replace(["OWNER","ADMIN"].includes(role)||ownerWorkspace?"/admin":"/work");
   router.refresh();
  }else{
   const msg=String(d?.message||d?.error||"Unable to sign in.");
   setError(msg==="AUTH_NOT_CONFIGURED"?"Sign-in is currently unavailable.":msg);
   if(/email.*not.*verified/i.test(msg)){setShowOtp(true);setMessage("Your password is valid, but your email still needs verification. Send a code below.");}
   setBusy(false)
  }
 }

 async function sendOtp(){
  if(!email){setError("Enter your email first.");return}
  setBusy(true);setError("");setMessage("");
  const r=await fetch("/api/auth/email-otp/send-verification-otp",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,type:"email-verification"})});
  let d:any={};try{d=await r.json()}catch{}
  if(r.ok){setShowOtp(true);setMessage("Verification code sent. Enter the 6-digit code from the newest WGOS email below.");}
  else setError(d?.message||d?.error||"Unable to send a verification code right now.");
  setBusy(false);
 }

 async function verifyOtp(e:FormEvent){
  e.preventDefault();
  if(!email){setError("Enter your email first.");return}
  if(!/^\d{6}$/.test(otp)){setError("Enter the 6-digit verification code.");return}
  setBusy(true);setError("");setMessage("");
  const r=await fetch("/api/auth/email-otp/verify-email",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,otp})});
  let d:any={};try{d=await r.json()}catch{}
  if(r.ok){setShowOtp(false);setOtp("");setMessage("Email verified successfully. You can sign in now.");}
  else setError(d?.message||d?.error||"That verification code could not be accepted. Request a fresh code and try again.");
  setBusy(false);
 }

 async function reset(){
  if(!email){setError("Enter your email first.");return}
  setBusy(true);setError("");setMessage("");
  try{
   const r=await fetch("/api/auth/request-password-reset",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:email.trim(),redirectTo:window.location.origin+"/reset-password"}),signal:AbortSignal.timeout(20000)});
   if(r.ok)setMessage("Request accepted. If your account is eligible, check your inbox and spam folder for a password setup email. Open its link to choose your new password.");
   else setError("Password setup could not be requested. Please try again shortly.");
  }catch{
   setError("The password setup request could not complete. Check your connection and try again.");
  }finally{
   setBusy(false);
  }
 }

 return <main className={"admin "+styles.page}>
  <div className={styles.layout}>
   <header className={styles.brand}>
    <span className={styles.wordmark}>WGOS</span>
    <h1>Williams Global<br/><em>Operating System</em></h1>
    <div className={styles.art} aria-hidden="true"><span/><span/><span/></div>
   </header>
   <section className={styles.signIn} aria-labelledby="sign-in-heading">
    <h2 id="sign-in-heading">Sign in</h2>
    {isStaging&&<p role="status">Isolated WGOS staging. Use an emailed sign-in code for your separately provisioned staging account. Never enter your production password here.</p>}
    {!authConfigured?<div className={styles.unavailable}>
     <p role="status">{isPreview?"Sign-in is unavailable in this design preview.":"Sign-in is temporarily unavailable. Please try again later."}</p>
     {isPreview&&<a className="newAction" href="https://wgos.app/login">Sign in on WGOS.app →</a>}
    </div>:<>
    {message&&<p role="status" aria-live="polite">{message}</p>}
    {error&&<p role="alert">{error}</p>}
    {isStaging?<form onSubmit={e=>{if(stagingCodeSent)void verifyStagingCode(e);else{e.preventDefault();void sendStagingCode()}}} className={styles.form}>
     <label>Staging email<input type="email" autoComplete="email" required value={email} onChange={e=>{setEmail(e.target.value);setStagingCodeSent(false);setOtp("");setMessage("")}}/></label>
     {stagingCodeSent&&<label>6-digit sign-in code<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))}/></label>}
     <button className="primary" disabled={busy}>{busy?"Working…":stagingCodeSent?"Verify code and sign in →":"Email me a sign-in code →"}</button>
     {stagingCodeSent&&<button type="button" disabled={busy} onClick={sendStagingCode}>Request a fresh code</button>}
    </form>:<form onSubmit={signIn} className={styles.form}>
     <label>Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
     <label>Password<input type="password" autoComplete="current-password" required minLength={8} value={password} onChange={e=>setPassword(e.target.value)}/></label>
     <button className="primary" disabled={busy}>{busy?"Working…":"Sign In →"}</button>
    </form>}
    {!isStaging&&<div className={styles.actions}>
     <button type="button" disabled={busy} onClick={sendOtp}>Send Verification Code</button>
     <button type="button" disabled={busy} onClick={reset}>Email Password Setup Link</button>
    </div>}
    {!isStaging&&showOtp&&<form onSubmit={verifyOtp} className={styles.form}>
     <label>6-digit verification code<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))}/></label>
     <button className="primary" disabled={busy}>{busy?"Verifying…":"Verify Email →"}</button>
    </form>}

    <p className="privateNote">{isStaging?"Staging account setup is managed separately. Your live WGOS account is unchanged.":"First time here or forgot your password? Enter your email and request a password setup link."}</p>
    </>}
   </section>
  </div>
 </main>
}
