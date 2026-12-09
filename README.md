![nuxt-ui-dashboard-social-card](https://github.com/nuxt-ui-pro/dashboard/assets/739984/f785284b-7db2-4732-af0e-2cb3c0bd7ca2)

# Nuxt UI Pro - Dashboard template

Start with the [internal app documentation](<docs/apps/README.md>) or
[shared settings, users, clients, companies and authentication](<docs/shared/README.md>).
"Build a new app" defaults to a module inside Storetools, not a mobile app.

Storetools source navigation: [page-to-files index](<docs/ARCH-INDEX.md>) and
[page/feature organization](<docs/architecture/ORGANIZATION.md>). Regenerate the source
map with `npm run docs:pages` and verify it with `npm run docs:pages:check`.

Sidebar applications are maintained as local Nuxt layers in [`apps/`](<apps/README.md>):
ERP, Finance, Payroll, CRM, Storefront (the Storetools tab), and Connect. They share
one host, login/session, company scope, database infrastructure and deployment.

[![Nuxt UI Pro](https://img.shields.io/badge/Made%20with-Nuxt%20UI%20Pro-00DC82?logo=nuxt.js&labelColor=020420)](https://ui.nuxt.com/pro)

-   [Live demo](https://dashboard-template.nuxt.dev/)
-   [Play on Stackblitz](https://stackblitz.com/github/nuxt-ui-pro/dashboard)
-   [Documentation](https://ui.nuxt.com/pro/getting-started)

## Quick Start

```bash [Terminal]
npx nuxi init -t github:nuxt-ui-pro/dashboard
```

## Setup

Make sure to install the dependencies:

```bash
# npm
npm install

# pnpm
pnpm install

# yarn
yarn install

# bun
bun install
```

## Development Server

Set `DATABASE_URL` in the local `.env` and the project's Vercel environment settings.
It is the only PostgreSQL connection variable used by the app, Prisma/ZenStack and
maintenance scripts.

Seller shipping runs in the same Nuxt server through `apps/storefront/server/api/ecommerce-cms/shipping/`
and `server/utils/shipping/`. No separate Python shipping deployment or
`SHIPPING_SERVICE_URL` is required. Carrier credentials remain company-scoped in
shipping preferences. Verified carrier webhooks use `CUSTOM_API_URL` and
`CUSTOM_API_SERVICE_TOKEN` to reach the customer ecommerce event intake.
See [shipping implementation and tests](<server/utils/shipping/README.md>).

Start the development server on `http://localhost:3000`:

```bash
# npm
npm run dev

# pnpm
pnpm run dev

# yarn
yarn dev

# bun
bun run dev
```

## Production

Build the application for production:

```bash
# npm
npm run build

# pnpm
pnpm run build

# yarn
yarn build

# bun
bun run build
```

Locally preview production build:

```bash
# npm
npm run preview

# pnpm
pnpm run preview

# yarn
yarn preview

# bun
bun run preview
```

Check out the [deployment documentation](https://nuxt.com/docs/getting-started/deployment) for more information.

## Renovate integration

Install [Renovate GitHub app](https://github.com/apps/renovate/installations/select_target) on your repository and you are good to go.

## Project documentation

- [Ecommerce CMS and payment settings](<docs/apps/storefront/README.md>).
- [Storefront editor runtime](<docs/apps/storefront/storefront-editor/RUNTIME.md>) and
  [customer storefront architecture](<docs/apps/storefront/reference/CUSTOMER-STOREFRONT.md>).


## After-sales service

Reusable warranty, guarantee and maintenance configurations and the staff service
workspace are documented in [ARCH-after-sales.md](<docs/apps/erp/after-sales/AFTER-SALES.md>). Run
`npm run test:after-sales` for focused type, service and browser checks. The prepared
`20261030150000_after_sales` and `20261030170000_service_items` migrations are not automatically applied; installing them
requires separate explicit authorization. Existing sales remain operational before
installation, while after-sales screens report that installation is required.
Service items manages reusable labour/other charges and repair products through the
shared product forms. Completed services support explicit invoices, including zero
totals, with mixed charge and product lines and normal invoice printing/sharing.
