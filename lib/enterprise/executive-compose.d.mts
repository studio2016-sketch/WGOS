export function parseCommercialScope(raw: string | undefined): string[];
export function composeExecutiveSnapshot(deps: {getOwner:()=>Promise<{actorId:string}|null>;sql:(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>;configuredScope:string|undefined},brandId:string):Promise<{brandId:string;counts:Record<string,string>;scope:string;basis:string;externalExecution:false}|null>;
