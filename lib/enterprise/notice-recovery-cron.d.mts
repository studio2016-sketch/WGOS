export function handleNoticeRecoveryCron(req:Request,deps:{secret?:string;enabled:boolean;invoke:()=>Promise<unknown>;observe?:(record:Record<string,unknown>)=>void|Promise<void>}):Promise<Response>;
