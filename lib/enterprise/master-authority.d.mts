type Sql=(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>;
type Deps={getOwner:()=>Promise<{actorId:string}|null>;configuredActorId:string|undefined;auditRead?:(actorId:string)=>Promise<unknown>;sql:Sql};
type Denied={status:'UNAVAILABLE';externalExecution:false};
export function resolveMasterAuthority(owner:{actorId:string}|null,configuredActorId:string|undefined):{master:boolean};
export function masterDirectory(deps:Deps):Promise<Denied|{status:'MASTER_DIRECTORY_READY';groups:unknown[];unassigned:unknown[];auditRef:string;externalExecution:false}>;
