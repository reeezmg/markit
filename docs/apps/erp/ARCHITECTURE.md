# ERP architecture

ERP runs the seller's operational workflows: sale entry, invoicing, quotes, sales orders, product/stock work, purchasing, expenses, after-sales and reporting. Finance presents accounting tools; it is not a replacement owner for ERP's source documents.

## Trace a POS save

1. [Billing route](../../../apps/erp/pages/erp/billing.vue) creates a form company scope, waits for scope and sales-workflow readiness, and composes billing features.
2. [useBillingDraft](../../../apps/erp/features/erp/billing/composables/useBillingDraft.ts) owns draft state and local draft persistence. Sibling composables divide client, item, coupon and camera concerns; page code still orchestrates the save. Do not assume everything moved out of the route file.
3. The route POSTs its UUID, payload, items and related selections to `/api/bill/create`. On success it uses the returned bill ID for receipt data.
4. [create.post.ts](../../../apps/erp/server/api/bill/create.post.ts) opens a PostgreSQL transaction, sets document status context, locks recorded company references and calls `saveSourceRequest` with the bill UUID before invoking the source writer. It commits or rolls back; listed transient failures have bounded retries.
5. [createBillSource](../../../apps/erp/server/features/erp/billing/create-bill-source.ts) validates the bill/company relationship, handles invoice-source validation and writes operational source data using the supplied transaction. Follow its called helpers and `schema.zmodel` for the exact posting/stock behavior; a UI change is not permission to alter those contracts.

## Choose the correct owner

| Change | First source / guide |
|---|---|
| POS state, save payload, invoice-mode UI | Billing route/composables above, [billing](<sales/billing.md>) |
| Existing sale details and edits | [sales](<sales/sales.md>), then its route/API links |
| Quotes, sales orders and invoice programs | [quotes](<sales/quotes.md>), [sales orders](<sales/sales-orders.md>), [invoicing](<sales/invoicing.md>) |
| Expense source and party UI | [expenses](<expense/expenses.md>); source stays under `features/erp/expenses` and app APIs |
| Customer deferred-credit screen | [/erp/accounts](../../../apps/erp/pages/erp/accounts.vue) and [customer credit](<sales/customer-credit.md>) |
| Native accounting entries / historical account reads | [Finance architecture](../finance/ARCHITECTURE.md), not a second ERP ledger |
| Receipts and sales-history snapshots | [receipts](<sales/receipts.md>); both route families belong to ERP |
| Customer ecommerce fulfilment | [Storefront](../storefront/ARCHITECTURE.md); ERP online sales pages remain a separate bill/sales interface |

## ERP staff access

Branch administrators configure profiles and staff assignments in [main Settings > Staff access](../../shared/settings/SETTINGS.md#staff-access). This includes ERP sales history and app-specific page and action permissions.

The server checks active membership and resolves each staff member's current profile or individual grant. For combined views, access is evaluated for each branch. Sales visibility supports no history, the staff member's own bills, or branch-wide history. The sidebar hides unauthorized destinations, and ERP source handlers and the shared model endpoint enforce grants independently. Plan and workflow availability, organization membership and posting rules still apply. [Permission catalog](../../../apps/erp/features/erp/shared/utils/sales-access.ts) · [Live authorization](../../../apps/erp/server/features/erp/billing/sales-access.ts) · [ERP navigation](../../../apps/erp/features/erp/shared/utils/erp-sidebar-access.ts)

| ERP pages | Main permission controls |
|---|---|
| Billing, Sales and history | Sales scope, pay-now and invoice issue, credit sales, returns, adjustments, edit, payment correction, delete and restore, receipt sharing and export |
| Quotes, Sales orders, invoice drafts and programs | View, edit, status transitions, send, convert, issue, billing preferences and program operations |
| Customer Credit and Payments received | View accounts and receipts, update accounts, reminders, posted ledgers, collect and reverse |
| Daily and Recurring Expense | View, create, edit, settle, delete, manage categories and run recurring schedules |
| After-sales | Workspace, registered products, jobs, service charges, plans, reminders and service invoicing |
| Reports and Dashboard | Per-report access and report exports |
| Product catalog, dimensions and stock | View and edit catalog groups, stock history, adjustments and head-office stock transfers |
| Distributor, purchases, returns and payments | Supplier records, credits, orders, returns, payments and exports |
| Coupons | Setup, activation, removal, customer assignments and redemption during billing |
| ERP settings, Online and Offline Sales | Company settings grants, online route access and offline stock sales |
| Order fulfilment shortcuts | Pickup and location management, failed-delivery actions, returns, exchanges and the Requests page |

## Read before changing writes

[lockCompanyRequest](../../../server/utils/lockCompanyRequest.ts) rechecks recorded ownership under SQL locks. Shared company scopes and generated model guards are outside the app. A frontend `companyId` field is not evidence of server authorization; inspect the relevant handler and middleware. Do not bypass source request receipts, replace a source transaction with several uncoordinated mutations, or duplicate Finance posting from a component.

Use [PAGES.md](PAGES.md) for exact routes and owned API files. A feature README records static dependency candidates; inspect the executed handler to establish behavior. Representative verification sources: [tests/billing-workflow.test.ts](../../../tests/billing-workflow.test.ts), [tests/billing-error.test.ts](../../../tests/billing-error.test.ts). This documentation review did not run application or database integration tests.
