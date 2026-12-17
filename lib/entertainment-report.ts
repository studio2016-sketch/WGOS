import "server-only";
import {db} from "./db";
import {entertainmentReportSql,type EntertainmentReportRow} from "./entertainment-report-query";
export async function getEntertainmentReport(actorId:string):Promise<EntertainmentReportRow[]|null>{
 if(typeof actorId!=="string"||!actorId.trim()||actorId.length>256)return null;
 const rows=await db().query(entertainmentReportSql,[actorId]) as EntertainmentReportRow[];
 return rows.length?rows:null;
}
