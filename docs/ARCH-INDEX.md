# Storetools documentation — master index

**Start here.** Find the app, shared feature or technical topic below, read only its matching guide, then verify the implementation. This is the single master contents and keyword index for `storetools/docs/`.

An **app** means an internal Nuxt module under `storetools/apps/`, not a mobile app or separate deployment. “Build a new app” defaults to that location. [The repository index](../../docs/ARCH-INDEX.md) covers separate Builder, ecommerce API, marketplace mobile, delivery mobile and Express projects.

## Choose a reading path

- Building or changing an internal app: follow the [Storetools App Builder Guide](apps/APP-BUILDER.md) for skills, implementation, branch setup and completion checks.
- Business feature: app/group below → one detailed topic → actual page, feature and selected handler.
- Shared login, identity, company or settings: choose a shared topic below.
- Known URL or source filename: use the owning app's `PAGES.md` or [shared routes](shared/PAGES.md).
- Unknown app owner: search the scoped route inventories with `rg -n --glob PAGES.md '<URL>' docs/apps docs/shared` from Storetools. Inspect the generated feature guide only for the selected page.
- Need request flow or boundaries: use the app's `ARCHITECTURE.md`; do not load every architecture guide.
- Designing or changing a table, filter, preference drawer, form, UI control or endpoint: choose the relevant [implementation standard](standards/README.md).

## App purposes

| App | Responsibility | Local contents |
|---|---|---|
| ERP | Operational sales, POS, expenses, products/stock, purchasing, after-sales and business reports | [ERP](apps/erp/README.md) |
| Rentals | Dress barcodes, checkouts and returns, deposits, and profitability | [Rentals](apps/rentals/README.md) |
| Finance | Native accounting, money/journals, controls, assets, investments, loans and statements | [Finance](apps/finance/README.md) |
| Payroll | Staff, salary, credit/ledgers, attendance, holidays and shifts | [Payroll](apps/payroll/README.md) |
| CRM | Existing clients/leads, opportunities, pipelines, activities and follow-ups | [CRM](apps/crm/README.md) |
| Storefront / Storetools tab | Seller storefront editor, ecommerce content/customer operations, orders, payments and shipping settings | [Storefront](apps/storefront/README.md) |
| Connect | Company WhatsApp and Instagram connections and messaging workspaces | [Connect](apps/connect/README.md) |

## Contents by app and sidebar group

### ERP

[ERP overview](<apps/erp/README.md>) · [Request flow](<apps/erp/ARCHITECTURE.md>)

