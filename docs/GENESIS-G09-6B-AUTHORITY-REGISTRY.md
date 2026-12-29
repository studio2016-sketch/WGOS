# G09.6B — Persistent authority schema

Five tables for scopes, grants, policy versions, evidence and advisory audit. Inactive and revoked defaults; explicit scoped grants; policy digest foreign key; one active policy per scope and operation. No public privileges. This is not row-level security or immutable audit, and does not establish source authenticity. Server-only adapters, restricted database roles, authenticated evidence ingestion, revocation checks and application acceptance remain required. Applied only to synthetic integration staging. No production migration or grants.
