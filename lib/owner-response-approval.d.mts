export type ResponseApproval={messageId:string;threadId:string;brandId:string;to:string;fromAddress:string;fromName:string;subject:string;body:string;reviewHash:string;approvalId:string|null;externalExecution:false;providerVerified:false};
export function validApprovalRequest(threadId:unknown,input:unknown):boolean;
export function recordResponseApproval(sql:(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>,input:{threadId:string;actorId:string;request:unknown}):Promise<ResponseApproval|null>;
