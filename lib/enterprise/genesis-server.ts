import "server-only";
import {createHash} from "node:crypto";
import {currentExistingOwner} from "../authz";
import {db} from "../db";
import {reviewPersistedGenesis} from "./genesis-persistence.mjs";

// Not exposed through a route or UI until staging security acceptance.
export async function genesisReview(request:unknown){
 if(process.env.WGOS_GENESIS_ENABLED!=="true")return {status:"UNAVAILABLE",executionAuthorized:false,externalExecution:false};
 return reviewPersistedGenesis({sql:(parts:TemplateStringsArray,...params:any[])=>db()(parts,...params),getOwner:currentExistingOwner,sha256:(value:string)=>createHash("sha256").update(value,"utf8").digest("hex")},request,new Date().toISOString());
}
