# Storetools — Plugins, Middleware, Services, Stores, Types, Utils

## App-owned references

- [Storefront INTERNALS.md](<../apps/storefront/reference/INTERNALS.md>)
- [Erp INTERNALS.md](<../apps/erp/reference/INTERNALS.md>)
- [Payroll INTERNALS.md](<../apps/payroll/reference/INTERNALS.md>)

Reference for plugins, middleware, services, stores, types and utility modules.
Cross-feature infrastructure stays at the root of `storetools/`; page-owned utility
modules live under the owning `apps/<app>/features/` or shared host `features/`.
App-owned Pinia stores live in `apps/<app>/stores/`; the shared message store stays
in the host. Each layer registers its stores through `config/app-layer.ts`.
Use [the page index](<../ARCH-INDEX.md>)
and [directory contract](<ORGANIZATION.md>) for current ownership and paths.

---

## Middleware

Nuxt route middleware. Both are `.global.ts` — run on every navigation.

### `middleware/authority.global.ts`

**Effectively empty.** Returns immediately for all routes — no navigation guard logic. The `/cleanup` access control was moved entirely into `apps/storefront/pages/cleanup.vue`. See that page for current access control implementation.

**Bug (still present):** ~~`console.log('Session:', session)`~~ — no longer fires (guard body removed), but check the page-level implementation for any remaining console.log usage.

### `middleware/lastRoute.global.ts`

Saves `to.fullPath` to `localStorage('lastRoute')` on every client-side navigation. Used to restore the last visited page (e.g. after login redirect).

---

## Plugins

### `plugins/socket.client.ts` — `$socket`

Creates a Socket.io client connection to `config.public.serverUrl` (`withCredentials: true`).

Watches `session.companyId` (immediate) and emits `joinCompany` to enter the seller's room when companyId becomes available.
Also re-emits `joinCompany` on socket `connect` so reconnects do not fall out of the room.

Provides: `nuxtApp.$socket` — used in `useBillEvents`, `useCheckoutEvents` composables.


### `plugins/pinia.client.ts` — Pinia persistence

Adds `pinia-plugin-persistedstate` to the Pinia instance. Enables `persist:` options
in stores such as `useCartStore` and `useUserStore` across page reloads. Their source
files now belong to the Storefront and Payroll layers respectively.

### `plugins/razorpay.client.ts` — `$razorpay`

Provides `nuxtApp.$razorpay.load()` — lazy-loads the Razorpay checkout JS from CDN (`https://checkout.razorpay.com/v1/checkout.js`). Idempotent — skips if already loaded. Used in store frontend checkout flow.

### `plugins/register-sw.client.ts` — Service Worker

Registers `/sw.js` as the app's Service Worker (enables PWA offline caching).

`public/sw.js` cache version v7 bypasses all API requests and foreign origins. It never saves authenticated HTML documents or precaches `/`; failed document navigation uses the public offline page. Firebase background messaging and notification-click handlers have been removed. Static resources keep network-first caching and offline fallback. Activation removes the previous cache, including its potentially stale session responses. `tests/service-worker-scope.test.ts` verifies that offline requests cannot replay a cached head-office session after a company change.

### `plugins/vue-query.ts` — TanStack Vue Query

Installs `VueQueryPlugin` with a fresh `QueryClient` for each Nuxt application/request. Default `staleTime`: 5 minutes (`1000 * 60 * 5`). After server rendering, `dehydrate` writes successful query data and settled error states into the request's `useState('vue-query')` payload; the browser hydrates that cache before page setup. ZenStack's serializer wraps the complete dehydrated state so financial Decimal values and dates survive Nuxt payload serialization. Company-specific query keys remain separate. Error payloads contain a generic message without server stack traces or database details. The browser suppresses failed-query mount retries only during initial hydration, then restores ordinary mount retries after `onNuxtReady` confirms that asynchronous route hydration has finished. Pending queries are omitted. `tests/query-hydration.test.ts` checks rendered-row parity, no immediate refetch, isolation between requests/companies, and Decimal/date round trips through Nuxt's actual payload serializer.

