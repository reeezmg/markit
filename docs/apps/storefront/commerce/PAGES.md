### `apps/storefront/pages/ecommerce-cms/payment.vue`

Payment settings await the active preference query on the server before deriving provider configuration, so saved provider/enabled values agree in HTML and hydrated form state.

Payment gateway connection settings. Shows provider-specific credential fields for Razorpay, Cashfree, PhonePe, PayU and Paytm, plus Razorpay webhook guidance. Cashfree payments use storefront return verification and authenticated recovery; the seller UI no longer offers a Cashfree webhook URL. Reads/writes the company `GeneralPreference` record with page name `ecomm_payment` and key `gateway_config`; tests credentials via `/api/ecommerce-cms/payment/test` before saving. Only one gateway is selected as active in this UI. Treat values entered here as secrets; the page does not establish that storage is encrypted.

### `apps/storefront/pages/ecommerce-cms/shipping.vue`

Shipping-provider connection settings. Reads/writes company `GeneralPreference` data (`ecomm_shipping` / `provider_config`), displays provider credential forms and connection order, tests supported providers via `/api/ecommerce-cms/shipping/test`, and allows save/disconnect. The first connected provider is treated as primary in the displayed priority chain. Provider-specific webhooks and test capability differ; a configured card alone does not prove live carrier connectivity.

Shipping preferences await their initial server query before deriving connected providers, matching the payment-settings initialization pattern. This keeps the initial provider controls consistent with the hydrated query payload.

**Courier shipping labels** sets the PDF paper size to A4 or 4R (4 x 6 in) for the selected company. The control loads and saves through the existing shipping label-size endpoints.
