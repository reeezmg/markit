# Storetools applications

Business documentation mirrors these source apps in [docs/apps](../docs/apps/README.md).
Use the [Storetools App Builder Guide](../docs/apps/APP-BUILDER.md) to build or change an app.
Use [shared features](<../docs/shared/README.md>) for settings, identity, clients/users,
companies, login and registration. "Build a new app" means another internal
Storetools layer by default, not a mobile application or separate deployment.

Each sidebar tab owns a local Nuxt layer. The root `nuxt.config.ts` extends all seven
layers and the existing `auth` layer. They build and deploy together as Storetools;
these directories are not standalone services or independently deployed apps.

| Layer | Owned features |
|---|---|
| [ERP](<erp/README.md>) | Billing, sales, products, distributors, expenses, coupons, after-sales, reports, dashboard, invoice/receipt printing and offline sales |
| [Finance](<finance/README.md>) | Accounts/accountant, investments, loans and bank statements |
| [Payroll](<payroll/README.md>) | Staff, salary, attendance, shifts, holidays, credit bills and staff ledger |
| [CRM](<crm/README.md>) | CRM workspace and the client directory |
| [Storefront](<storefront/README.md>) | The Storetools tab: storefront editor, ecommerce CMS, orders, checkout and storefront AI tools |
| [Connect](<connect/README.md>) | WhatsApp, Instagram and existing social integration endpoints |
| [Rentals](<../docs/apps/rentals/README.md>) | Dress registration, checkout, returns, deposits and performance |

## Inside a layer

```text
apps/<app>/
  nuxt.config.ts                    Layer registration
  pages/                            Existing route entries and metadata
  features/<section>/<page>/         Page-owned components/composables/utils
  features/<section>/shared/         Related screens' shared code
  components/, composables/, utils/  App-level code where needed
  stores/                           App-owned Pinia stores
  server/api/                       Existing HTTP endpoints
  server/features/                  Server implementation helpers
```

Folders preserve URL names: Payroll uses `pages/users/`, Finance uses
`pages/accountant/`, `pages/investments/` and `pages/loans/`. The app directory name
does not add a URL prefix. Do not define a route or API in two layers.

The host retains login/public pages, global settings, the sidebar and user menu,
company scope, shared UI/printing, model hooks, database clients and shared backend
infrastructure. `auth/` retains the session layer. `schema.zmodel` remains the one
database schema source. Layers are ownership boundaries, not security boundaries;
existing server-side role and company checks remain required.

Use explicit imports for dependencies on another app or shared infrastructure.
Do not copy authentication, company scope or posting logic into each app.
`config/app-layer.ts` registers page-wise components, auto-imports and server helper
directories using absolute filesystem paths; the root Tailwind config scans apps.
Keep existing component/export names unique because registration is shared.

The single root `package.json` owns installation, development and builds. Existing
tests remain in `tests/` so cross-app workflows can be checked together. This
organization does not make sidebar visibility an authorization or deployment flag.

## Find and verify a page

Start with [the generated page index](<../docs/ARCH-INDEX.md>) and the matching
page README in the owning app. See [the organization contract](<../docs/architecture/ORGANIZATION.md>).

```sh
npm run docs:pages
npm run docs:pages:check
npm run test:page-organization
npm run test:sidebar-navigation
npm run test:sidebar-navigation:mobile
```

The organization check prepares Nuxt without starting the server or executing API
handlers. It compares resolved routes, route names, nested routing, API methods,
component names and auto-import exports with the preserved contracts, then checks
Vue syntax and local dependencies. It does not write to a database.
