## Navigation and client ownership

`layouts/default.vue` has a CRM section for admin, manager, user, biller and accountant staff. Reports and settings require admin/manager access. Campaigns has been removed from the CRM menu; its old page redirects to the overview. CRM has one **Clients / leads** link opening `/client?from=crm`; that query keeps CRM selected in the sidebar. There is no separate lead/contact directory or contact table. The former `/crm/leads` route redirects to this page, retaining query context. The overview's Active leads card opens the shared directory too.

`apps/crm/pages/client/index.vue` remains the single contact directory, Add Client flow, identity editor, membership activation/deactivation and company-transfer owner. In CRM mode, selecting a client name opens `apps/crm/features/client/index/components/CRMClientPanel.vue` in a slideover on the same page; the existing **CRM details** row action remains available. Deep links use `crmClient=:clientId&entryCompany=:companyId&from=crm`. ClientPanel creates an authorized form company scope and shows the existing client's CRM context. The directory retains existing search/status filters and membership pagination; qualification, owner, source, tags, score, deals and activities are viewed/edited in the CRM panel.

Business accounts are removed from CRM forms, context links, task prefills, filters, lead scoring and record APIs. Both old account page routes still redirect to the shared directory with company/client query context preserved; `/api/crm/accounts` and its subpaths return 410. Clients, deals and activities link directly without an account association. Finance/accounts features are independent and unchanged.

| Page | Behavior |
|---|---|
| `/crm` | Leads, opportunities, forecast, overdue work and recent changes |
| `/crm/leads` | Compatibility redirect to `/client?from=crm`, preserving company/client query context |
| `/client?from=crm` | Single clients/leads directory, existing add/edit/activation and CRM-details slideover |
| `/crm/accounts`, `/:accountId` | Retired business account pages; redirect to `/client?from=crm`, retaining query context |
| `/crm/deals`, `/:dealId` | Configurable pipeline board/table, outcomes, values, expected close and document links |
| `/crm/activities` | Tasks and call/meeting/email/WhatsApp/note logs, due dates, recurrence and HTTPS references |
| `/crm/calendar` | Six-week activity calendar using India dates |
| `/crm/segments` | Saved dynamic filters over existing company clients |
| `/crm/campaigns` | Retired CRM Campaigns page; redirects to `/crm`, retaining query context |
| `/crm/reports` | Forecast, stage aging, team outcomes, source conversion and loss reasons |
| `/crm/settings` | Pipelines, sources, tags, custom fields, scoring and internal follow-ups |

`apps/crm/pages/crm.vue` owns the CRM form company scope. Company changes do not alter authentication cookies. `Workspace.vue` renders CRM work lists and embedded client context; `RecordEditor.vue` edits CRM attributes only for existing clients. Client names are read-only there; email and phone are read from the canonical Client and edited on the existing client page.

