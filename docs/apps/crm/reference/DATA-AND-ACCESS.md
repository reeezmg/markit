## Persistence and authorization

Authoritative models are `CrmSettings`, `CrmDeal`, `CrmActivity`, `CrmDocumentLink` and `CrmAudit` in `schema.zmodel`. There is no `CrmContact` model. Deals and activities reference the existing `CompanyClient` composite `companyId/clientId` key directly.

Two fields extend `CompanyClient`: `crmData` JSON contains only company-local CRM attributes and timestamps, and `crmVersion` provides optimistic concurrency. CRM JSON never duplicates name, phone, email or marketing consent. These raw-API fields use `@prisma.passthrough("@ignore")` in the zmodel, producing Prisma `@ignore`: physical columns remain in the generated schema while generated client operations exclude them. ZenStack's bare `@ignore` removes fields from the generated physical schema and must not be used for these columns. The retired `CrmAccount`, `CompanyClient.crmAccountId` and deal/activity account relations are removed from the authoritative and generated local schemas.

The locally prepared `20261123190000_remove_crm_business_accounts` migration drops `crm_accounts`, `company_clients.crm_account_id`, `crm_deals.account_id` and `crm_activities.account_id`, and removes account scoring/segment-filter settings. It preserves clients, deals, tasks, other settings and append-only audit history. Generation, tests and runtime never apply this migration. On 23 November 2026, after source preparation and the user's separate removal instruction, `scripts/apply-remove-crm-business-accounts.ts --apply` applied only this removal to the configured database. Its locked transaction saved a fresh backup and verified the table/columns and retired settings were absent, CRM readiness passed, and fingerprints of clients, memberships (excluding the removed field), deals, activities and audit records were unchanged. The local before/verification/commit artifacts are under ignored `.cache/crm-business-account-removal/`. It did not register Prisma migration history or replay earlier migrations. Run `node --import tsx scripts/backup-crm-business-accounts.ts` from Storetools immediately before any separately authorized application: it reads a repeatable, read-only snapshot of accounts, linked rows, settings and inbound constraints into ignored `.cache/crm-business-account-removal/<timestamp>/before.json`. It performs no database writes. The application runner previews by default; `--apply` requires task-specific authorization and backs up again under locks. Deploy the account-free code before applying; old schema columns can remain temporarily because active CRM SQL no longer references them. Readiness requires the five remaining CRM tables and two membership metadata columns.

`crmClientSource` in `apps/crm/server/features/crm/shared/crm.ts` is an inline SELECT over Client + CompanyClient, not a new table or database view. It returns canonical identity with company CRM attributes. Existing memberships appear immediately without import/linking. Until explicitly enriched, lifecycle/qualification derive from the existing flat pipeline stage; unassigned memberships may be claimed by eligible staff. CRM saves do not change that legacy pipeline, membership status, points or identity.

Record readers have distinct exports for Nitro auto-imports: `crm.ts` exports
`crmRead(db, companyId, kind, id, lock?)`; `crm-workflows.ts` exports
`crmReadForActor(db, actor, kind, id)`, used by the CRM route and workflow helpers.
The actor-based name avoids a duplicate `crmRead` auto-import warning.

`crm-access.ts` rechecks live staff membership and company access. Writes require the same origin. Staff edit work they own/created and may claim unassigned client CRM attributes; managers control settings, reports, campaigns, archiving of CRM work and bulk assignment. CRM does not merge, archive, create or transfer client identities. Existing client-page operations retain those responsibilities.

Writes use a company advisory lock, a transaction, optimistic versions and append-only audit evidence. Foreign references are checked in the selected company. New deal/activity foreign keys additionally enforce company membership. Missing CRM tables or membership columns return a setup state/503; no runtime code installs a schema.

CRM action success/failure feedback uses the shared Nuxt UI toast service across
workspace actions, record saves and settings. Load/access errors and contextual
lookup/import validation remain beside the affected content. Successful record
saves toast in the shared editor so client-page task forms receive the same feedback.

