type Sql=(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>;
type Deps={getOwner:()=>Promise<{actorId:string}|null>;configuredActorId:string|undefined;auditRead?:(actorId:string)=>Promise<unknown>;sql:Sql};
type Denied={status:'UNAVAILABLE';externalExecution:false};
type Business={brandId:string;name:string;relationshipType:string|null;ownershipClaimed:boolean;scopeId:string|null;scopeClass:string|null;groupRef:string|null;displayLabel:string|null;displayRevision:number|null};
export function masterBusinessInventory(deps:Deps):Promise<Denied|{status:'MASTER_INVENTORY_READY';groups:{groupRef:string;businesses:Business[]}[];unassigned:Business[];total:number;auditRef:string;externalExecution:false}>;
