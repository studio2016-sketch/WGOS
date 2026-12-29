type Sql=(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>;
export function reviewPersistedGenesis(deps:{sql:Sql;getOwner:()=>Promise<{actorId:string}|null>;sha256:(value:string)=>string},request:unknown,now:string):Promise<unknown>;
