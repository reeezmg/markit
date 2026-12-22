# Storetools page organization

Use [the master index](../ARCH-INDEX.md) to choose an app or shared feature.
Find a screen in its owning app's `PAGES.md` or [shared routes](../shared/PAGES.md),
then open the linked source-adjacent feature README for its dependency candidates.
The [machine-readable map](../generated/page-map.json) contains the same inventory
for targeted programmatic queries. These inventories are generated; the master
index and business guides are maintained prose. There is no duplicate global
page table.

## Directory contract

Business documentation mirrors internal apps under [docs/apps](<../apps/README.md>).
Each app has a maintained README, `ARCHITECTURE.md` explaining current source flows,
business folders matching its sidebar groups (for example `sales/` and `expense/`), and a generated `PAGES.md` listing its
routes and owned API handlers. [Shared features](<../shared/README.md>) and the generated
[host page/API index](<../shared/PAGES.md>) stay outside app folders. All scoped
indexes are generated and checked by the existing `docs:pages` commands.
"Build a new app" means an internal Storetools Nuxt app unless mobile or a separate
application is explicitly requested.

```text
apps/<app>/nuxt.config.ts               One local Nuxt layer per sidebar tab
apps/<app>/pages/<section>/<page>.vue    Nuxt route entry and page metadata
apps/<app>/features/<section>/<page>/
  README.md                            Generated page-to-files guide
  components/                          Page-owned Vue components
  composables/                         Page-owned reactive logic
  utils/                               Page-owned client/shared functions and types
apps/<app>/features/<section>/shared/   Code used by several pages in that section
apps/<app>/server/api/<existing-url>    Existing HTTP endpoint and routing contract
apps/<app>/server/features/<section>/   Server implementation helpers
apps/<app>/stores/                     App-owned Pinia stores
pages/, features/                      Shared/public/login/settings pages and logic
server/api/, server/features/          Shared host endpoints and settings helpers
components/, composables/, utils/       Cross-feature application infrastructure
server/utils/                          Shared server infrastructure
```

The root config extends `auth/` plus seven layers: `apps/erp`, `apps/finance`,
`apps/payroll`, `apps/crm`, `apps/storefront`, `apps/connect` and `apps/rentals`. Read
[the app ownership guide](<../../apps/README.md>) for their responsibilities.
They build and deploy together, sharing the root package, shell, sessions,
company scope and database infrastructure. Layers are source ownership boundaries;
sidebar visibility does not isolate code, authorize APIs or remove a layer from a build.

Routes retain their filenames within each layer's `pages/`, nested parents,
metadata and URLs. Payroll still serves `/users`; Finance still serves `/accountant`,
`/accounts`, `/investments`, `/loans` and `/statement`. Layer folder names do not
prefix URLs. Public/login/global settings routes remain in the host `pages/`.

The sidebar section keys in `utils/sidebar-navigation.ts` match these layer owners:

| Sidebar tab | Layer | Main route families | Related topic |
|---|---|---|---|
| ERP | `apps/erp/` | `/erp`, `/products`, `/distributor`, `/coupon`, `/after-sales`, `/reports`, `/dashboard`, `/offline`, `/saleshistory`, `/print-design`, `/quote`, `/receipt` | [ERP](<../apps/erp/sales/WORKFLOWS.md>) |
| Finance | `apps/finance/` | `/accountant`, `/accounts`, `/investments`, `/loans`, `/statement` | [Finance / Accounts](<../apps/finance/reference/WORKFLOWS.md>) |
| Payroll | `apps/payroll/` | `/users` and its staff, salary and attendance children | [Payroll / staff](<../apps/payroll/README.md>) |
| CRM | `apps/crm/` | `/crm`, `/client` | [CRM](<../apps/crm/README.md>) |
| Storetools (`storefront` key) | `apps/storefront/` | `/storefront`, `/ecommerce-cms`, `/ai`, `/order`, `/checkout`, `/cleanup` | [Ecommerce CMS](<../apps/storefront/README.md>) |
| Connect | `apps/connect/` | `/connect` | [WhatsApp](<../apps/connect/whatsapp-business/WHATSAPP.md>), [Instagram](<../apps/connect/instagram/INSTAGRAM.md>) |
| Rentals | `apps/rentals/` | `/rentals` | [Rentals](<../apps/rentals/README.md>) |

These are source ownership groups. Shared navigation can link into another app:
the user dropdown opens the CRM-owned `/client` page and Payroll-owned `/users`.
User performance report pages remain in ERP's Reports tree. Preserve those
cross-app relationships instead of duplicating a page under another layer.

Parent components such as `apps/erp/pages/erp.vue` are section shells; their guides
live under `apps/erp/features/erp/shell/`. An index screen has a distinct guide,
for example `apps/erp/features/products/index/README.md`.

