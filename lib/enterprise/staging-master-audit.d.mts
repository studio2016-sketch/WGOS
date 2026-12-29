export function appendStagingMasterRead(sql:(parts:TemplateStringsArray,...params:any[])=>PromiseLike<unknown>,actorId:string,configuredActorId:string|undefined):Promise<{id:string}[]>;
export function appendStagingMasterReadViaCapability(sql:(parts:TemplateStringsArray,...params:any[])=>PromiseLike<unknown>,actorId:string,configuredActorId:string|undefined):Promise<{id:string}[]>;
