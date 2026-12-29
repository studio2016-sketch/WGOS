type Sql=(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>;
export function restrictedOperationsGate(sql:Sql):Promise<{allowed:boolean;mode:'UNAVAILABLE'|'PAUSED'|'ENABLED';revision?:number}>;
