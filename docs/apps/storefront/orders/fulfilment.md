# Fulfilment

Changing an order to Delivered manually, by tracking or by carrier webhook
updates fulfilment. Open **Order payments** from the order details to record a
confirmed COD collection in Finance. The dated receipt reduces the customer
receivable. **Remove customer payment** reverses an eligible manual receipt and
reopens the customer balance. Courier remittance is a separate settlement.

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## Current ecommerce fulfilment pages

The free and lite ERP menu links to Pickup, Failed deliveries, Returns,
Exchange and Requests. Branch grants control their availability in both
sidebars and on direct links. Pickup scheduling and location management use
separate grants. Return and exchange grants scope the shared queue and its
approval and shipment actions by request type. Failed-delivery actions
require their own grant from all three shipment screens. Requests remains a
placeholder without a persisted general queue. [ERP staff access](../../erp/ARCHITECTURE.md#erp-staff-access)

### `apps/storefront/pages/order/index.vue`

Authenticated redirect from `/order` to `/order/ecomorders`. It does not render an order list itself.

### `apps/storefront/pages/order/create.vue`

Manual ecommerce-order creation. Staff search/select a customer, enter delivery address, search/add products, inspect eligible coupons, set payment/charges and review the total before submitting to `/api/ecommerce-cms/orders/create`. The page uses `/api/ecommerce-cms/orders/client-search`, `/product-search` and `/orders/coupons` for its selectors. After a successful create it navigates to the ecommerce-order list with the order number in the query. This is a seller-created order, not the storefront checkout UI.

### `apps/storefront/pages/order/ndr.vue`

Failed-delivery (NDR) workspace. Loads recent shipments from `/api/ecommerce-cms/shipping/ndr-list?days`, shows failure reason, customer/shipment information and carrier status, and lets staff queue supported delivery actions through `/shipping/ndr`. It can poll action status through `/shipping/ndr-status?uplId`; a queued action is not proof that the carrier has completed it. The UI includes time-window guidance for some actions.

### `apps/storefront/pages/order/returns.vue`

Customer return-request queue. Loads `/api/ecommerce-cms/returns`, filters/displays requests, approves or rejects via `/returns/status`, tracks reverse movement, and can create a reverse shipment via `/shipping/reverse`. NDR actions are available where the reverse carrier shipment requires them. This is separate from distributor purchase returns.

### `apps/storefront/pages/order/exchange.vue`

Exchange-request queue. Uses the returns/request data with exchange filtering; staff can update request status and create an exchange shipment through `/api/ecommerce-cms/shipping/exchange`. The page also surfaces tracking and NDR actions when relevant. Approval and shipment creation are separate steps.

### `apps/storefront/pages/order/pickup.vue`

Pickup operations and origin-address configuration. Staff create/edit/delete pickup locations, choose a default and sync/register a location with Delhivery. The page also loads parcels awaiting pickup, raises carrier pickups through `/api/ecommerce-cms/pickup/raise`, and reviews pickup requests. A Storetools pickup location and a carrier-registered location can differ until synchronization succeeds. The in-process shipping provider list returns an empty list when no configuration exists; actual carrier operations still require configuration. The pickup page shows setup guidance for an empty list and a retry alert for request failures, while location management remains available. `tests/shipping.test.ts` checks this distinction.

Pickup request history uses one compact table row per request. Selecting a row opens a wide right-side slideover with request metadata and every attached parcel, following the distributor-style summary/detail interaction. Parcel details are grouped by order and shipment kind (forward or exchange) and show the AWB, customer, and product snapshot with image, product/variant, barcode, size, quantity, rate, and amount. `GET /api/ecommerce-cms/pickup/requests` resolves the stored `<orderId>:<kind>` references against company-owned ecommerce orders; exchange parcels use the linked exchange-request item snapshot when available. Each row has a three-dot menu for printing all attached AWB labels, downloading one combined label PDF, and cancellation. Legacy rows without `carrierPickupId` are visibly marked as not created in Delhivery and can be cancelled locally to release their parcels. Carrier-backed rows open Delhivery One for cancellation because the public pickup API has no cancellation operation; the status endpoint rejects a local-only cancellation for those rows.

Pickup creation is successful only when the carrier response contains a non-empty `pickup_id`. Both the Delhivery adapter and `/api/ecommerce-cms/pickup/raise` enforce that contract before any local pickup row or shipment tag is persisted. This fixes the prior false-success path where an HTTP 200 response without `pickup_id` created a Markit-only request even though Delhivery had not scheduled a pickup.

**Requested versus allocated schedule:** `EcommPickupRequest.requestedPickupDate` and
`requestedPickupTime` preserve the submitted date/time; `pickupDate`/`pickupTime`
remain the legacy requested values. `carrierResponse` retains the carrier creation
response. Nullable `carrierSchedule` records `{date,startTime,endTime,source,recordedAt}`.
The public B2C API documents creation, not allocated-slot readback or attaching AWBs
to an existing pickup. Never infer the carrier slot from the submitted time. The
table and detail panel show the requested time separately and show an unknown
carrier slot until recorded. `apps/storefront/features/order/pickup/components/PickupCarrierScheduleModal.vue` copies the allocated
date and start/end times from Delhivery One (IST); this records information locally
and does not reschedule the carrier booking. No live synchronization is claimed.

**Adding parcels:** Order row actions expose **Add to existing pickup** for unassigned
forward shipments awaiting pickup; pickup row actions expose **Add orders**.
`apps/storefront/features/order/shared/components/PickupAddOrdersModal.vue` loads open carrier-backed pickups and eligible parcels,
including independent forward/exchange legs. `POST /api/ecommerce-cms/pickup/add`
locks the pickup and company-owned orders, checks carrier/location and eligibility
again, updates per-leg tags and the local parcel/package count, and treats retries
as no-ops. A stale selection fails before writes. This changes Markit's planned
handover list only; the creation API does not populate Delhivery One's per-pickup
order list. Explicitly selecting a held-back parcel includes it for this pickup.

**Local migration pending:** `20261115160000_pickup_requested_schedule` adds the four
new nullable fields and backfills only requested dates/times. Database application
requires separate authorization. Pickup history remains readable before migration;
creation and carrier-slot recording fail with a clear 503 before booking a carrier
pickup when the new columns are missing. `tests/pickup-management.test.ts` covers
assignment isolation, retries, validation, schedule separation and that guard.


### Pickup location read snapshot

The pickup page captures seller auth during setup and awaits its current-company location read during SSR. Carrier registration and provider operations remain separate user actions.
