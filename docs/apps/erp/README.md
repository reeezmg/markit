# ERP

Operational sales, product/stock, purchasing, expenses, after-sales and reporting. It owns the source documents that other apps consume.

For another app or an ambiguous feature, use [the app contents and keyword index](<../../ARCH-INDEX.md>).

## Browse like the sidebar

| Sidebar group | Documentation folder | Pages |
|---|---|---|
| Sales | [sales/](<sales/README.md>) | Quotes, Billing, Sales, Credit, Sales order, Recurring invoices, Retainer invoices, Payments received |
| Party | [party/](<party/README.md>) | Combined party directory and type-specific creation |
| Expense | [expense/](<expense/README.md>) | Daily Expense, Recurring Expense |
| After-sales | [after-sales/](<after-sales/README.md>) | Service workspace, Service items, Maintenance plans, Warranty plans, Guarantee plans |
| Reports | [reports/](<reports/README.md>) | Daily, Summary, Profit, Accounts, GST, Online, Users |
| Products | [products/](<products/README.md>) | All Products, Categories, Brands, Collections, Boxes, Stocks, Stock transfers |
| Distributor | [distributor/](<distributor/README.md>) | All Distributor, Purchase Order, Purchase Return, Payments |
| Coupons | [coupons/](<coupons/README.md>) | Coupons |
| Settings | [App settings](../../../apps/erp/pages/erp/settings.vue) | Billing, products, workflows, printer, numbering and sales preferences |

The table follows the full admin menu with invoicing, after-sales and staff tracking enabled. Visibility varies with plan, role, workflow, head-office capability and saved preferences. Simplified-menu differences are documented below. All apps here are internal Nuxt layers, not mobile apps or separate deployments.

## Simplified free/lite menu

- [Offline stock adjustment](offline/README.md) and [Online sales](online/README.md) have their own workflow guides.
- Flat Categories, Brands, Collections, Boxes, Stocks and Stock transfers shortcuts use the [Products](products/README.md) documentation.
- Pickup, Failed deliveries, Returns, Exchange and Requests shortcuts reuse [Storefront Orders](../storefront/orders/README.md); the simplified menu does not make ERP their implementation owner.

## Start a change

1. Open the matching sidebar folder above.
2. Read the relevant topic and [the app request flow](ARCHITECTURE.md).
3. Follow the actual source entry and its handler. [PAGES.md](PAGES.md) is the generated route/API inventory, not a permission or runtime contract.

- [Technical, cross-group and historical references](reference/README.md)

## Ownership and maintenance

The labels and routes come from [buildSidebarMenu](../../../utils/sidebar-menu.ts); nested Sales and Finance links come from its imported catalogs. Keep folder names and this table aligned when navigation changes. Shared identity, companies, clients, login and settings remain under [shared features](<../../shared/README.md>). Sidebar shortcuts do not transfer implementation ownership.

Detailed guides retain prior operational history; dated migration or adoption notes do not authorize another run. Verify behavior against current code before editing.
