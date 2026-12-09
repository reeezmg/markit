# Connect Api

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Root-level routes

| Route | Method | Auth | Description |
|---|---|---|---|
| `tiktok/getToken` | POST | — | TikTok OAuth token exchange: `{ code, companyId }`. Calls TikTok auth API, fetches shop list, stores tokens + cipher + shop name via `updateCompanyForTiktok`. **Bugs:** `app_key`/`app_secret` hardcoded in source; hardcoded `x-tts-access-token` header |
| `tiktok/getShopName` | GET | — | Get TikTok shop name. **Bugs:** `app_key`/`app_secret` hardcoded; hardcoded `x-tts-access-token`; calls `generateSign(requestOption, app_secret)` but signature function expects `(path, timestamp)` — wrong call signature |
| `whatsapp/send-payment-template` | POST | — | Send WhatsApp invoice notification with a stored PDF link. Body: `{ phone, name, billName, amount, paymentDate, receiptId, companyId }`; receiptId is the signed PDF path suffix returned by share-receipt. Requires company access and a matching signed bill/document token. Uses `invoice_1` template via Facebook Graph API v25.0. Env: `WHATSAPP_PHONE_ID`, `WHATSAPP_TOKEN` |
| `whatsapp/send-coupon-message` | POST | — | Sends a free-form WhatsApp text message for earned generated coupons after receipt send. Body: `{ phone, name, companyName, coupons[] }`. Includes coupon numbers/details; barcode image sending requires a hosted media/template flow and is not implemented here. |
| `whatsapp/send-pending-template` | POST | — | Legacy pending reminder. Body: `{ phone, name, billName, amount, receiptId }`. Uses `pending_invoice_1` via Facebook Graph API v25.0, with one dynamic URL button supplied by receiptId. The current route does not send a separate UPI button. Phone auto-prefixed with `91`. Env: `WHATSAPP_PHONE_ID`, `WHATSAPP_TOKEN`. Separate from company-owned notification automation. |
| `whatsapp/webhook` | GET/POST | — | Legacy shared-sender WhatsApp AI webhook. GET: verification (hardcoded `VERIFY_TOKEN = 'markit123'`). POST: handles incoming text, voice note, image, and PDF messages, resolves sender phone to `CompanyUser`, routes the session through Gemini + MCP, and sends the AI reply back to WhatsApp. **Bug:** verify token hardcoded. Separate from the new tenant Connect webhook. |
| `connect/whatsapp/:action` | GET/POST/PUT/DELETE | Company admin/manager | Company-scoped Embedded Signup/code exchange, connection lifecycle, template management, messaging, history, number registration and profile management. Methods depend on action. No runtime DDL. See [ARCH-connect-whatsapp.md](<../whatsapp-business/WHATSAPP.md>) for contracts, required secrets and the prepared-only migration. |
| `connect/whatsapp/webhook` | GET/POST | Meta challenge / HMAC | Separate tenant webhook; validates raw-body signature, resolves active WABA + phone to one company, deduplicates inbound messages and ingests delivery receipts. No shared-number AI invocation. |
| `whatsapp-notifications/:action` | GET/PUT/POST | Company admin/manager | `settings` GET/PUT; `contacts` GET/POST; `installations` GET/POST; `queue` GET; `process` POST. Authorizes selected company and same-origin writes, requires prepared notification tables, validates template ownership and client permissions. Processing may send real approved templates. See [WHATSAPP-NOTIFICATIONS.md](<../whatsapp-business/NOTIFICATIONS.md>). |

`GET /api/whatsapp-usage` requires a company administrator/manager and authorized
`x-company-id` scope. Optional `from`/`to` are inclusive YYYY-MM-DD India dates;
`source`, `status`, and 1-based `page` filter a unified read of usage audits and
native Connect outbound intents. It returns `{rows,summary,page,pageSize:50,timezone}`.
Only metadata is exposed; no tokens, OTP values, signed links or message contents.
See [ARCH-connect-whatsapp.md](<../whatsapp-business/WHATSAPP.md>) for the durable-intent and signed webhook contracts.

WhatsApp manual-only policy: legacy inbound webhook POSTs acknowledge without
replying. Notification cron does not process messages; worker/scanner/process
entry points reject with 409 and automation cannot be enabled. Receipt sends
require same-origin authenticated company access and do not send coupon follow-ups.
The retired coupon send endpoint returns 410. Pending-payment sends now require
same-origin authentication plus a bill in the authorized company. Connect manual
sends and its signed receive-only webhook remain available.