`app.vue` provides the ZenStack model context. On the server, `utils/model-request-fetch.ts` forwards the active request's session cookie only to model API paths on the app's own origin. It preserves native Response handling, caller headers and explicit credential omission; other origins/API paths never inherit the session cookie. This allows authenticated SSR reads to populate the request's query cache. Browser requests use the SDK's native fetch behavior. `tests/model-request-fetch.test.ts` verifies authentication and cookie boundaries with a local HTTP server.


### `plugins/vue-tel-input.client.ts` — Phone input component

Globally registers the `vue-tel-input` component (international phone number input with flag + dial code). Imports its CSS from `node_modules`.

### `plugins/network-watcher.client.ts` — Offline detection

Detects network connectivity changes and redirects:
- **Offline:** saves current path to `localStorage('prevRoute')`, navigates to `/nonetwork`
- **Online:** restores `prevRoute` from localStorage, navigates back

Platform-aware:
- **Native (Capacitor):** uses `@capacitor/network` `Network.addListener('networkStatusChange')`
- **Web:** uses `window.addEventListener('offline'/'online')`

Also checks initial state on mount.

**Bug:** `console.log` on plugin init (debug messages left in).

### PGlite plugin — removed

The former `plugins/pglite.client.ts` file was moved out of active source in the 2026-06-15 cleanup. The remaining local-first composables, local SQL schema and ElectricSQL/PGlite dependencies have now also been removed. No PGlite plugin is registered in active Storetools code.

---

## Services

### `services/companyService.ts`

Fully commented out — dead code. Was: Prisma-based `getUserCompanies(userId)` fetching companies with users, products, and categories. No active code.

## Stores (Pinia)

### `stores/likeStore.ts` — `useLikeStore`

Historical reference: this file is absent from the current host and app store
directories, and the active client source has no `useLikeStore` references.
The former wishlist state/actions and clear-sync issue are not a current
Storetools store contract. Current Storefront stores are
`apps/storefront/stores/cartStore.ts` and `apps/storefront/stores/checkoutStore.ts`.

### `stores/messageStore.ts` — `useMessageStore`

CRM/messaging context store. Holds the currently selected message for reply/edit/delete UI operations. Options API store.

State shape mirrors the `Message` type: `id`, `createdAt`, `updatedAt`, `conversationId`, `senderId`, `text`, `seen[]`, plus optional `reply`, `edit`, `delete` flags.

Actions:
- `addToreply(message)` — patches state with message + `reply: true`
- `addToEdit(message)` — patches state + `edit: true`
- `addToDelete(message)` — patches state + `delete: true`
- `clear()` — resets to empty state

Supports HMR via `acceptHMRUpdate`.

**Bugs:**
- `console.log(this.$state)` in `addToEdit` and `addToDelete`
- Method name typo: `addToreply` (lowercase 'r' — should be `addToReply`)

---

## Types

### `types/index.d.ts` — Main shared types

Core app-wide types. Imported as `from '~/types'`.

| Type | Shape |
|---|---|
| `UserStatus` | `'subscribed' \| 'unsubscribed' \| 'bounced'` |
| `User` | `{ id, name, email, avatar?, status, location }` — Nuxt UI template stub |
| `Mail` | `{ id, unread?, from: User, subject, body, date }` — Nuxt UI template stub |
| `Member` | `{ name, username, role: 'member'\|'owner', avatar }` |
| `Notification` | `{ id, unread?, sender: User, body, date }` — Nuxt UI stub (not app notifications) |
| `Period` | `'daily' \| 'weekly' \| 'monthly'` |
| `Range` | `{ start: Date, end: Date }` |
| `CartState` | `{ items, companyId, isLoading, sessionId, lastSynced, isHydrated }` |
| `CartItem` | `{ variantId, size: string\|null, qty }` |
| `LikedProduct` | `{ variantId: string }` |
| `LikeState` | `{ liked, companyId, isLoading, sessionId, lastSynced, isHydrated }` |
| `Message` | `{ id, createdAt, updatedAt, conversationId, senderId, text, seen[], reply?, edit?, delete? }` |

