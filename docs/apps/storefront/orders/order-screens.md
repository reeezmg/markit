# Order Screens

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## Order Pages

Order details link to company-scoped after-sales history. Seller-created and public
ecommerce orders register covered units inside their creation transaction. Manual
delivery and carrier tracking/webhooks activate delivery-based agreements once.
Cancellation ends remaining obligations; return approval alone does not. Physically
received covered returns in Accountant require exact registered unit selection.
See [ARCH-after-sales.md](<../../erp/after-sales/AFTER-SALES.md>).

Company-owned WhatsApp automation separately observes committed order status and paid
state, including public storefront/carrier changes. It can notify confirmation,
dispatch, delivery, failed delivery, cancellation and received returns. It does not
call carriers or alter order/stock/accounting state. Configuration, client permissions
and the separately prepared notification migration are in [WHATSAPP-NOTIFICATIONS.md](<../../connect/whatsapp-business/NOTIFICATIONS.md>).

The `order/` pages handle order operations. The full Storefront sidebar exposes Orders (`/order/ecomorders`), Pickup, Failed deliveries, Requests, Returns and Exchange. `layouts/default.vue` excludes the Orders group from the ERP sidebar. Older Try N Buy and Bookings pages remain in source but are hidden from the sidebar for now.

### Navigation (`apps/storefront/pages/order.vue` layout)
- Sidebar links are owned by `layouts/default.vue`; `apps/storefront/pages/order.vue` renders the authenticated Order shell and `<NuxtPage />` without a local navigation list.
- `/order` redirects to `/order/ecomorders`
- Packing pages (`/order/pack`, `/order/ready`) are navigated to directly from the list rows

---

### `apps/storefront/pages/order/ecomorders.vue` - Ecommerce Orders
Cancellation restores available quantity and reduces sold quantity by the same amount. Sold quantity is not independently clamped at zero, preserving the stock formula for legacy net returns.

**Accountant connection:** New orders can post through company-enabled Ecommerce accounting. `/accountant/ecommerce` records actual received returns, completed refunds, courier/gateway settlements, costs and extra financial charges. Request approval and shipment status alone do not prove those financial activities. See [ARCH-pages-accounts.md](<../../finance/reference/WORKFLOWS.md>); the existing order/bill creation timing is preserved.
**Data model:** `EcommOrder` rows from `ecomm_orders`, created by the Revomotive custom storefront checkout flow.

**Query:** `useFindManyEcommOrder`
- `where.companyId = current company`
- includes `client` name/phone/email and linked `bill` invoice/status
- ordered by `createdAt desc`; server-side `skip`/`take` pagination and a separate count query replace the old client-side latest-100 limit

**UI:** Server-side search by order/customer/phone/email/invoice, status/payment filters, and a table with order, date, customer, item summary, payment, status, total and detail view. It bulk-checks live carrier tracking and displays that status ahead of a stale stored status. Staff can mark an eligible order packed, inspect/override status with a note, cancel through the dedicated rollback endpoint, and create shipments in bulk. A manual status change does not override a newer live carrier status in the table.

**Detail popover:** Shows shipping address, item snapshot from the `items` JSON (including variant, size, and shade when present), subtotal, discount, delivery fee, and grand total.

**Shipping:** `apps/storefront/features/order/ecomorders/components/ShipOrderModal.vue` loads `/api/ecommerce-cms/shipping/order-preview`. All seller shipping handlers now execute TypeScript in the same Nuxt deployment through `server/utils/shipping/index.ts` and `service.ts`; no shipping URL or separate Python process is needed. Seller scope comes from `useCompanyRequestSession`. Order previews only read the database; creation, tracking, labels, cancellations, pickups, NDR, reverse/exchange flows and warehouse registration call carrier APIs directly. Item dimensions precede product dimensions; cartonization checks orientation and caps boxes at 200. Shipment creation serializes each company/order, refuses existing shipments and terminal orders, retains e-waybill metadata, and persists carrier AWBs without changing order status. Carrier tracking preserves forward/retry transitions, terminal statuses, status history, COD settlement and first delivery activation. AWBs used in seller operations must belong to the authorized company. Label downloads regenerate expired links and return bytes through the existing same-origin endpoint. Markit's custom label keeps Delhivery's routing/address fields but resolves each AWB back to its company-owned forward, reverse or exchange order snapshot; its product table renders one row per item with product, variant/shade, quantity, unit price and line total instead of printing Delhivery's aggregated `prd`/`qty` values as one row. See `server/utils/shipping/README.md` for deployment and validation.

**Status dates:** Database triggers now retain first observed `paidAt` and a separate `document_status_history` audit for bill/order/checkout status and payment-status changes. The tenant-scoped `/api/bill/status-history?type=order&id=...` reader exposes these records; this does not add a timeline panel to the page. Existing carrier/manual order history is retained. See [SCHEMA.md](<../../../database/SCHEMA.md>) for migration and legacy-date semantics.

