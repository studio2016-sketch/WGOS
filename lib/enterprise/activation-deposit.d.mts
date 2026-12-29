type Sql=(parts:TemplateStringsArray,...params:any[])=>Promise<unknown>;
export function verifyActivationDeposit(sql:Sql,agreementId:string,brandId:string):Promise<boolean>;
