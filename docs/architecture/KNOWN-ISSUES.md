# Shared issue history

These notes were retained from the former master index. They are historical observations, not a fresh audit or proof of current behavior. Check the cited source before treating an issue as unresolved.

## Shared issue references

App-specific issue records are maintained with their apps:

- [Finance KNOWN-ISSUES.md](<../apps/finance/reference/KNOWN-ISSUES.md>)
- [ERP known issues](<../apps/erp/reference/KNOWN-ISSUES.md>)
- [Storefront KNOWN-ISSUES.md](<../apps/storefront/reference/KNOWN-ISSUES.md>)
- [Payroll KNOWN-ISSUES.md](<../apps/payroll/reference/KNOWN-ISSUES.md>)
- [Connect KNOWN-ISSUES.md](<../apps/connect/reference/KNOWN-ISSUES.md>)
- [CRM known issues](<../apps/crm/reference/KNOWN-ISSUES.md>)

Legacy issues for separate mobile/Express projects are preserved in [repository project references](<../../../docs/ARCH-legacy-cross-project-issues.md>).

## Shared issue details

| Location | Bug |
|---|---|
| `composables/useCompanyScope.ts`, `useSelectedAccounts.ts`, `server/utils/companyRequestScope.ts` | **FIXED (2026-10-21):** active-company pages/requests could retain old cookie settings after another authorized admin edited that branch. Contexts now load current database settings without changing the login company, and account-default reads use that page context. |
| `pages/settings/numbering.vue`, `pages/settings/printer.vue` | **FIXED** — prefix/label saves showed success and changed sessions before persistence; now await mutation/session, retain loading and guard duplicate saves. |
| `nuxt.config.ts` | **FIXED** — prefetch-preservation module added `vue: []` in development, activating an empty Nuxt tree-shaking regex and causing Vite zero-length overwrite errors; now filters only an existing list. |
| `server/utils/account-ledger.ts`, legacy bank create/edit | **Resolved for runtime:** old source writers disconnected; archive GETs perform no schema DDL. |
| `storetools/server/api/applyPromoCode.post.ts` | Calls `prisma.promoCode` but model is `Coupon` — runtime error |
| `server/` `authMiddleware.js` | `console.log("JWT verification error:", err)` fires on every request including valid ones |
| `pages/login.vue` | Two `console.log` statements; `route.query.code` read but unused |
| `pages/settings/index.vue` | **Fixed locally (2026-10-21):** profile loading spans persistence/session updates; failures show only an error. Avatar uploads finish before their key is saved. |
| `pages/settings/store.vue` | **Fixed locally (2026-10-21):** saves await database/session updates before success; combined saves retain submitted fields across query refreshes. Logo uploads precede persistence and zero address coordinates survive reload. |
| `pages/store/[[company]]/index.vue` | `console.log(NEWflatVariants)` on every product load |
| `pages/store/[[company]]/products/[id].vue` | `console.log` on variant selection and in computed |
| `pages/marketplace.vue` | `console.log(companies)` at module scope |
| `storetools GET /api/getuser` | **FIXED** — `assertCompanyAccess` authorizes the requested company before listing active staff. |
| `composables/aws.ts` | Worker URL and upload secret hardcoded in source |
| `composables/getTax.ts` | `id` param accepted but ignored; always fetches `/api/gettax/` |
| `composables/date.ts` | `console.error` after `return ''` in catch block — unreachable code |
| `lib/api/useDashboardData.ts` | `console.log(newVal)` in company and expenses watchers |
| `middleware/authority.global.ts` | ~~Guards `/cleanup`~~ **MOVED** — middleware now returns early for all routes; access control is fully in `apps/storefront/pages/cleanup.vue` (in-page `hasAccess` computed + Ctrl+U unlock flow) |
| `auth/server/api/auth/session.put.ts` | ~~`undefined` fields in PUT body overwrote existing session fields — cleared `cleanup`/`cleanupCode` on company switch, causing redirect to login page~~ **FIXED** — body is filtered (`v !== undefined`) then merged with `{ ...session.data, ...updates }` |
| `plugins/socket.client.ts` | `console.log(val)` fires on every companyId watch |
| `stores/messageStore.ts` | `console.log(this.$state)` in `addToEdit`/`addToDelete`; method typo `addToreply` |

---

