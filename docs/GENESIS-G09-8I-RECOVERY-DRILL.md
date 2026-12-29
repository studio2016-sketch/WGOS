# G09.8I — Synthetic recovery drill

2026-12-26: created a time-limited snapshot of synthetic staging, restored into a separate branch without finalization. Source remains default. Compared source and restored: 14 Genesis tables, 14 forced RLS, 11 policies, five ALWAYS append-only triggers, scheduler paused. All four empty audit fingerprints matched. On restored branch unauthorized probe saw zero control rows; scheduler reader saw paused=true revision=1. No production data or traffic used. Snapshot expires 2027-01-02; restored branch retained for review. No independent storage, populated audit recovery, application boot, measured RPO/RTO or production recovery verified.

## Recovery procedure

1. Suspend affected execution and preserve evidence; do not overwrite source.
2. Select authorized recovery point and restore into isolated branch with no production routing or credentials.
3. Compare schema, security policies, row counts, independently trusted fingerprints and representative populated records.
4. Test denied and permitted access, verify scheduler paused, reconcile pending external effects.
5. Run authenticated application acceptance and document RPO/RTO. Require explicit approval before any production cutover; keep rollback path.
6. Preserve independently protected backups and periodically repeat recovery exercises.