| Chapter | Find these topics here |
|---|---|
| [Sales](<apps/erp/sales/README.md>) | POS, billing, drafts, quotes, sales orders, invoices, customer credit, receipts, payments received, sales settings |
| [Party](<apps/erp/party/README.md>) | Branch directory and creation for clients, users, distributors and other contacts |
| [Expense](<apps/erp/expense/README.md>) | Daily expense, recurring expense, expense sources |
| [After-sales](<apps/erp/after-sales/README.md>) | Service workspace, service items, maintenance, warranty, guarantee |
| [Reports](<apps/erp/reports/README.md>) | Daily, summary, profit, accounts, GST, online and staff reports |
| [Products](<apps/erp/products/README.md>) | Product catalog, variants, categories, brands, collections, boxes, stock, [Stock Adjustment](<apps/erp/products/PRODUCTS.md#stock-adjustment-productsstock-adjustment>), stock transfers, bulk discounts |
| [Distributor](<apps/erp/distributor/README.md>) | Suppliers, purchase orders, purchase returns, supplier payments |
| [Coupons](<apps/erp/coupons/README.md>) | Coupon configuration, eligibility and use at billing |

Other plan-specific workflows: [Offline billing](<apps/erp/offline/README.md>), [Online sales](<apps/erp/online/README.md>). Flattened menu shortcuts reuse their owning group's guide.

### Finance

[Finance overview](<apps/finance/README.md>) · [Request flow](<apps/finance/ARCHITECTURE.md>)

| Chapter | Find these topics here |
|---|---|
| [Accounts](<apps/finance/accounts/README.md>) | Chart of accounts, account details, sub-accounts, receive/pay money, transactions, transfers, opening balances, ecommerce accounting |
| [Party accounts](<apps/finance/party-accounts/README.md>) | Party statements |
| [Journals](<apps/finance/journals/README.md>) | Manual, template, recurring and reversing journals, journal credits, year-end adjustments, posting controls |
| [Planning and controls](<apps/finance/planning-and-controls/README.md>) | Year-end closing, budgets, actuals, transaction locks, currency adjustments |
| [Fixed assets](<apps/finance/fixed-assets/README.md>) | Asset categories, depreciation, disposal |
| [Setup](<apps/finance/setup/README.md>) | Contacts, projects, client engagements, accounting preferences |
| [Investments](<apps/finance/investments/README.md>) | Investors, capital, ownership, shares, profit allocation and payouts |
| [Loans](<apps/finance/loans/README.md>) | Loan accounts, repayments, settings, earlier history |

Other workflows: [Bank statement upload/classification/execution](<apps/finance/statements/README.md>). [Legacy Accounts](<apps/finance/reference/legacy-accounts.md>) describes historical account views; native Accountant writes have a different contract.

### Payroll

[Payroll overview](<apps/payroll/README.md>) · [Request flow](<apps/payroll/ARCHITECTURE.md>)

| Chapter | Find these topics here |
|---|---|
| [Staff](<apps/payroll/staff/README.md>) | Staff list, employee management and staff company scope |
| [Payroll](<apps/payroll/payroll/README.md>) | Salary, payroll runs, adjustments, final settlement, Credit Bills, User Ledger |
| [Attendance & shifts](<apps/payroll/attendance-and-shifts/README.md>) | Attendance, holidays, shifts and assignment |

### CRM

[CRM overview](<apps/crm/README.md>) · [Request flow](<apps/crm/ARCHITECTURE.md>)

| Chapter | Find these topics here |
|---|---|
| [Overview](<apps/crm/overview/README.md>) | CRM navigation, overview cards and workspace entry points |
| [Clients / leads](<apps/crm/clients-and-leads/README.md>) | Client directory, CRM profiles, qualification, owner, source and client context |
| [Deals and pipeline](<apps/crm/deals-and-pipeline/README.md>) | Opportunities, stages, outcomes and sales document links |
| [Sales funnel](<apps/crm/sales-funnel/README.md>) | Funnel views and stage progression |
| [Tasks and activities](<apps/crm/tasks-and-activities/README.md>) | Tasks, calls, meetings, follow-ups and activity history |
| [Calendar](<apps/crm/calendar/README.md>) | Dated activity views |
| [Segments](<apps/crm/segments/README.md>) | Saved client filters and segmentation |
| [Reports](<apps/crm/reports/README.md>) | Forecast, conversion and CRM reporting |
| [CRM settings](<apps/crm/crm-settings/README.md>) | Pipelines, sources, tags, custom fields, scoring and follow-up configuration |

### Storefront — labelled Storetools in the sidebar

[Storefront overview](<apps/storefront/README.md>) · [Request flow](<apps/storefront/ARCHITECTURE.md>)

| Chapter | Find these topics here |
|---|---|
| [Storefront Editor](<apps/storefront/storefront-editor/README.md>) | Customer storefront editing, source/design state, editor agent runtime |
| [Content](<apps/storefront/content/README.md>) | FAQ, blogs, gallery, policies |
| [Customer](<apps/storefront/customer/README.md>) | Customers, marketing, messages, feedback and product reviews |
| [Commerce](<apps/storefront/commerce/README.md>) | Customer payment gateway and shipping integrations |
| [Orders](<apps/storefront/orders/README.md>) | Ecommerce orders, pickup, failed deliveries/NDR, requests, returns and exchanges |
| [AI](<apps/storefront/ai/README.md>) | Markit Bots preview, provider/model configuration, keys, usage and cost pages |
| [Settings](<apps/storefront/settings/README.md>) | Delivery options and order request policies |

### Connect

[Connect overview](<apps/connect/README.md>) · [Request flow](<apps/connect/ARCHITECTURE.md>)

| Chapter | Find these topics here |
|---|---|
| [WhatsApp Business](<apps/connect/whatsapp-business/README.md>) | Company connection, messaging workspace, notification behavior and [usage logs](apps/connect/whatsapp-business/WHATSAPP.md#usage-logs) |
| [Instagram](<apps/connect/instagram/README.md>) | Connection, conversations, replies and channel setup |

## Similar names: choose the right owner

| If the request says… | Start here |
|---|---|
| Login, registration, password, account identity | [Shared authentication](<shared/auth/PAGES.md>) |
| User identity versus employee salary | [Shared users](<shared/identity/USERS.md>) for identity; [Payroll](<apps/payroll/README.md>) for employee operations |
| Client directory versus CRM pipeline | [Shared clients](<shared/identity/CLIENTS.md>) for entry points; [CRM clients](<apps/crm/clients-and-leads/README.md>) for the owned directory/profile |
| Company, branch, common settings | [Shared features](<shared/README.md>) |
| Customer credit in `/erp/accounts` | [ERP Sales](<apps/erp/sales/README.md>) |
| Chart, money, journals in `/accountant/*` | [Finance](<apps/finance/README.md>) |
| POS receipts versus ecommerce shipments | [ERP Sales](<apps/erp/sales/README.md>) for receipts; [Storefront Orders](<apps/storefront/orders/README.md>) for ecommerce fulfilment |
| Company staff reports versus CRM reports | [ERP Reports](<apps/erp/reports/README.md>) versus [CRM Reports](<apps/crm/reports/README.md>) |
| Dress rentals, due dates, refunds and rental revenue | [Rentals workflow](apps/rentals/workflow/RENTALS.md) |
| Whole-company Builder agent versus storefront editor agent | [Builder architecture](<../../builder/docs/ARCHITECTURE.md>) versus [Storefront Editor](<apps/storefront/storefront-editor/README.md>) |
| Database models or posting-function changes | [Schema guide](<database/SCHEMA.md>); schema authority and separate application authorization still apply |


## Shared features

Shared behavior stays outside app business folders. A sidebar shortcut does not transfer source ownership. [Shared overview](shared/README.md).

| Need / keywords | Read |
|---|---|
| Login, register, recovery, OTP, public authentication forms | [Auth pages](shared/auth/PAGES.md) |
| Sessions, seller/client cookies, auth APIs, middleware and login company | [Authentication](shared/auth/AUTH.md) |
| Account identity, user membership; distinguish employee operations | [Users](shared/identity/USERS.md); Payroll owns staff operations |
| Shared client entry point and directory ownership | [Clients](shared/identity/CLIENTS.md); CRM owns the directory/profile |
| Companies, head office, branch, switching, company authorization | [Companies](shared/companies/COMPANIES.md) |
| Profile, store, product, printer, numbering, preferences and settings forms | [Settings](shared/settings/SETTINGS.md) |
| Notifications and notification center | [Notifications](shared/notifications/NOTIFICATIONS.md) |
| Shared AI chat, MCP tools, voice/image/media and chat persistence | [AI chat](shared/ai/CHAT.md); bank statement processing belongs to Finance |
| Public/marketing pages and external storefront boundary | [Public pages](shared/public/PAGES.md) |

## Architecture and shared technical contracts

| Need / keywords | Read |
|---|---|
| Source ownership, Nuxt layers, route/component placement, source-map limits | [Organization](architecture/ORGANIZATION.md), [source app contract](../apps/README.md) |
| Enums, layouts, hooks, database access conventions | [Patterns](architecture/PATTERNS.md) |
| Route shells, redirects, parent pages and navigation | [Navigation](architecture/NAVIGATION.md) |
| Sidebar groups, role/plan gates, saved visibility and menu settings | [Sidebar](architecture/SIDEBAR.md) |
| Shared Vue components, printing and shared presentation | [Components](architecture/COMPONENTS.md) |
| Shared composables, API clients, printing, storage and utility functions | [Composables](architecture/COMPOSABLES.md) |
| Plugins, middleware, stores, services, types and runtime utilities | [Internals](architecture/INTERNALS.md) |
| Shared Nuxt endpoints and server helper contracts | [API](architecture/API.md); app-owned endpoints are documented under their app |
| Historical shared bugs and fixes | [Issue history](architecture/KNOWN-ISSUES.md); app issues stay under each app's `reference/` |

## Database

`schema.zmodel` is authoritative. Reading documentation or generating local files does not authorize schema application.

| Need | Read |
|---|---|
| Business meaning, relations and schema/posting contracts | [Schema](database/SCHEMA.md) |
| Main records and their lifecycles | [Workflows](database/WORKFLOWS.md) |
| Catalog generation and maintenance | [Database guide](database/README.md) |
| Human-readable generated model/field catalog | [DB-CATALOG.md](database/DB-CATALOG.md) |
| Selected machine-readable model/field metadata | [dbMeta.json](database/dbMeta.json) |
| Editable table/field explanations | [dbExplanations.json](database/dbExplanations.json) |

## Route and dependency inventories

There is no second global page list. Each route is listed under its source owner:

| Owner | Generated inventory |
|---|---|
| Shared host and authentication | [Shared pages/API handlers](shared/PAGES.md) |
| ERP | [ERP pages/API handlers](apps/erp/PAGES.md) |
| Rentals | [Rentals pages/API handlers](apps/rentals/PAGES.md) |
| Finance | [Finance pages/API handlers](apps/finance/PAGES.md) |
| Payroll | [Payroll pages/API handlers](apps/payroll/PAGES.md) |
| CRM | [CRM pages/API handlers](apps/crm/PAGES.md) |
| Storefront | [Storefront pages/API handlers](apps/storefront/PAGES.md) |
| Connect | [Connect pages/API handlers](apps/connect/PAGES.md) |
| Machine-readable dependencies and ownership | [generated/page-map.json](generated/page-map.json) |

Generated source-adjacent feature READMEs explain the selected page's dependency candidates. Static references do not prove execution, authorization, request schemas or complete operation coverage. Query the needed entry instead of loading the full JSON map.

## Maintain this structure

[README.md](README.md) explains generation and checks. [App organization](apps/README.md) explains internal-app terminology and adding an app. Keep business rules in one owning topic and update local contents plus this master when destinations change. App-wide supporting references live under `apps/<app>/reference/`; cross-app technical contracts live under `architecture/`. Do not add forwarding files or another master index.
