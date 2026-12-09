# ERP Composables

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Dashboard State

### `composables/useDashboard.ts` — `useDashboard()`

Shared composable (via `createSharedComposable` from `@vueuse/core`) — single instance across all consumers.

The default layout explicitly imports this composable. Development Vite warmup is disabled in `nuxt.config.ts`: precompiling the layout and shared UI components during startup can cache modules before Nuxt's auto-import registry is populated, leaving references such as `useDashboard` or UI's `useUI` unresolved. Affected pages can render their shell but fail client initialization, preventing sidebar interaction. Restart the development server after changing this configuration; existing cached modules must be rebuilt. `tests/composable-tree-shake-config.test.ts` guards the empty warmup list alongside the composable tree-shaking configuration.

Manages:
- `isHelpSlideoverOpen: Ref<boolean>`
- `isNotificationsSlideoverOpen: Ref<boolean>`
- `isChatSlideoverOpen: Ref<boolean>`
- Keyboard shortcuts via `defineShortcuts`:

| Shortcut | Route |
|---|---|
| `d-d` | `/dashboard` |
| `e-b` | `/erp/billing` |
| `e-s` | `/erp/sales` |
| `e-e` | `/erp/expenses` |
| `e-r` | `/reports/daily` |
| `p-p` | `/products` |
| `p-c` | `/products/categories` |
| `o-o` | `/order/orders` |
| `o-b` | `/order/bookings` |
| `u-u` | `/users` |
| `c-c` | `/client` |
| `s-g` | `/settings` |
| `s-s` | `/settings/store` |
| `?` | Open HelpSlideover |
| `n` | Open NotificationsSlideover |
| `c-b` | Toggle ChatSlideover |

Closes help, notifications and chat slideovers on route change.

---

## Coupons

### `composables/useGenerateCoupons.ts` — `useGenerateCoupons()`

Calls `POST /api/coupons/generate` with `{ clientId, grandTotal }`.
Returns `{ generatableCoupons, loading, error, generateCoupons }`.

Legacy helper. Billing/edit save flows now rely on the transaction-safe generated-coupon helper inside `POST /api/bill/create` / `POST /api/bill/update`; `useBillingCoupons` still fetches and applies already available coupons.

---

### `composables/useBillEvents.ts` — `useBillEvents()`

Listens to `bill:success` Socket.io event (from `useNuxtApp().$socket`).
On event: calls `BillStore.notifyUpdate()` and plays `/sounds/alert.mp3`.
Audio unlocked on first user click (browser autoplay policy workaround — module-level singleton).

Used in billing/ERP pages to update bill list in real time.

### `apps/erp/features/products/index/composables/useLocalStorageRef.ts` — `useLocalStorageRef<T>(key, defaultValue, prefix)`

SSR-safe reactive ref backed by localStorage:
- Uses `useState(lsKey)` for SSR hydration safety
- On mount: reads stored JSON, then sets up deep `watch` to persist changes
- Key format: `{prefix}_{key}`

### `lib/api/useDashboardData.ts` — `useCompanyDashboard(startDate?, endDate?)`

Central data composable for the dashboard. Fetches all data using ZenStack hooks and exposes computed properties.

**Data fetched (all scoped to `session.companyId`):**
- Company (with address)
- Products, Items, Variants
- Bills (with client, address, entries `rate+qty`; excludes `deleted: true`)
- Expenses (with expensecategory)
- Entries (with variant→product, category, bill)

**Computed values returned:**

| Key | Description |
|---|---|
| `productsCount` | Total products |
| `itemsCount` | Total items (SKUs) |
| `totalRevenue` | Sum of `grandTotal` for `PAID` bills |
| `totalExpenses` | Sum of all expense `totalAmount` |
| `revenueGraph` | `[{month, total}]` — 12-month revenue array (PAID bills only) |
| `billsOverTime` | `[{month, total}]` — 12-month all-bills total |
| `topProducts` | Top 5 products by qty sold |
| `categorySales` | Sales by category (filterable by `startDate`/`endDate`) |
| `revenueByCategory` | Revenue sum per category (all time) |
| `lowStockEntries` | Variants with `qty < 5`, sorted ascending, max 6 |
| `recentTransactions` | 6 most recent bills |
| `recentUnpaidBills` | 5 most recent unpaid bills |
| `totalUnpaid` | Sum of unpaid bill totals |
| `totalTaxCollected` | `qty × rate × (tax/100)` across all entries |
| `taxByMonth` | 12-month tax collected array |
| `outstandingCustomers` | Clients with PENDING bills, sorted by total owed |
| `refreshAll()` | Refetches all queries |

Also returns raw: `company`, `products`, `bills`, `expenses`, `entries`

**Bugs:**
- `console.log(newVal)` in company watcher
- `console.log(newVal)` in expenses watcher

Used by: all dashboard chart components (see [COMPONENTS.md](<../../../architecture/COMPONENTS.md>) — Dashboard section)
