type Sql=(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>;
import type {WorkflowEvent} from './workflow-claim.mjs';
export function verifyWorkflowTarget(sql:Sql,event:WorkflowEvent):Promise<unknown>;
