# ERP sales workflows

Start with [ERP architecture](<../ARCHITECTURE.md>) for the actual billing request flow. This guide separates operational sales work from native accounting and customer ecommerce fulfilment.

| Work | Detailed guide |
|---|---|
| Sales navigation and shared workflow context | [Sales overview](<sales-overview.md>) |
| POS, draft state, pay-now/invoice entry and bill creation | [Billing](<billing.md>) |
| Existing sale details and bill editing | [Sales](<sales.md>) |
| Quotes | [Quotes](<quotes.md>) |
| Sales orders | [Sales orders](<sales-orders.md>) |
| Recurring invoices and retainer advances | [Invoicing](<invoicing.md>) |
| Daily/recurring expenses and expense parties | [Expenses](<../expense/expenses.md>) |
| Deferred customer credit and the Accountant connection | [Customer credit](<customer-credit.md>) |
| Source-document posting relationship | [Accounting boundary](<accounting-boundary.md>) |
| Online sales bill interfaces | [Online sales](<../online/ONLINE.md>) |
| Bulk discounts | [Discounts](<../products/discounts.md>) |
| Receipt rendering, sharing and history snapshots | [Receipts](<receipts.md>) |

`/erp/accounts` belongs to ERP's customer credit workflow. `/accounts` and `/accountant` belong to Finance. The same word "account" does not make these interchangeable. Financial archive reads and new native postings have different rules; see [Finance architecture](<../../finance/ARCHITECTURE.md>).

Choose the feature above, open its route, follow the relevant feature composable/component, then inspect the actual handler and source service. Use [PAGES.md](<../PAGES.md>) only when the route or endpoint location is unknown. Do not load the whole API reference for a one-page change.
