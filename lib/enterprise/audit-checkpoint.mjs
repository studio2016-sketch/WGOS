const names=["genesis_automation_audit","genesis_master_audit","genesis_master_changes","genesis_review_audit"];
function valid(x){return Array.isArray(x)&&x.length===names.length&&names.every(n=>x.filter(r=>r&&r.table_name===n&&typeof r.row_count==="string"&&/^\d+$/.test(r.row_count)&&Number(r.row_count)<=10000&&/^[0-9a-f]{64}$/.test(r.digest)).length===1);}
export function compareAuditCheckpoint(trusted,current){
 if(!valid(trusted)||!valid(current))return {status:"UNAVAILABLE",changedTables:[],externalExecution:false};
 const changedTables=names.filter(n=>{const a=trusted.find(r=>r.table_name===n),b=current.find(r=>r.table_name===n);return a.row_count!==b.row_count||a.digest!==b.digest;});
 return {status:changedTables.length?"DIFFERENT":"MATCH",changedTables,externalExecution:false};
}
