# Storefront Known Issues

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Bugs

| File | Bug |
|---|---|
| `cart/update.post.ts` | `console.log('Cart updated:', cart)` on every update |
| `cart/merge.post.ts` | Fallback `clientId` hardcoded to a real UUID (`1db12f74-8805-42be-95a6-26d807151000`) |
| `applyPromoCode.post.ts` | Calls `prisma.promoCode` but model is `Coupon` — runtime crash |
| `shopifyRegister.post.ts` | References `shopifyLogin` which is not imported |

## Bugs

| File | Bug |
|---|---|
| `services/shopifyService.ts` | Shopify store URL hardcoded to test store `bazaartests.myshopify.com` |
| `services/shopifyService.ts` | `ACCESS_TOKEN` read at module init — always `undefined` before session loads |
| `stores/likeStore.ts` | **Historical** — source is absent from current host/app stores; the former clear-sync issue is not an active Storetools store bug |

## Consolidated Bug Index

|---|---|
| `server/utils/shipping/service.ts`, `apps/storefront/features/order/shared/utils/shipping-label.client.ts` | **FIXED (2026-11-15):** custom shipping labels rendered Delhivery's aggregated product description and quantity as one product row. Label data now maps the AWB to the original order/request item snapshot and renders every distinct item separately. |
| `server/utils/shipping/delhivery.ts`, `apps/storefront/server/api/ecommerce-cms/pickup/raise.post.ts` | **FIXED (2026-11-15):** a Delhivery HTTP 200 response without `pickup_id` was treated as success, creating a Markit-only pickup. Pickup creation now requires a non-empty carrier ID before local persistence. |
| `apps/storefront/pages/order/trynbuy.vue` | Logs all order data on every load |
| `apps/storefront/pages/order/pack.vue` + `ready.vue` | ~~`handleSave` dead code in pack.vue~~ **FIXED** (removed); unused `item` import from `@unovis/ts` (still in pack.vue); `handleSave` dead code still in ready.vue |
| `apps/storefront/pages/order/bookings.vue` | `useUpdateManyCategory` dead import; `action()` delete not wired |
| `apps/storefront/server/features/cleanup/shared/cleanUpDel.ts` | ~~`prisma.bill.update` inside transaction bypassed Prisma `tx` — not atomic~~ **FIXED** — changed to `tx.bill.update` |
| `apps/storefront/server/features/cleanup/shared/cleanUpGet.ts` | ~~`timePref` was not used in `orderBy` — sort preference had no effect~~ **FIXED** — now applies `{ createdAt: timePref === 'oldest' ? 'asc' : 'desc' }` |
| `services/shopifyService.ts` | Shopify URL hardcoded to test store; `ACCESS_TOKEN` read at module init — always undefined |
| `stores/likeStore.ts` | **Historical** — source is absent from current host/app stores; the former clear-sync issue is not an active Storetools store bug |
