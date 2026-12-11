import {parseCommercialScope} from "./executive-compose.mjs";
import {readOperatingSnapshot} from "./operating-snapshot.mjs";
import {readInvoiceEvidence} from "./invoice-evidence.mjs";

// Trusted server dependencies only. This report is not a transactional snapshot.
export async function composeExecutiveReport({getOwner,sql,configuredScope},brandId) {
 const scope=parseCommercialScope(configuredScope);
 if(typeof brandId!=="string" || !scope.includes(brandId)) return null;
 const owner=await getOwner();
 if(!owner) return null;
 const operations=await readOperatingSnapshot(sql,owner.actorId,brandId,scope);
 if(!operations) return null;
 const invoices=await readInvoiceEvidence(sql,owner.actorId,brandId,scope);
 if(!invoices) return null;
 const invoiceCount=invoices.groups.reduce((n,g)=>n+BigInt(g.invoiceRecords),0n);
 if(invoiceCount!==BigInt(operations.counts.invoice_records)) throw Error("REPORT_CHANGED_RETRY");
 return {brandId,operations,invoices,consistency:"SEQUENTIAL_READS_NOT_ATOMIC",financialReconciliation:"NOT_RECONCILED",actualProfitCents:null,externalExecution:false};
}
