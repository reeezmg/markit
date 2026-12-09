# Storefront Composables

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Store Frontend Products

### `composables/useStoreProducts.ts` — `useStoreProducts({search, sortOrder, categoryFilter})`

Paginated product fetching for the customer store frontend. Accepts reactive refs for filters.

- Page size: 12
- Sort options: `'Price: Low to High'` → `price: asc`, `'Price: High to Low'` → `price: desc`, default → `createdAt: desc`
- Filter: active products (`status: true`), company matched by `route.params.company`, variants with images only
- Preloads trending products (8 newest) and categories with products on init

Returns:
```ts
{ products, isLoading, isReachingEnd, fetchMore, clearProducts, fetchInitial, trendingProducts, categories }
```

Uses ZenStack hooks: `useFindManyProduct`, `useFindManyCategory`

---

### `composables/useCheckoutEvents.ts` — `useCheckoutEvents()`

Identical pattern to `useBillEvents` but for `checkout:success` event.
Calls `checkoutStore.notifyUpdate()`.

Used in checkout/order pages for real-time order updates.

---