Feature directories can be nested to follow the existing page tree. Code serving
several screens belongs in a shared directory rather than being duplicated. Some
features have both individual page folders and a shared implementation folder.
Server helpers stay in each layer's server tree so client auto-import scanning
does not register server-only code. Shared endpoints and infrastructure remain in
the root server tree; app-owned endpoints/helpers live in that app's server tree.

## Auto-imports and imports

The root `nuxt.config.ts` scans shared feature components. Each app uses
`config/app-layer.ts` to register its feature `components/` directories with `pathPrefix:false`.
Component filenames carry their established global names, such as
`ReportsStandardDailyReport.vue` and `SettingsSidebarPreferences.vue`. Existing component
tags therefore retain their names after moving folders. Give new globally
registered components unique descriptive filenames.

The layer helper uses absolute directory paths for app stores, feature composables,
feature utilities and server helpers. Nuxt supplies the layers' conventional pages,
components, composables, utilities and API directories. The host keeps its shared
registrations. `tailwind.config.ts` scans `features/` and `apps/` so moved components
retain their generated styles. Explicit imports reference the actual app or shared
source location. Component/export names remain globally shared: do not introduce
collisions or duplicate routes between layers. Generated Nuxt files are never edited.

The root `package.json` owns dependencies, development, testing and builds. Each
layer's `nuxt.config.ts` calls `appLayer(import.meta.url)`; a separate package or
development server is not required for a tab. Run Storetools from the root with
`npm run dev`. The existing `auth/` layer supplies sessions for all apps.

For explicit imports, use the actual host path, for example
`~/apps/payroll/features/users/index/utils/email`, or a relative import between
source files. App folder names do not make `~/features/...` app-local. Use shared
company/auth/database helpers through their existing paths and keep server-only
dependencies in the owning app's `server/` tree.

## Finding a page's files

Each page guide lists its route entry, parent shells, direct dependencies, frontend
dependency closure, static API URL references, candidate API handler files, and
those handlers' server dependencies. A shared feature/server guide links back to
the pages with static dependency paths to its sources.

The inventory scans the host, auth and each configured local app directory and
records each page's `app` ownership. Page IDs remain stable across source moves.
It reads imports, external Vue block references (including shared stylesheets),
app component tags, exported auto-import identifiers,
and literal/template API URL references. Shared dependencies can contain requests
that a particular screen never invokes. Dynamic URL construction, runtime component
selection, generated model hooks, and service dispatch need source inspection.
Candidate API handlers are a navigation aid, not runtime coverage, request/response
documentation, or API access permissions. API methods in the JSON describe
filename-based routing; a handler can impose additional method checks internally.

Page dependency lists start at the route component; they do not automatically add
the entire layout/plugin graph. A shared guide showing zero page users does not
prove a module is unused. Inspect layouts and plugins separately when tracing
shared application infrastructure.

## Keeping the map current

For a page or endpoint change:

1. Choose the app in `docs/ARCH-INDEX.md`, then find the route in that app's `PAGES.md` or `docs/shared/PAGES.md`.
2. Keep the Nuxt route and metadata in that app's `pages/` tree. Put the page's
   components, composables and utilities in the matching `features/` folder.
3. Put HTTP handlers in the app's `server/api/` and implementation helpers in its
   `server/features/`. Preserve existing endpoint paths when moving files.
4. Reuse host infrastructure and existing cross-app dependencies. Keep globally
   registered component/export names unique and update explicit imports after moves.
5. Regenerate the guides and run the checks below. Update the owning business
   topic when behavior changes; never hand-edit generated Nuxt metadata.

```powershell
npm run docs:pages
npm run docs:pages:check
npm run test:page-organization
```

After adding or moving a route, component, composable, utility, or API dependency,
regenerate the inventory. Update the owning architecture topic when its maintained
contract or source references change. Keep business explanations in those topic
files; the generated page guides record source relationships.

The organization test prepares isolated Nuxt metadata without running a server or
an API handler. `scripts/prepare-app-organization.mjs` captures Nuxt's resolved
page routes and Nitro's scanned API registrations. The test compares URLs, nested
routes, names, serialized metadata and API methods against
`tests/fixtures/app-layer-routing.json`, captured before the layer migration.
It also checks source page metadata, component names, client auto-imports, Vue
syntax, external Vue block files and local dependencies. The API URL/method inventory
is checked against Nitro, including JavaScript and catch-all handlers.
Source paths may gain `apps/<app>/`; the logical
route/name/export contracts must remain the same. It uses no database-writing fixtures.
`tests/fixtures/page-organization-contract.json` records the public surface captured
before the reorganization. New routes and components are allowed; intentional
changes to an existing route's metadata or registered names require reviewing that
fixture alongside the change.

These checks do not produce a production bundle or exercise authenticated business
workflows against live data. Treat bundle building and feature behavior validation
as separate checks when those are required by a change.

This organization introduces no schema changes, database migrations, or deployment
actions. The abandoned local-first composables have since been removed; their
three auto-import exports were removed from the preservation fixture as well.
