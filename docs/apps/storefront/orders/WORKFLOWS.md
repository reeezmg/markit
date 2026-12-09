# Storefront order workflows

Read [Storefront architecture](<../ARCHITECTURE.md>) for the current boundaries and cancellation flow. `/order` redirects to `/order/ecomorders`.

| Task | Read |
|---|---|
| Current ecommerce order, return, exchange, NDR and pickup pages | [Fulfilment](<fulfilment.md>) |
| Existing ecommerce table and Try N Buy/booking screens | [Order screens](<order-screens.md>); inspect the actual route before treating a legacy workflow as current customer checkout |
| Bill cleanup and its access controls | [Cleanup](<cleanup.md>) |
| Empty internal checkout route placeholders | [Checkout stubs](<../reference/checkout-stubs.md>) |
| Coupon ownership / related integration | [ERP coupons](<../../erp/coupons/COUPONS.md>); coupon rules are owned by ERP |

The internal checkout templates are empty in the reviewed code. Customer-facing checkout belongs to the separate storefront/API contract. POS receipt and sales-history routes belong to [ERP](<../../erp/sales/receipts.md>), not this app.

Follow the precise table action into its seller handler: status override, cancellation, carrier operation, stock restoration and after-sales lifecycle are related operations, not interchangeable status assignments. Read the source service and transaction boundary before changing one.
