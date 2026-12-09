# Storefront Internals

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

### `services/shopifyService.ts`

Shopify Admin API integration. Exports `{ createProduct }`.

`createProduct(productData)` — `POST` to `https://bazaartests.myshopify.com/admin/api/2024-01/products.json` with Shopify Admin access token.

**Bugs:**
- Shopify store URL hardcoded: `bazaartests.myshopify.com` (test store)
- `ACCESS_TOKEN` read at module import time (`useAuth().session.value?.shopifyAccessToken`) — will be `undefined` before session is loaded

---

### `apps/storefront/stores/checkoutStore.ts` — `useCheckoutStore`

Identical pattern to `billStore`. State: `{ lastUpdate: Date.now() }`. Action: `notifyUpdate()`.

Used by `useCheckoutEvents` composable to trigger order list update after a `checkout:success` Socket.io event.

Not persisted.

### `apps/storefront/stores/cartStore.ts` — `useCartStore`

Full shopping cart for the store frontend (customer-facing e-commerce). Composition API store.

**Persisted fields:** `items`, `companyId`, `sessionId`, `lastSynced`

**State:**
- `items: CartItem[]` — current cart items
- `companyId: string` — active company (cart is single-company; switching company clears items)
- `sessionId: string` — client ID (set after login; used for server sync)
- `lastSynced: number` — timestamp of last successful server sync
- `isLoading: boolean`

**Computed:**
- `cartItemCount` — sum of all `item.qty`
- `cartItems` — alias for `items`
- `cartCompanyId` — alias for `companyId`
- `isSynced` — true if synced within last 5 minutes

**Actions:**

| Action | Description |
|---|---|
| `addToCart(item, companyId, sessionId?)` | Adds item or increments qty if same `variantId+size`. Clears cart if different company. Syncs to server if `sessionId` set. |
| `removeFromCart(item)` | Removes by `variantId+size`. Syncs to server. |
| `clearCart()` | Resets all state. |
| `fetchCart(companyId, sessionId)` | Fetches `GET /api/cart/get?companyId=&clientId=&includeVariant=true`. |
| `_mergeWithServerCart(sessionId, companyId)` | `POST /api/cart/merge` — merges guest (local) items with server cart after login. |

Server sync: `POST /api/cart/update` with `{ companyId, clientId, items }`.

### `types/cart.ts` — Cart-specific types

| Type | Shape |
|---|---|
| `CartItem` | `{ variantId, size: string\|null, qty, name, price }` — extended version (includes name + price) |
| `CartState` | `{ items: CartItem[], companyId }` |
| `CartFetchResponse` | `{ items: CartItem[] }` — response from `/api/cart/get` |

### `utils/routeHelper.ts` — `formatStoreRoute(company, path?)`

Builds store frontend URLs: `/store/{company}/{path}`. Strips leading/trailing slashes from both parts. Handles array `company` param (takes `[0]`).

```ts
formatStoreRoute('my-shop', 'products/123')
// → '/store/my-shop/products/123'
```

---
