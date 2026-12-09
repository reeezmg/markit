# CRM Api

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Dedicated CRM

`POST /api/crm/sales-rules/run` requires the existing same-origin manager/company
guards and evaluates saved sales-to-deal rules under the CRM transaction/advisory
lock. `crm-sales-rules.ts` is also invoked by the protected 15-minute CRM cron, which
includes settings-owning companies with no due tasks. Rule settings and new document
links establish baselines; scheduled/manual checks observe later quote, sales-order
and invoice state changes, update only explicitly linked eligible CRM deals, and
record decisions in existing audit JSON. QUOTE/BILL/SALES_ORDER document links are
supported; ecommerce ORDER links remain readable without these automation events.
See ARCH-crm.md for event coverage, no-replay and forward-only behavior. No runtime
DDL, sales source writes, or accounting changes are involved.

`apps/crm/server/api/crm/[...path].ts` owns `/api/crm/*`. `crm-access.ts` validates current
staff membership, authorized company and same-origin writes. Managers own reports,
settings, CRM work archives/restores and bulk assignment; staff edit work they own or
created; unassigned memberships may be claimed. Client identity is managed only on /client. Source records and linked identities are checked against the same company.
`crm.ts`, `crm-workflows.ts`, `crm-reminders.ts` and `crm-campaigns.ts` own persistence
and business operations. All new CRM model access is denied through generated APIs.

| Endpoint | Operations |
|---|---|
| `bootstrap` | GET readiness, authorized actor, active staff, defaults/settings and currency |
| `clients` | GET existing company clients; PUT `:id` updates CRM attributes only; POST creation rejected |
| `deals`, `activities` | GET filtered/paged records; POST create |
| `accounts`, `accounts/*` | Retired; all methods return 410 after the existing actor/company checks |
| `:resource/:id` | GET detail/activity/audit context; PUT versioned edit |
| `:resource/bulk` | POST manager assignment or archive/restore of explicit versioned rows |
| `:resource/export` | GET filtered CSV, capped at 5,000 matches with truncation header |
| `clients/import` | POST preview/atomic update of CRM attributes for up to 200 existing client IDs |
| `client-choices`, `documents` | GET scoped client and quotation/invoice/order selectors |
| `deals/:id/documents` | POST explicit company/client-checked source-document reference |
| `order-summary/:id` | GET company-owned order status, amount and linked invoice |
| `summary`, `reports`, `settings` | GET CRM aggregates/configuration; PUT manager settings |
| `campaigns/*` | Existing email handlers under a request-local, authorized CRM actor |
| `/api/cron/crm` | Protected 15-minute internal reminder processor; no customer messages |

Readiness checks the six CRM tables and three CompanyClient CRM columns. Client create/edit/activation remain on the existing client page; CRM bulk archive rejects clients. Missing dedicated CRM tables return a setup
state/503 and are never installed by runtime code. Writes use a company advisory lock,
transactions, optimistic versions and append-only audit evidence. See [ARCH-crm.md](<../README.md>).
