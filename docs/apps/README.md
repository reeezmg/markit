# Storetools internal apps

**Looking for a feature? Start with [Master contents and keyword lookup](<../ARCH-INDEX.md>).** This README explains app terminology, organization and maintenance.

Here, **app** means a module inside `storetools/apps/`, built into the Storetools Nuxt host. When a user says **build a new app**, default to a new Storetools app; do not create an Ionic/Capacitor/mobile project or a separately deployed service unless explicitly requested.

| Internal app | Documentation | Source |
|---|---|---|
| ERP | [ERP](erp/README.md) | [apps/erp](../../apps/erp/README.md) |
| Finance | [Finance](finance/README.md) | [apps/finance](../../apps/finance/README.md) |
| Payroll | [Payroll](payroll/README.md) | [apps/payroll](../../apps/payroll/README.md) |
| CRM | [CRM](crm/README.md) | [apps/crm](../../apps/crm/README.md) |
| Storefront (Storetools sidebar tab) | [Storefront](storefront/README.md) | [apps/storefront](../../apps/storefront/README.md) |
| Connect | [Connect](connect/README.md) | [apps/connect](../../apps/connect/README.md) |

Shared settings, clients, users, companies, login and registration are indexed separately in [shared features](<../shared/README.md>). Shared entry points may open an app-owned page; they do not duplicate its implementation.

## Find only what you need

1. Select the app above, or shared features for a host concern.
2. Use the app README to choose the group; read `ARCHITECTURE.md` when its source flow or ownership boundaries matter to the task.
3. Open the folder matching the sidebar group, then choose one business topic. Sales, Expense and Coupons are sibling ERP folders; Finance and the other apps follow their own menu groups.
4. Use the app's `PAGES.md` or [shared route inventory](../shared/PAGES.md), then the linked feature README to locate the implementation. Inspect source before editing.

## Add a new internal app

Each app README links its generated `PAGES.md` for that app's routes and owned API handlers. The [shared page/API index](<../shared/PAGES.md>) covers host routes and shared/authentication handlers. `npm run docs:pages` regenerates all of these from the same source inventory; `npm run docs:pages:check` detects stale indexes. Keep business topics in the app folder and generated dependency details in the linked feature guides.

Use the existing [layer contract](../../apps/README.md) and [organization guide](<../architecture/ORGANIZATION.md>): place source in `storetools/apps/<app>/`, register its local Nuxt layer in the host config, and add navigation using the existing shared sidebar contracts. Reuse shared identity, company scope and server authorization. Layer registration alone does not grant access or make the app visible in the sidebar.

Add `storetools/docs/apps/<app>/README.md` and relevant topic files, link them here and in the master index, and maintain generated page guides when source relationships change. Do not create a separate package, mobile shell, authentication system or database merely because the feature is called an app.

## Distinguish other projects

`marketplace/` and `delivery/` at repository root are separate mobile applications, explicitly identified as **marketplace mobile** and **delivery mobile**. Their docs stay in repository-level `docs/`. `builder/` is a separate platform. A customer storefront and `ecommerce-api/` are separate applications, not internal Storetools layers. The word app alone does not select any of these projects.

## Maintain the reading paths

Update an app's `ARCHITECTURE.md` when its entry points, request flow or ownership changes. Update the focused business topic when behavior changes, and keep its task link in the app README or workflow overview. Cite the implementation that supports a claim. Keep dated deployment/adoption history clearly separated from current behavior. Regenerate `PAGES.md` and feature source inventories when source relationships change; do not replace maintained explanations with generated dependency lists.

## Folder layout follows navigation

```text
apps/erp/
  sales/                 Quotes, Billing, Sales, Credit, invoices and receipts
  expense/               Daily Expense and Recurring Expense
  after-sales/
  reports/
  products/
  distributor/
  coupons/
  reference/             Cross-group API, components, internals and history
  README.md              Sidebar-ordered directory
  ARCHITECTURE.md         App request flow and boundaries
  PAGES.md                Generated source inventory
```

Each sidebar group in all six apps has a README listing its current screen labels, URLs, source entries and detailed guides. Use the actual menu catalogs in `utils/sidebar-menu.ts` and their imports to maintain this structure. Do not create duplicate folders for flattened plan-specific shortcuts. Keep non-sidebar workflows explicitly labelled and preserve their actual source ownership.
