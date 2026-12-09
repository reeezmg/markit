## Verification and deployment

`tests/crm.test.ts` uses an isolated DML adapter for membership metadata, company boundaries, client identity preservation, versioning, import, deals, tasks, reminders and real HTTP guards. `tests/run-crm-browser.mjs` mounts real CRM components and ClientPanel with mocked APIs at desktop/mobile sizes. Existing client page/sidebar compilation is checked separately.

The revised `20261118220000_dedicated_crm` migration describes six CRM tables and three columns plus an account foreign key on existing CompanyClient. On 2026-11-19, the user authorized generation and `prisma db push`. Read-only diff inspection found the six tables already installed; the push added only the three membership columns and their composite account foreign key. The application's live `crmReady` check returned true. This was a schema push, not execution or migration-history registration of the prepared SQL file. No test creates schemas or sends customer messages. `scripts/verify-crm-schema.ts` runs the same readiness check read-only against the configured database.

Future database schema applications still require explicit instruction under AGENTS.md. Do not blindly execute the prepared create-table migration against this installed database. Earlier WhatsApp/marketing migrations are not implicitly authorized by the CRM work.

### Authorized persistent CRM flow audit

`scripts/test-crm-live.ts` exercises the real CRM HTTP handler and PostgreSQL DML
with an injected session for an existing active company administrator/manager. It
requires `--execute`, an exact `--company-id` and `--company-name`; persistent use
requires task-specific user authorization. Before writes it stores company CRM and
membership snapshots plus original sales/inventory fingerprints in ignored
`.cache/crm-audit/<batch>/before.json`. Labelled CRM-QA clients, a separate pipeline,
segments, deals, tasks and quotation/order test sources remain in the database.
Source-state changes affect only manifest-owned test documents and are backed up.
The harness does not install schemas, issue invoices, take payments or send messages.
Only internal CRM notifications are exercised. Invoice payment-rule transitions and
staff-role variations remain covered by the isolated CRM tests.

Checks cover client lifecycle/qualification combinations, imports/exports, deal
stages/outcomes/reopening, concurrent/stale edits, archive/restore atomicity,
activity kinds/priorities/statuses, context links, recurrence, segment/date filters,
reminders, quotation/order rules, document ownership, context and reports. Every
completed group checkpoints to `artifacts/crm-audit/<batch>/report.json` at repository
root. `--resume <report>` reuses the batch after a test fix or connection failure.
`--direct` uses the same database's direct Neon endpoint only inside this harness;
application environment/connection configuration is unchanged.

`scripts/crm-live-browser-bridge.ts <report>` binds loopback and serves the same real
handler with the supplied administrator context, backed by the retained database
records. It backs up the CRM records again and permits browser writes only to QA
deals/activities. Set `CRM_LIVE_BRIDGE` to its printed URL and run
`node tests/run-crm-browser.mjs` (optionally `--mobile`) to use
`tests/crm-live-browser.html`. Browser checks cover contextual task/deal creation,
segments, calendar, funnel, reports and settings, with persisted readback. The full
Nuxt shell, login screen and external communications are not simulated as tested.
The overview enquiry action opens the existing shared client page, matching the
client-directory rule; it no longer calls the retired lead editor.

`node --import tsx scripts/verify-crm-live.ts <report>` performs a fresh read-only
verification of retained record IDs, disabled QA rules and original fingerprints,
including inventory counts and absence of invoices for QA clients/sources. Additions
outside the harness are identified by source IDs/numbering and invoice ownership,
reported separately, and left untouched. It records the final counts
and verification result in the local report without changing database records.
