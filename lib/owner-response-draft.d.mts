export type OwnerResponseDraft={body:string;reviewChecks:string[];draftKind:"RULES_BASED";reviewRequired:true;externalExecution:false};
export function validOwnerResponseRequest(threadId:unknown,input:unknown):boolean;
export function buildReviewDraft(input?:{brandId?:unknown;brandName?:unknown;inquirySource?:unknown}):OwnerResponseDraft;
export function prepareOwnerResponseDraft(sql:(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>,input:{threadId:string;messageId:string;actorId:string}):Promise<(OwnerResponseDraft&{threadId:string;messageId:string})|null>;
