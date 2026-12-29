type Sql=(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>;
type Deps={getOwner:()=>Promise<{actorId:string}|null>;configuredActorId:string|undefined;auditRead?:(actorId:string)=>Promise<unknown>;sql:Sql};
type Denied={status:'UNAVAILABLE';externalExecution:false};
export function masterWorkflowAttention(deps:Deps):Promise<Denied|{status:'WORKFLOW_ATTENTION_READY';businesses:{brandId:string;pending:number;processing:number;failed:number;processed:number;attention:string}[];auditRef:string;externalExecution:false}>;
