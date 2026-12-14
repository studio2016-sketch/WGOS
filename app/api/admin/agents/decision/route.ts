import {requireApiUser} from "../../../../../lib/authz";
import {db} from "../../../../../lib/db";
import {proposal} from "../../../../../lib/agent-proposals";

export async function POST(req:Request){
 const auth=await requireApiUser();
 if(!auth.ok)return Response.json({error:auth.error},{status:auth.status});
 if(auth.identity.role!=="OWNER")return Response.json({error:"OWNER_REQUIRED"},{status:403});
 const body=await req.json().catch(()=>null);
 const {runId,check,decision,suggestion}=body??{};
 if(req.headers.get("x-wgos-audit")!=="1"||typeof runId!=="string"||
  !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(runId)||
  typeof check!=="string"||!check.trim()||check.length>100||
  !["APPROVE","REJECT"].includes(decision)||suggestion!==proposal(check))
  return Response.json({error:"INVALID_REVIEW"},{status:400});
 const sql=db();
 // The stored finding supplies both the evidence and the brand. One decision per run and check.
 const rows=await sql`
  INSERT INTO wgos.agent_decisions(id,run_id,brand_id,decision,decided_by,metadata)
  SELECT md5(r.id::text || ':' || (f->>'check'))::uuid,r.id,r.brand_id,${decision},${auth.identity.auth_user_id},
    jsonb_build_object('check',f->>'check','finding',f,'proposal',${suggestion}::text)
  FROM wgos.agent_runs r JOIN wgos.agent_events e ON e.run_id=r.id
  CROSS JOIN LATERAL jsonb_array_elements(e.payload->'findings') f
  WHERE r.id=${runId}::uuid AND r.agent_id='web-director' AND r.brand_id IS NOT NULL
   AND r.status='SUCCEEDED' AND e.event_type='AUDIT_RESULT'
   AND f->>'check'=${check} AND f->>'status' IN ('WARN','FAIL')
  ON CONFLICT(id) DO NOTHING RETURNING id`;
 if(!rows.length)return Response.json({error:"REVIEW_UNAVAILABLE"},{status:409});
 return Response.json({ok:true});
}
