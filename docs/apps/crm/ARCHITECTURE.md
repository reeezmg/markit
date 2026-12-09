# CRM architecture

CRM manages clients/leads, deals and pipelines, tasks/activities, calendar, segments, campaigns, reports and settings. The client directory is reused by CRM and the shared user menu; it is not a second customer database or a new auth system.

## Trace a CRM screen and request

1. [Overview route](../../../apps/crm/pages/crm/index.vue) renders `CRMWorkspace` with a section. Many CRM route files select a section rather than implementing the whole screen.
2. [CRMWorkspace](../../../apps/crm/features/crm/shared/components/CRMWorkspace.vue) owns common loading/filter/editor state and uses company-scoped fetches to `/api/crm/` with automatic fetch retries disabled. Its section selects client, deal or activity views and delegates to editor/settings/funnel/campaign components.
3. [CRM navigation/types](../../../apps/crm/utils/crm.ts) defines the section catalog, primary record kinds and `/client?from=crm` location construction. Start here for a navigation or record-kind change.
4. [CRM API dispatcher](../../../apps/crm/server/api/crm/[...path].ts) parses resource/id/action and delegates to access, workflow, campaign and sales-rule helpers. It starts a read-only repeatable-read transaction for GET, a write transaction otherwise, and commits/rolls back before releasing the connection. The removed `accounts` resource returns 410.
5. [crmActor](../../../apps/crm/server/features/crm/shared/crm-access.ts) checks active company staff, authorizes the selected company, enforces same-origin non-GET requests and returns manager context. Record editing also depends on manager/owner/creator rules; inspect the action-specific checks.

## Task paths and boundaries

| Task | Start |
|---|---|
| Screen composition / list filtering / editor open state | `CRMWorkspace.vue`, then its selected child |
| Client list / profile / CRM details | [Client directory](<clients-and-leads/CLIENTS.md>), `features/client/` |
| Pipeline, activity, campaign or sales rule | [CRM behavior](<README.md>), API dispatcher and the helper it calls |
| Sales/order commercial context | CRM linking helpers plus the owning [ERP](../erp/ARCHITECTURE.md) or [Storefront](../storefront/ARCHITECTURE.md) source contract |
| Membership and company switch | [Shared companies](<../../shared/companies/COMPANIES.md>), [shared identity](<../../shared/identity/USERS.md>) |

Do not implement a second `/client` page for a new menu entry. The shared Client shortcut and CRM-specific shortcut can preserve different navigation context while using the same source. Do not treat arbitrary query `companyId` or a hidden edit button as permission to update a record. Representative verification source: [tests/crm.test.ts](../../../tests/crm.test.ts); live operational audit notes are historical evidence, not fresh approval to run data fixtures.
