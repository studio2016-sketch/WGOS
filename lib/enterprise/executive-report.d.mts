export interface ExecutiveReport {
 brandId:string;
 operations:{brandId:string;counts:Record<string,string>;scope:string;basis:string;externalExecution:false};
 invoices:{brandId:string;groups:Array<{currency:string;invoiceRecords:string;anomalousRecords:string;recordedTotalCents:string|null;recordedDueCents:string|null;amountStatus:string}>;basis:string;reconciled:false;externalExecution:false};
 consistency:"SEQUENTIAL_READS_NOT_ATOMIC";
 financialReconciliation:"NOT_RECONCILED";
 actualProfitCents:null;
 externalExecution:false;
}
export function composeExecutiveReport(deps:{getOwner:()=>Promise<{actorId:string}|null>;sql:(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>;configuredScope:string|undefined},brandId:string):Promise<ExecutiveReport|null>;
