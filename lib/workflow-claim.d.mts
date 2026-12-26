type Sql=(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>;
export type WorkflowEvent={id:string;brand_id:string;topic:string;payload:Record<string,unknown>|null};
export function claimWorkflowEvent(sql:Sql,eventId:string):Promise<WorkflowEvent|null>;
