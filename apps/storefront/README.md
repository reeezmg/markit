# Storefront / Storetools tab

This Nuxt layer owns the storefront editor, ecommerce CMS, ecommerce order
operations, checkout, cleanup and storefront AI pages. The visible sidebar label
remains Storetools; `storefront` is its internal section and folder name.

- Route entries: `pages/`; page-owned UI/logic: `features/`.
- App state: `stores/`.
- API handlers: `server/api/`; implementation helpers: `server/features/`.
- Existing shipping and storefront deployment webhooks remain at their original URLs.
- Cross-domain shipping infrastructure, shared AI chat and public marketing pages
  remain in the host.
- Customer-facing ecommerce API ownership is unchanged by this source reorganization.

Read [the app contract](<../README.md>) and [the ecommerce CMS topic](<../../docs/apps/storefront/README.md>).

## Business documentation

Start with [the storefront documentation](../../docs/apps/storefront/README.md) and [its source flow](../../docs/apps/storefront/ARCHITECTURE.md), then choose one task guide. The generated page index locates files; it does not explain all business rules or authorization.