---

### `apps/storefront/pages/order/trynbuy.vue` — Try N Buy Orders
**Data model:** `Trynbuy` — marketplace Try N Buy order. Multi-company (M2M via `company` relation). Each trynbuy has `cartItems` linked to specific items/variants.

**Query:**
- `useFindManyTrynbuy` with `useCountTrynbuy` for pagination
- `where.company.some.id = companyId` — filters to current company's orders only
- `cartItems` filtered inline: `variant.product.companyId = companyId` — only shows items belonging to this company (marketplace has multiple companies per order)
- `include.bill` filtered by `companyId` — shows associated bill for this company

**Filters:** orderNumber (numeric search), orderStatus (PAID/PENDING), date range picker (default: last 7 days)

**Columns:** Order#, Date, Delivery type, Delivery Time, Status (from `cartItems[0].status`), Actions

**Pickup OTP in table:** The Delivery column also shows the current store's pickup OTP from `pickupOtps[currentCompanyId]` once generated, so each company sees only its own persisted code for a multi-store Try N Buy order.

**Cart item status badges:**
- BILLED = green, ALL_RETURNED = purple, CANCELLED = red, OUTOFSTOCK = red, DELIVERED = orange, ORDER_RECEIVED = yellow

**Actions per row:**
- "Pack" → navigates to `/order/pack?id={trynbuyId}`
- "Bill" → navigates to `/erp/edit/{row.bill[0].id}` (edit the existing bill)

**Sub-table (expand):** shows `cartItems` with barcode, variant name, size, qty, rate, tax

**Reactive refresh:** watches `checkoutStore.lastUpdate` → re-fetches (socket-driven update from marketplace checkout flow)

**Notes editable per row:** `useUpdateBill({ notes })` — updates bill notes inline via popover textarea

**Bugs:**
- `watch(trynbuys, newData => console.log('📦 Fetched TrynBuys:', newData))` — logs all order data on every load
- `handleUpdate` calls `UpdateBill` and `console.log`s result
- `useUpdateBill` imported but only used for notes update, not status changes

---

### `apps/storefront/pages/order/pack.vue` — Pack Try N Buy Order

Requires a nonempty string `?id=`. Opening the bare route redirects to `/order/trynbuy`; the record query stays disabled until the ID and authenticated company are available. The browser audit selects an existing company-owned Trynbuy for record-detail checks and marks missing records untested.
Accessed via `/order/pack?id={trynbuyId}`.

**Data fetching:** `useFindUniqueTrynbuy` with `orderId = route.query.id`
- Fetches: order metadata (orderNumber, subtotal, deliveryType, deliveryTime, orderStatus), location (name, formattedAddress, houseDetails), client (name, phone), cartItems (filtered by companyId, includes variant images + item barcode)

**Items table (read-only most fields):** sn, image (S3), barcode (editable), name, qty, rate, discount (editable), tax, value, actions

**Item value calculation:** `qty * sprice - discount%` (tax commented out)

**Per-item actions:**
- **Out of stock / In stock toggle:** `UpdateTrynbuyCartItem({ status: 'OUTOFSTOCK' / 'ORDER_RECEIVED' })`
- Item-level action is an icon-only stock toggle button (no unpack action)
- Item `status` field now tracked from `cartItem.status` (defaults to `ORDER_RECEIVED`); `outOfStock` is derived as `status === 'OUTOFSTOCK'`
- Returned red highlighting is row-scoped from that cart row's own `cartItem.status === 'RETURNED'`, not from matching `itemId`, so duplicate same-item rows can show one returned and one kept correctly.
- Stock toggles also call `GET /api/pack/{trynbuyId}/{clientId}?companyId={companyId}` after the row update so marketplace and delivery consumers refresh their active item list immediately

**Pack all (handlePack):**
1. Iterates current item rows
2. Uses a `packLoading` flag so the Pack button shows loading and is disabled until the request flow completes
3. `Promise.all(items.map(row => UpdateTrynbuyCartItem({ where: { id: row.id }, data: { status: row.outOfStock ? 'OUTOFSTOCK' : 'ORDER_RECEIVED' } })))`
4. Fires `GET /api/pack/{trynbuyId}/{clientId}?companyId={companyId}` at `serverUrl` — notifies backend to emit Socket.io event to client, returns the current store's pickup OTP, and lets the server decide whether the overall order can now move to `PACKED`

**Store cancel action:**
- Bottom action row now includes a red `Cancel` button beside `Pack`
- Clicking `Cancel` opens a modal that requires a free-text cancellation reason and shows the fixed store penalty `Rs 50`
- Submit posts to `POST /api/pack/{trynbuyId}/{clientId}/cancel-store` with `{ companyId, reason }`
- Storetools pack-page cancellation is rejected once that store has already been picked; post-pickup cancellation has to continue through the delivery return flow instead
- On success the page reuses the same pack sync endpoint so downstream marketplace and delivery state stays aligned

