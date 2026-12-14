import "server-only";
import {db} from "./db";
import {agentDefinitions} from "./agent-registry";

export async function agentSchemaReady(){
 const sql=db();
 const rows:any[]=await sql`SELECT
  to_regclass('wgos.agent_definitions')::text AS definitions,
  to_regclass('wgos.agent_runs')::text AS runs,
  to_regclass('wgos.agent_events')::text AS events,
  to_regclass('wgos.agent_metrics')::text AS metrics`;
 return Boolean(rows[0]?.definitions && rows[0]?.runs && rows[0]?.events && rows[0]?.metrics);
}

function def(id:string){const d=agentDefinitions.find(x=>x.id===id);if(!d)throw new Error("UNKNOWN_AGENT");return d}

export async function startAgentRun(input:{agentId:string;brandId?:string|null;requestedBy?:string|null;objective:string;runId?:string}){
 const a=def(input.agentId);const sql=db();
 await sql`INSERT INTO wgos.agent_definitions(id,name,domain,purpose,risk_class,mode,active,config)
 VALUES(${a.id},${a.name},${a.domain},${a.purpose},${a.riskClass},${a.mode.toUpperCase()},true,${JSON.stringify({checks:a.checks,status:a.status})}::jsonb)
 ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,domain=EXCLUDED.domain,purpose=EXCLUDED.purpose,risk_class=EXCLUDED.risk_class,mode=EXCLUDED.mode,config=EXCLUDED.config,updated_at=now()`;
 const rows:any[]=await sql`INSERT INTO wgos.agent_runs(id,agent_id,brand_id,requested_by,status,risk_class,objective,started_at)
 VALUES(COALESCE(${input.runId??null}::uuid,gen_random_uuid()),${a.id},${input.brandId||null},${input.requestedBy||null},'RUNNING',${a.riskClass},${input.objective},now()) ON CONFLICT(id) DO NOTHING RETURNING id,created_at`;
 const run=rows[0];if(!run)return null;await addAgentEvent(run.id,"RUN_STARTED","SYSTEM",input.requestedBy||null,{objective:input.objective});return run;
}
export async function addAgentEvent(runId:string,eventType:string,actorType:"AGENT"|"USER"|"SYSTEM"|"TOOL",actorId:string|null,payload:unknown){
 const sql=db();await sql`INSERT INTO wgos.agent_events(run_id,event_type,actor_type,actor_id,payload) VALUES(${runId},${eventType},${actorType},${actorId},${JSON.stringify(payload??{})}::jsonb)`;
}
export async function addAgentMetric(runId:string,name:string,value:number|null,unit?:string|null,metadata?:unknown){
 const sql=db();await sql`INSERT INTO wgos.agent_metrics(run_id,metric_name,metric_value,unit,metadata) VALUES(${runId},${name},${value},${unit||null},${JSON.stringify(metadata??{})}::jsonb)`;
}
export async function finishAgentRun(runId:string,status:"SUCCEEDED"|"FAILED",payload?:unknown){
 const sql=db();await sql`UPDATE wgos.agent_runs SET status=${status},completed_at=now() WHERE id=${runId}`;await addAgentEvent(runId,status==="SUCCEEDED"?"RUN_SUCCEEDED":"RUN_FAILED","SYSTEM",null,payload??{});
}
export async function listAgentRuns(brandIds:string[],isGlobal:boolean,limit=30){
 if(!isGlobal&&!brandIds.length)return [];
 const sql=db();
 return await sql`
  SELECT r.id,r.agent_id,r.brand_id,r.status,r.created_at,r.objective,b.name AS brand_name,
    (SELECT jsonb_object_agg(d.metadata->>'check',jsonb_build_object('decision',d.decision,'proposal',d.metadata->>'proposal'))
     FROM wgos.agent_decisions d WHERE d.run_id=r.id AND d.brand_id=r.brand_id
       AND d.metadata->>'check' IS NOT NULL) AS decisions,
    (SELECT e.payload FROM wgos.agent_events e
     WHERE e.run_id=r.id AND e.event_type='AUDIT_RESULT'
     ORDER BY e.id DESC LIMIT 1) AS report
  FROM wgos.agent_runs r LEFT JOIN wgos.brands b ON b.id=r.brand_id
  WHERE r.agent_id='web-director' AND (${isGlobal}::boolean OR r.brand_id=ANY(${brandIds}::text[]))
  ORDER BY r.created_at DESC LIMIT ${limit}`;
}
