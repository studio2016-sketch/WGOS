// First hosted staging release is intentionally limited to executive inspection.
// Audit writes performed by authenticated GET handlers remain permitted.
function stagingRequestAllowed(method,path){
 if(method==="GET"||method==="HEAD"){
  return ["/","/login","/enterprise","/api/enterprise","/api/auth/get-session","/favicon.ico"].includes(path)||path.startsWith("/_next/static/");
 }
 return method==="POST"&&["/api/auth/sign-in/email","/api/auth/sign-out","/api/auth/email-otp/send-verification-otp","/api/auth/sign-in/email-otp"].includes(path);
}
module.exports={stagingRequestAllowed};
