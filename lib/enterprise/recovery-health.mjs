// Durable receipt observer; only the controlled database function is called.
export async function persistRecoveryHealth(sql,record){
 if(record?.component!=="genesis_notice_recovery"||typeof record.runId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(record.runId)||!["STARTED","FINISHED"].includes(record.phase))throw Error("HEALTH_INPUT_INVALID");
 const rows=await sql`SELECT run_id FROM wgos.recovery_record_health(${record.runId}::uuid,${record.phase}::text,${record.status}::text,${record.durationMs??null}::bigint,${record.examined??null}::int,${record.restored??null}::int,${record.held??null}::int,${record.httpStatus??null}::int)`;
 if(!Array.isArray(rows)||rows.length!==1||rows[0].run_id!==record.runId)throw Error("HEALTH_RECEIPT_UNCONFIRMED");
}
