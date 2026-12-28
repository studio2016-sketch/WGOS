export function stagingOtpBody(path:string,input:unknown):{email:string;type:"sign-in"}|{email:string;otp:string}|null;
export function verifiedStagingSession(session:unknown,master:string|undefined):boolean;
export function approvedStagingOwner(sql:(parts:TemplateStringsArray,...params:any[])=>PromiseLike<unknown>,master:string|undefined,email:unknown):Promise<boolean>;
