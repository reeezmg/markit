# Storetools internal apps

**Looking for a feature? Start with [Master contents and keyword lookup](<../ARCH-INDEX.md>).** To build or change an app, start with the [Storetools App Builder Guide](APP-BUILDER.md).

Here, **app** means a module inside `storetools/apps/`, built into the Storetools Nuxt host. When a user says **build a new app**, default to a new Storetools app; do not create an Ionic/Capacitor/mobile project or a separately deployed service unless explicitly requested.

| Internal app | Documentation | Source |
|---|---|---|
| ERP | [ERP](erp/README.md) | [apps/erp](../../apps/erp/README.md) |
| Finance | [Finance](finance/README.md) | [apps/finance](../../apps/finance/README.md) |
| Payroll | [Payroll](payroll/README.md) | [apps/payroll](../../apps/payroll/README.md) |
| CRM | [CRM](crm/README.md) | [apps/crm](../../apps/crm/README.md) |
| Storefront (Storetools sidebar tab) | [Storefront](storefront/README.md) | [apps/storefront](../../apps/storefront/README.md) |
| Connect | [Connect](connect/README.md) | [apps/connect](../../apps/connect/README.md) |
| Rentals | [Rentals](rentals/README.md) | [apps/rentals](../../apps/rentals/) |

Shared settings, clients, users, companies, login and registration are indexed separately in [shared features](<../shared/README.md>). Shared entry points may open an app-owned page; they do not duplicate its implementation.

## Find only what you need

1. Select the app above, or shared features for a host concern.
2. Use the app README to choose the group; read `ARCHITECTURE.md` when its source flow or ownership boundaries matter to the task.
3. Open the folder matching the sidebar group, then choose one business topic. Sales, Expense and Coupons are sibling ERP folders; Finance and the other apps follow their own menu groups.
4. Use the app's `PAGES.md` or [shared route inventory](../shared/PAGES.md), then the linked feature README to locate the implementation. Inspect source before editing.

## Add a new internal app

Follow the [Storetools App Builder Guide](APP-BUILDER.md) from the initial workflow through layer and route registration, implementation, branch setup, and verification.

### Register staff access and sidebar settings

Use the [manifest, grants and sidebar checklist](APP-BUILDER.md#4-register-staff-access-and-sidebar-settings).

### Apply required branch data changes

Use the [branch rollout procedure](APP-BUILDER.md#5-apply-required-branch-data-changes) for Sidebar, Staff access, Finance accounts and app mappings.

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

Use the actual menu catalogs in `utils/sidebar-menu.ts` and their imports to maintain sidebar group READMEs. Do not create duplicate folders for flattened plan-specific shortcuts. Keep non-sidebar workflows explicitly labelled and preserve their actual source ownership.
