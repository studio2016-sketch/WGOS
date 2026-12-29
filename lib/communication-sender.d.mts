export function resolveCommunicationSender(input:{brandId:unknown;senderEmail?:unknown;replyToEmail?:unknown}):{fromAddress:string;replyTo:string}|null;
export function verifyGmailSendingAddress(address:unknown,getSendAs:()=>Promise<unknown>):Promise<string>;
