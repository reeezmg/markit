Storetools internal app documentation. Source paths in backticks are relative to `storetools/`, unless stated otherwise. Start with [this app guide](<../README.md>); shared identity, company scope and settings are in [shared features](<../../../shared/README.md>).

# Ecommerce CMS pages

These are seller-facing Storetools pages under `apps/storefront/pages/ecommerce-cms/`. They manage content, customers, integrations and campaigns for a company's customer storefront; they are not the public storefront pages. The page files below are the source of truth for what the UI currently exposes.

The FAQ/blog/feedback, contact-message, gallery and review helpers check required table availability through `server/utils/schemaReadiness.ts`. These checks use SELECT only, cache successful readiness and retry after failure; missing tables return 503 with `DATABASE_SETUP_REQUIRED`. Opening a CMS page does not create tables/indexes, alter contact columns or rewrite legacy gallery rows. Gallery reads still normalize legacy `YOUTUBE` media to `VIDEO`. Database structure belongs in `schema.zmodel`; these helpers do not provision it.

