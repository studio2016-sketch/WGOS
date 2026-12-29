type Sql=(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>;
import type {WorkflowEvent} from '../workflow-claim.mjs';
export function claimAuthorizedWorkflowEvent(sql:Sql,eventId:string):Promise<WorkflowEvent|null>;
