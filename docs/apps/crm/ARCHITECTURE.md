# CRM architecture

CRM manages clients/leads, deals and pipelines, tasks/activities, calendar, segments, campaigns, reports and settings. The client directory is reused by CRM and the shared user menu; it is not a second customer database or a new auth system.

## Trace a CRM screen and request

1. [Overview route](../../../apps/crm/pages/crm/index.vue) renders `CRMWorkspace` with a section. Many CRM route files select a section rather than implementing the whole screen.
2. [CRMWorkspace](../../../apps/crm/features/crm/shared/components/CRMWorkspace.vue) owns common loading/filter/editor state and uses company-scoped fetches to `/api/crm/` with automatic fetch retries disabled. Its section selects client, deal or activity views and delegates to editor/settings/funnel/campaign components.
3. [CRM navigation/types](../../../apps/crm/utils/crm.ts) defines the section catalog, primary record kinds and `/client?from=crm` location construction. Start here for a navigation or record-kind change.
4. [CRM API dispatcher](../../../apps/crm/server/api/crm/[...path].ts) parses resource/id/action and delegates to access, workflow, campaign and sales-rule helpers. It starts a read-only repeatable-read transaction for GET, a write transaction otherwise, and commits/rolls back before releasing the connection. The removed `accounts` resource returns 410.
5. [crmActor](../../../apps/crm/server/features/crm/shared/crm-access.ts) resolves current membership and staff grants for the selected branch. Writes require a same-origin request. A permission to edit a record also requires ownership, creation of that record, or the separate permission to edit other staff's records.

## Staff access

Administrators set CRM grants from [Settings > Staff access](../../shared/settings/SETTINGS.md#staff-access). CRM inherits existing role permissions until the profile or individual assignment enables CRM-specific permissions. The CRM Agent and CRM Manager presets use existing ERP role defaults. [CRM permission catalog](../../../apps/crm/utils/crm-permissions.ts)

Overview, Clients and leads, Deals, Funnel, Activities, Calendar, Segments, Reports and Settings each have a view grant. Editing, assigning and archiving records, importing or exporting, linking sales documents, editing settings and running sales rules use separate grants. Calendar access covers dated activities in the requested window. Segment edits update saved filters through the segment endpoint and leave pipeline configuration to CRM Settings. [CRM API dispatcher](<../../../apps/crm/server/api/crm/[...path].ts>)

## Task paths and boundaries

| Task | Start |
|---|---|
| Screen composition / list filtering / editor open state | `CRMWorkspace.vue`, then its selected child |
| Client list / profile / CRM details | [Client directory](<clients-and-leads/CLIENTS.md>), `features/client/` |
| Pipeline, activity, campaign or sales rule | [CRM behavior](<README.md>), API dispatcher and the helper it calls |
| Sales/order commercial context | CRM linking helpers plus the owning [ERP](../erp/ARCHITECTURE.md) or [Storefront](../storefront/ARCHITECTURE.md) source contract |
| Membership and company switch | [Shared companies](<../../shared/companies/COMPANIES.md>), [shared identity](<../../shared/identity/USERS.md>) |

Do not implement a second `/client` page for a new menu entry. The shared Client shortcut and CRM-specific shortcut can preserve different navigation context while using the same source. Do not treat arbitrary query `companyId` or a hidden edit button as permission to update a record. Representative verification source: [tests/crm.test.ts](../../../tests/crm.test.ts); live operational audit notes are historical evidence, not fresh approval to run data fixtures.
