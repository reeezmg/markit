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

## Read before changing writes

[lockCompanyRequest](../../../server/utils/lockCompanyRequest.ts) rechecks recorded ownership under SQL locks. Shared company scopes and generated model guards are outside the app. A frontend `companyId` field is not evidence of server authorization; inspect the relevant handler and middleware. Do not bypass source request receipts, replace a source transaction with several uncoordinated mutations, or duplicate Finance posting from a component.

Use [PAGES.md](PAGES.md) for exact routes and owned API files. A feature README records static dependency candidates; inspect the executed handler to establish behavior. Representative verification sources: [tests/billing-workflow.test.ts](../../../tests/billing-workflow.test.ts), [tests/billing-error.test.ts](../../../tests/billing-error.test.ts). This documentation review did not run application or database integration tests.