**Order-level status aggregation:**
- `ORDER_RECEIVED` when placed from marketplace
- `PACKED` only after all stores on the order are marked packed in `trynbuys.store_statuses`
- Per-store pickup OTP is store-scoped, persisted in DB, and reused across Pack clicks / refreshes
- Per-store cancellation is tracked in `trynbuys.store_statuses[companyId].cancelled`; the top-level order moves to `CANCELLED` only after all linked stores are cancelled

**Pickup OTP behavior:**
- Pickup OTP is stored in `trynbuys.pickup_otps` as a JSON map keyed by company/store ID
- Clicking Pack reuses the existing OTP for that store if one already exists; it does not generate a new OTP on every click or refresh
- On refresh, `pack.vue` calls `GET /api/pack/{trynbuyId}/otp?companyId={companyId}` to re-render the saved OTP for the current store

**Header displays:** Order#, Ordered Time, Delivery Time, Client name/phone, Address (with hover popover for full address), Notes, Order Status badge

**ZenStack hooks:** `useFindUniqueTrynbuy`, `useUpdateTrynbuyCartItem` (removed `useUpdateEntry` — no longer used)

**Bugs (remaining):**
- ~~`handleSave` dead code~~ — **REMOVED**
- `console.log(trynbuy)` in the `watch` block — logs full order on every data change
- Import `item` from `@unovis/ts` at line 3 — unused import (still present)

---

### `apps/storefront/pages/order/bookings.vue` — Booking Orders
**Data model:** Uses `Bill` table filtered by `type: 'BOOKING'` — bookings are regular bills with a special type.

**Query:** `useFindManyBill` + `useCountBill`
- `where: { companyId, type: 'BOOKING', ... }` — same filters as sales.vue (status, date, invoice search)
- `include.entries.include.category.select.name` — includes entries with category names

**Default page count:** `ref('3')` — very small default (likely a dev artifact)

**Columns:** Inv#, Date, Entries (count), Status, Notes (editable), Actions

**Action per row:** "Pack" button → navigates to `/order/ready?id={billId}`

**Notes:** Same inline popover textarea pattern as trynbuy.vue — `useUpdateBill({ notes })`

**Bugs:**
- `watch(sales, newsales => console.log(newsales))` — logs all bookings on every load
- `handleUpdate` logs result with `console.log(res)`
- `useUpdateManyCategory` imported but never used — dead import
- `action(row)` defined with a "Delete" item but the delete handler is never wired (template uses a separate "Pack" button instead of the action dropdown)

---

### `apps/storefront/pages/order/requests.vue` — Requests Queue
**Purpose:** Admin queue shell for ecommerce cancellation, return, exchange, and refund requests.

**Current state:** UI scaffold only. It shows summary cards, status/type filters, an empty `UTable`, and a link to `/settings/requests`. No request model/API is wired yet.

**Request buckets:** Cancellation, Return, Exchange, Refund.

---

### `apps/storefront/pages/order/ready.vue` — Pack Booking Order

Requires a nonempty string `?id=`. Opening the bare route redirects to `/erp/online`; bill loading requires both ID and authenticated company. Barcode lookup waits for input, and optional category/variant display fields tolerate missing relations.
Accessed via `/order/ready?id={billId}`. Booking variant of the pack page.

**Data fetching:** `useFindUniqueBill` with full detail select — entries with barcode, name, qty, rate, discount, tax, value, size, outOfStock, category name, variant images

**Barcode scan/enter flow (`handleEnterBarcode`):**
1. Scan barcode → look up `useFindFirstItem({ where: { barcode } })`
2. Check `item.variantId === entry.variantId` — validates correct item for the slot
3. If out of stock: first calls `handleInStock` to clear outOfStock flag
4. `UpdateEntry({ barcode, item: { connect: { id: itemData.id } } })` — links scanned physical item to bill entry

**Pack all (handlePack):**
1. `UpdateBill({ status: allOutOfStock ? 'OUTOFSTOCK' : 'BOOKED' })` — updates bill status
2. `Promise.all(items.map(item => UpdateItem({ status: 'booked' })))` — marks physical items as booked

**Per-item actions:** Unpack / Out-of-stock / In-stock actions on `Entry` rows (booking flow keeps unpack action)

**Grand total calculation:** Computed from entries (qty × rate − discount%) + bill-level discount + tax

**Header displays:** Invoice#, Delivery Time, Client name/phone, Address (hover popover), Notes, Bill type badge, Payment method

**ZenStack hooks:** `useFindUniqueBill`, `useFindFirstItem`, `useUpdateEntry`, `useUpdateItem`, `useUpdateBill`

**Bugs:**
- `handleSave` is another empty try/catch dead code block
- Import `item` from `@unovis/ts` at line 3 — unused import (same as pack.vue)

---