Note: `CartItem` here differs from `types/cart.ts` CartItem (this one omits `name` and `price`).

### `types/notification.ts` — Notification system types

| Export | Description |
|---|---|
| `NOTIFICATION_TYPES` | `const` array of 7 type strings |
| `NotificationType` | Union of `NOTIFICATION_TYPES` members |
| `NotificationFilter` | `NotificationType \| 'all' \| 'unread'` |
| `AppNotification` | `{ id, companyId, userId?, clientId?, type, title, message, read, actionPath?, metadata?, createdAt }` |
| `NotificationConfig` | `{ icon: string, color: string, label: string }` |
| `NotificationConfigs` | `Record<NotificationType, NotificationConfig>` |

Notification types: `ORDER_RECEIVED`, `BILL_CREATED`, `PAYMENT_RECEIVED`, `EXPENSE_CREATED`, `INVENTORY_LOW`, `SHIPMENT_SENT`, `SYSTEM_ALERT`

### `types/store.ts` — Prisma extended types

| Type | Description |
|---|---|
| `ProductWithVariants` | `Product & { variants, company, category? }` |
| `CategoryWithProducts` | `Category & { products: ProductWithVariants[] }` |
| `VariantWithProduct` | `Variant & { product: ProductWithVariants, items: Item[] }` |
| `WishlistVariant` | `Variant & { sprice, dprice, discount, images, product, availableQty, isOutOfStock, mainImage }` |

### NuxtApp PGlite augmentation — removed

The former `types/nuxt.d.ts` ElectricSQL augmentation was moved out of active source in the 2026-06-15 cleanup. Active Nuxt app types no longer declare `$db` or `$sync`.

---

## Utils

### `utils/dates.ts` — `formatRelativeTime(dateString)`

Human-readable relative timestamp:
- `< 60s` → `'Just now'`
- `< 1h` → `'Xm ago'`
- `< 24h` → `'Xh ago'`
- `< 7d` → `'Xd ago'`
- `older` → locale short date (e.g. `'Jun 5'`, adds year if different)

### `utils/export-pdf.client.ts` — `exportToPDF(data, filename?, title?)`

Generic table PDF export. Client-only (SSR guard).
- Lazy-imports `jspdf` + `jspdf-autotable`
- Single table: keys as headers, values as rows
- Default filename: `'report.pdf'`

## Bugs

| File | Bug |
|---|---|
| `middleware/authority.global.ts` | ~~Guard logic~~ **MOVED** — middleware now returns early for all routes; `/cleanup` access control is in-page |
| `plugins/socket.client.ts` | Re-joins `company:{companyId}` on socket reconnect |
| `stores/messageStore.ts` | `console.log(this.$state)` in `addToEdit` and `addToDelete` |
| `stores/messageStore.ts` | Method name typo: `addToreply` should be `addToReply` |

Source mutation protection (customer credit receipts, 2026-10-06):
`server/utils/organizationModelScope.ts` denies generated Payment/Entry mutations,
including nested and bulk-return operations, and generated Bill creation/deletion
or financial changes. Non-financial bill fields remain available through scoped
CRUD. Source bill APIs own original tender changes; dated receipt APIs own customer
collections. `companyTransfer.ts` and cleanup utilities lock affected bills and
reject any POS receipt history, preserving company/date/party accounting links.

Nuxt explicitly disables Nitro timing diagnostics. A warmed audit server emitted an 18,073-byte Server-Timing header: native Node fetch failed with UND_ERR_HEADERS_OVERFLOW while the same read returned HTTP 200 through a client accepting larger headers. This can break SSR model reads while browser reads succeed. The browser audit records the maximum timing-header size and rejects headers above its budget.
