// G07.6 preservation evidence screening; does not read bytes, grant access or delete records.
export function reviewVaultPreservation(scopeId,policy,record,asOf){
 const id=v=>typeof v==="string"&&v.length>0&&v.length<=256&&v.trim()===v;
 const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 const hash=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
 const age=v=>(Date.parse(asOf)-Date.parse(v))/86400000;
 if(!id(scopeId)||!date(asOf)||!policy||policy.scopeId!==scopeId||!id(policy.version)||policy.approved!==true||!Number.isInteger(policy.minimumCopies)||policy.minimumCopies<3||policy.minimumCopies>20||!Number.isInteger(policy.minimumDomains)||policy.minimumDomains<2||policy.minimumDomains>policy.minimumCopies||!Number.isInteger(policy.maxVerificationAgeDays)||policy.maxVerificationAgeDays<1||policy.maxVerificationAgeDays>365||!Number.isInteger(policy.maxRestoreAgeDays)||policy.maxRestoreAgeDays<1||policy.maxRestoreAgeDays>365)throw Error("INVALID_POLICY");
 if(!record||record.scopeId!==scopeId||record.policyVersion!==policy.version||!id(record.recordRef)||!id(record.revision)||!hash(record.contentSha256)||!Array.isArray(record.copies)||record.copies.length>50)throw Error("INVALID_RECORD");
 const reasons=[],seen=new Set(),domains=new Set(),valid=[];
 for(const c of record.copies){
 if(!c||c.scopeId!==scopeId||c.recordRef!==record.recordRef||c.revision!==record.revision||!id(c.copyRef)||seen.has(c.copyRef)||!id(c.failureDomainRef)||!hash(c.observedSha256))throw Error("INVALID_OR_DUPLICATE_COPY");
 seen.add(c.copyRef);
 if(c.observedSha256===record.contentSha256&&c.independentVerification===true&&id(c.evidenceRef)&&c.encrypted===true&&c.accessReviewed===true&&date(c.verifiedOn)&&age(c.verifiedOn)>=0&&age(c.verifiedOn)<=policy.maxVerificationAgeDays){valid.push(c);domains.add(c.failureDomainRef);}
 else reasons.push("COPY_VERIFICATION_REQUIRED");
 }
 if(valid.length<policy.minimumCopies)reasons.push("INSUFFICIENT_VERIFIED_COPIES");
 if(domains.size<policy.minimumDomains||record.failureDomainIndependenceReviewed!==true)reasons.push("FAILURE_DOMAIN_REVIEW_REQUIRED");
 if(!valid.some(c=>c.offsite===true&&c.offlineOrImmutable===true))reasons.push("ISOLATED_COPY_REQUIRED");
 const r=record.restore;
 if(!r||r.scopeId!==scopeId||r.recordRef!==record.recordRef||r.revision!==record.revision||!valid.some(c=>c.copyRef===r.copyRef&&c.offsite===true&&c.offlineOrImmutable===true)||r.restoredSha256!==record.contentSha256||r.independentReview!==true||r.readabilityVerified!==true||!id(r.evidenceRef)||!date(r.testedOn)||age(r.testedOn)<0||age(r.testedOn)>policy.maxRestoreAgeDays)reasons.push("RESTORE_EVIDENCE_REQUIRED");
 if(record.retentionReviewed!==true||record.privacyAndRightsReviewed!==true||record.legalHoldReviewed!==true||record.accessPolicyReviewed!==true)reasons.push("RECORD_GOVERNANCE_REQUIRED");
 if(record.portableFormatReviewed!==true||record.keyRecoveryTested!==true||record.provenanceReviewed!==true)reasons.push("LONG_TERM_ACCESS_REQUIRED");
 return {recordRef:record.recordRef,revision:record.revision,status:reasons.length?"HOLD":"PRESERVATION_REVIEW_READY",reasons:[...new Set(reasons)],verifiedCopyCount:valid.length,verifiedDomainCount:domains.size,actualBytesVerified:false,accessGranted:false,deletionAuthorized:false,externalExecution:false};
}
