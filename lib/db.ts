import "server-only";
import {neon} from "@neondatabase/serverless";

export function databaseConfigured(){return Boolean(process.env.DATABASE_URL)}
export function db(){
 const url=process.env.DATABASE_URL;
 if(!url)throw new Error("DATABASE_URL is not configured.");
 return neon(url);
}

export function genesisSchedulerDb(){
 const url=process.env.WGOS_GENESIS_SCHEDULER_DATABASE_URL;
 if(!url)throw new Error("Restricted scheduler connection unavailable.");
 return neon(url);
}

export function genesisNoticeRecoveryDb(){
 const url=process.env.WGOS_GENESIS_NOTICE_RECOVERY_DATABASE_URL;
 if(!url)throw new Error("Restricted recovery connection unavailable.");
 return neon(url);
}

// Separate staging-only connection; never fall back to the application reader or admin.
export function stagingMasterAuditDb(){
 if(process.env.WGOS_ENVIRONMENT!=="staging")throw new Error("Staging audit connection unavailable.");
 const url=process.env.WGOS_STAGING_MASTER_AUDIT_DATABASE_URL;
 if(!url)throw new Error("Staging audit connection unavailable.");
 return neon(url);
}
