# ERP

This Nuxt layer owns billing/sales, products, distributors, expenses, coupons,
after-sales, reports, dashboard, offline sales and invoice/receipt routes.

- Route entries: `pages/`; existing URLs remain unchanged.
- Page UI and logic: `features/`; each page has a generated file guide.
- API handlers: `server/api/`; implementation helpers: `server/features/`.
- App state: `stores/`.
- Shared printing and company/auth infrastructure remain in the host.
- Reports can consume Payroll/Finance data through existing shared contracts.

Read [the app contract](<../README.md>) and [the page index](<../../docs/ARCH-INDEX.md>).

## Business documentation

Start with [the erp documentation](../../docs/apps/erp/README.md) and [its source flow](../../docs/apps/erp/ARCHITECTURE.md), then choose one task guide. The generated page index locates files; it does not explain all business rules or authorization.
