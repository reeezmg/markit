# Storefront app architecture

This internal app appears as **Storetools** in the sidebar. It is the seller's ecommerce workspace: storefront source/editor, CMS, AI configuration, order operations, shipping and cleanup. It is distinct from the customer-facing storefront, the customer ecommerce API, and the independent Builder platform.

## Staff access

Branch administrators assign Storefront grants from [Settings > Staff access](../../shared/settings/SETTINGS.md#staff-access). Enable Storefront on a profile or individual assignment to replace the branch role defaults for this app. [The Storefront permission catalog](../../../apps/storefront/utils/storefront-permissions.ts) maps the editor, content, customer operations, commerce, orders, AI and settings to page and API permissions. Pickup, delivery exceptions, returns, exchanges and requests use the existing shared ERP fulfillment grants.

The editor distinguishes draft writes, publishing and AI. Storefront marketing uses separate campaign management and delivery grants. Order updates, cancellations, shipment actions and carrier documents have separate permissions. Payment and carrier configuration summaries expose connection status for viewers. Staff who edit integrations can manage the saved credentials. The [seller API middleware](../../../server/middleware/storefront-access.ts) resolves live branch membership and the [model route](../../../server/api/model/%5B...%5D.ts) applies branch restrictions to the generated data endpoints.

## Start from the actual screen

- [/order](../../../apps/storefront/pages/order/index.vue) redirects to `/order/ecomorders`; editing the redirect will not change the orders table.
- [Ecommerce orders](../../../apps/storefront/pages/order/ecomorders.vue) composes shipment/pickup features and calls seller `/api/ecommerce-cms/...` handlers alongside generated order reads. Follow its specific action rather than assuming the whole module uses generated CRUD.
- [Storefront editor](../../../apps/storefront/pages/storefront/editor.vue) coordinates storefront source/design status and editor UI. Its source/design state is separate from order fulfilment.
- The internal [checkout index](../../../apps/storefront/pages/checkout/index.vue) and [checkout detail](../../../apps/storefront/pages/checkout/[orderId].vue) are empty templates in the reviewed source. They are not the customer checkout implementation.

## Trace a manual order status change

[Status handler](../../../apps/storefront/server/api/ecommerce-cms/orders/status.post.ts) reads the authenticated company, validates order/status, starts a database transaction and writes manual status context. Cancellation delegates to [cancelEcommOrder](../../../apps/storefront/server/features/ecommerce-cms/shared/ecomm-order-cancel.ts) rather than merely changing a status string. That helper runs inside the caller's transaction and restores from the saved order item snapshot; carrier cancellation is a separate external leg handled by its owning endpoint. Preserve the distinction between a status override, cancellation, stock restoration and carrier operations.

## Choose the right area

| Task | Read |
|---|---|
| Orders, fulfilment, returns, exchange, pickup and NDR | [Orders guide](<orders/WORKFLOWS.md>), then its focused feature topic |
| Seller CMS, payment/shipping settings, content or customer operations | [Ecommerce CMS](<README.md>), its page feature guide and seller API |
| AI provider/usage pages and storefront editor UI | [AI/editor pages](<README.md>) |
| Editor agent/runtime orchestration | [Editor runtime](<storefront-editor/RUNTIME.md>), then the referenced orchestrator/source implementation |
| Customer-facing routes and old Nuxt storefront history | [Customer storefront boundary](<reference/CUSTOMER-STOREFRONT.md>); historical sections are not current integration entry points |
| POS receipt and bill-history screens | [ERP receipts](<../erp/sales/receipts.md>) |
| Whole-company coding workspaces / publishing lifecycle | [Builder architecture](../../../../builder/docs/ARCHITECTURE.md); do not assume it shares this editor's runtime configuration |

Seller-side schema authority remains `schema.zmodel`; a separate customer API does not own a competing schema. Preserve company authorization, checkout/cancellation idempotency and financial/stock source contracts. Representative verification sources: [tests/ecomm-order-cancel.test.ts](../../../tests/ecomm-order-cancel.test.ts) and [tests/ecomm-order-create.test.ts](../../../tests/ecomm-order-create.test.ts). No order writes, carrier requests or live deployments were executed by this documentation review.
