Storetools internal app documentation. Source paths in backticks are relative to `storetools/`, unless stated otherwise. Start with [this app guide](<../README.md>); shared identity, company scope and settings are in [shared features](<../../../shared/README.md>).

# Connect / WhatsApp Business

## Usage logs

Connect > WhatsApp > Usage is company-scoped and available to administrators and
managers through `GET /api/whatsapp-usage`. It includes manual receipt sends,
pending-payment reminders, ecommerce login OTPs, existing Connect outbound intents
and older invoice audit records. Filters use inclusive India calendar dates, source
and result; rows are paginated in groups of 50 with a current-page CSV export.
Attempt/delivery/failure/unconfirmed counts apply to the selected filters, not billing.

`apps/connect/server/features/connect/whatsapp/whatsapp-usage.ts` persists shared-sender intent
metadata in the existing `accountant_v2_accountant_audit` table with resource
`whatsapp-usage`; no schema installation is needed. Metadata records the source
record, actor, recipient, template, sender phone ID, UTC times, safe error codes,
Meta message ID and delivery-event history. All receipt bills are tracked, including
bills without an invoice code. Existing invoice-list send tracking is retained and
linked by usage ID to avoid counting it twice. Native Connect sends use their
existing durable `connect_whatsapp_messages` records; recording-company scope is
preserved. Usage responses never expose native message content or credentials.

Receipt/reminder/OTP sends stop before Meta if initial logging fails. `ACCEPTED`
means a message ID was returned; a timeout or missing ID is `UNKNOWN`, with no
retry. A failed final log update leaves the durable intent visible and reports a
tracking warning. `PENDING` is not proof of sending or delivery. Older missing
metadata stays missing; unrecorded past sends cannot be reconstructed.

Both signed webhook routes can update shared-sender usage by Meta message ID and
sender phone ID. Replayed status/time pairs are ignored, older sent/failed events
cannot downgrade delivered/read state, and safe Meta pricing category/billable flags
are retained where supplied. Native Connect receipts also retain event history.
The legacy webhook verifies `WHATSAPP_APP_SECRET` before processing non-empty
POSTs; neither webhook sends a reply. Meta must point its callback to one of these
deployed routes for delivery updates; usage logging alone does not change subscriptions.

The ecommerce API uses the same audit contract in `api/app/whatsapp_usage.py`.
Customer identity and `{company_id}` are passed from its OTP route. OTP values,
message bodies, signed receipt links and tokens are excluded from usage records.
Exact costs are not inferred from counts or template names; use Meta billing.

## Manual sending policy

WhatsApp is manual-only. The legacy `/api/whatsapp/webhook` verifies signed status payloads and acknowledges
inbound messages without AI, media processing or replies. The signed Connect webhook still
records inbound messages, delivery receipts and opt-outs without replying.
The notification cron is a no-op; scanner, processor and delivery entry points
reject with 409 before database/provider access. Saved settings cannot enable
automation, quote sharing never queues it, and the notification UI disables it.
Receipt Send sends one receipt only; automatic coupon follow-ups are removed and
the old coupon endpoint returns 410. Manual receipt and pending-payment routes
require a same-origin request, authentication and authorized source-company scope.
Connect manual sends retain their existing consent, origin, scope and deduplication checks.
Express WhatsApp OTP sends remain disabled (503). Customer-requested ecommerce
API login OTPs are enabled as an explicit exception. These
changes require deploying the relevant services; existing Meta subscriptions are
not modified by a local edit.

The notification sections below describe the retained feature data/configuration,
not an available automatic delivery path.

`layouts/default.vue` shows **Connect** in expanded and collapsed sidebars for
administrators/managers when the company selects it and WhatsApp Business under
Settings → Sidebar. Connect defaults to disabled; direct access remains at
`/connect/whatsapp`. See [SIDEBAR.md](<../../../architecture/SIDEBAR.md>). `apps/connect/pages/connect.vue`
owns the single-company form scope and company selector; the workspace inherits
that scope and remounts on company changes. A company administrator or manager is required in
both the page and every seller API. Direct access is independent of the plan menu.
`apps/connect/features/connect/shell/utils/connect-access.ts` supplies the shared page/API role policy. Staff, billers,
accountants and investors do not receive Connect access. Company authorization
remains enforced independently of this role check.

Implementation: `apps/connect/features/connect/whatsapp/components/ConnectWhatsAppWorkspace.vue`,
`apps/connect/features/connect/whatsapp/utils/whatsapp-template-inputs.ts`,
`apps/connect/server/features/connect/whatsapp/connect-whatsapp.ts`, `apps/connect/server/features/connect/whatsapp/connect-whatsapp-security.ts`,
`apps/connect/server/api/connect/whatsapp/[action].ts`, and the separate signed webhook route.

## Current deployment boundary

This is a local implementation. The prepared migration
`prisma/migrations/20261103120000_connect_whatsapp/migration.sql` has **not** been
applied by this work. It needs separate explicit database authorization under
`AGENTS.md`. Request handlers never create or alter database structures. The status
endpoint reports `schemaReady:false` until both prepared tables exist; other routes
return a setup error. Live read-only inspection confirmed both tables already exist
in the configured environment; this work applied no migration. Live validation with
the existing sender credential discovered its configured number and created/read
back a Utility template in Meta (initial status `PENDING`). A company connection
using the verified existing sender was saved with its prior state backed up; the
stored credential was decrypted and used to create/list a receipt template for
that company. No real message has been sent during validation.

The authoritative schema is `schema.zmodel`. Generated Prisma schema/client output
is not hand edited. New runtime queries use the existing raw `pg` pool and do not
require the new models in the generated client. Run the normal schema generation
workflow when preparing deployment, independently of database application approval.

## Operator configuration

Set these private server environment variables in local `.env` and in the hosting
environment. Restart Nuxt after changing them. No App Secret, business token or
encryption key belongs in public Nuxt configuration or source control.

| Variable | Purpose |
|---|---|
| `WHATSAPP_APP_ID` | Meta developer app ID; returned to the signup SDK |
| `WHATSAPP_APP_SECRET` | App secret; token inspection/code exchange and webhook HMAC |
| `WHATSAPP_SIGNUP_CONFIG_ID` | Facebook Login for Business configuration ID; required only for Embedded Signup, not existing-token connection |
| `WHATSAPP_ENCRYPTION_KEY` | Dedicated random secret of at least 32 characters; AES-256-GCM credential/cookie encryption |
| `WHATSAPP_VERIFY_TOKEN` | Optional verification token for the receive-only legacy webhook; falls back to `WHATSAPP_CONNECT_VERIFY_TOKEN` |
| `WHATSAPP_CONNECT_VERIFY_TOKEN` | Random webhook verification string; enter the same value in Meta |
| `WHATSAPP_GRAPH_VERSION` | Optional Graph API version, default `v25.0`; keep compatible with the Meta app |
| `WHATSAPP_NOTIFICATION_ORIGIN` | Public Markit HTTPS origin for automatic invoice/quote links; no path or credentials |
| `WHATSAPP_RECORDING_MODE` | Optional `true` for local video recording: all authorized companies use the existing environment sender; disabled in production and on non-loopback hosts |

Generate secrets through the hosting secret manager or a cryptographically secure
generator. Keep the encryption key stable and backed up securely; changing it
requires reconnecting credentials encrypted under the former key. Neither secret is
printed by the setup UI. The status endpoint returns only readiness booleans and
the public App ID/configuration ID/version.

In the Meta App Dashboard:

1. Configure the business app's WhatsApp product and Facebook Login for Business
   Embedded Signup configuration. Copy its **configuration ID**, distinct from the
   App ID, into `WHATSAPP_SIGNUP_CONFIG_ID`. Use Meta's currently supported signup
   configuration/variation. The browser launches configuration-based signup using
   `response_type:code`, `override_default_response_type:true`, and `extras.version:v4`.
   A mounted `message` listener accepts `WA_EMBEDDED_SIGNUP` / `FINISH` events
   only from `https://www.facebook.com` during an active attempt. Numeric WABA
   and phone IDs are held in memory and sent with the code. The callback waits
   up to 1.5 seconds for a late session event, then falls back to token grant
   discovery. The listener is removed on unmount; session IDs are cleared after
   each attempt.
2. Configure the production Markit HTTPS domain, allowed JavaScript SDK domains,
   app domains and any OAuth URLs required by the chosen Meta configuration. Use
   the App Dashboard's generated configuration/settings for the deployed origin.
3. Configure the WhatsApp webhook callback as
   `https://<markit-host>/api/connect/whatsapp/webhook`, with the configured verification
   token, and enable the **messages** field. The older `/api/whatsapp/webhook` is
   a separate shared-sender/AI integration; do not point tenant traffic there.
4. Complete business verification, app settings (icon/category/privacy policy),
   Tech Provider access verification and required permission review in Meta. Test
   during development with app-role users and eligible test business assets; normal
   customer availability is controlled by Meta's app mode and granted access.
5. Use Connect > WhatsApp > Overview to authorize each company. After authorization,
   select its granted phone number and finish. In Settings subscribe the app to that
   WABA. Register a verified number with its six-digit two-step PIN if required for
   its onboarding path; coexistence has separate Meta requirements and must not be
   assumed to need ordinary `/register`. Complete payment setup in WhatsApp Manager.
6. Create a template, wait for Meta approval, send it to an opted-in recipient and
   refresh activity for real delivery receipts. Have the recipient reply before
   testing free-form text.

References checked for the implementation: [Meta's official WhatsApp API workspace](https://www.postman.com/meta/whatsapp-business-platform/overview),
[Embedded Signup collection](https://www.postman.com/meta/whatsapp-business-platform/documentation/du6gzjv/embedded-signup),
[template management collection](https://www.postman.com/meta/whatsapp-business-platform/folder/huymv7d/templates).
Meta developer documentation pages returned HTTP 429 during this session, so the
live dashboard's selected configuration must be verified during real signup testing.

## Onboarding and tenant boundaries

All seller endpoints use the authenticated admin/manager plus `assertCompanyAccess` on
`x-company-id` (or query/session fallback). Mutations require a same-origin browser
Origin header. Responses use `Cache-Control:no-store`. Never trust a browser-supplied
WABA or phone ID as proof of access.

Existing-account setup uses **Overview > Connect an existing business account**.
Enter a token issued to the configured Meta app and its WhatsApp Business Account ID
from Meta API Setup or WhatsApp Manager (not the phone ID or portfolio ID). This
path requires App ID, App Secret and a 32-character encryption key, but no Embedded
Signup configuration. `status.manualConfigured` reports this readiness separately
from `configured`, which includes signup and webhook configuration. The form opens
automatically when Embedded Signup is unavailable. Existing receipt environment
credentials are not automatically assigned to any company or exposed to browsers.

For a local video recording, `WHATSAPP_RECORDING_MODE=true` shares the already
connected `WHATSAPP_PHONE_ID` / `WHATSAPP_BUSINESS_ACCOUNT_ID` account across all
companies the signed-in admin/manager is authorized to access. Requests use
`WHATSAPP_TOKEN` from the server environment. This mode requires the sender to have
one existing active connection; it does not create a connection for every company
or relax the unique-account database constraints. Restart Nuxt after toggling it.
It is ignored when `NODE_ENV=production` or the request hostname is not loopback.

The workspace identifies the shared recording account and enables templates and
approved-template sends immediately. Account lifecycle, profile writes and
notification automation are unavailable in this workspace mode; free-form replies
are rejected. Templates are shared Meta assets. Recording message intents retain
their company in `content._recordingCompanyId`, which is never sent to Meta.
History and pagination filter by this marker; ordinary history excludes recording
messages. Consent, template approval, durable intents, deduplication and delivery
status processing still apply. Disable the flag to return to company-owned setup.

In Meta's new account model, templates and webhook subscriptions belong to the
**Messaging account**; the existing WABA ID remains its ID. Meta Business Suite
separates Messaging Accounts from WhatsApp Accounts (phone identity). See
[Meta account model updates](https://developers.facebook.com/documentation/business-messaging/whatsapp/account-model-evolution/).
The API paths remain unchanged. Graph code `100` / subcode `2388339` now produces
an explicit unsupported-account error directing the operator to check the Messaging
account ID and token access, rather than reporting only a generic rejection.

`start` creates a 10-minute, company/user-bound nonce in an AES-GCM encrypted,
HttpOnly, SameSite=Lax cookie. `exchange` trades the SDK authorization code on the
server, or accepts an app-admin testing token. Token inspection must report validity,
the configured app ID and both WhatsApp permissions. Embedded Signup discovers
accounts from granular grants when session IDs are unavailable. Both signup
codes and existing system-user tokens accept an explicit `wabaId`; it must match
granular grants when present, and its `phone_numbers` edge must succeed with that
token. Optional `phoneId` must belong to that account and narrows the selection.
The selected account and optional phone are retained in the encrypted pending
cookie; `finish` revalidates the phone numbers and enforces the selected phone
before saving. The browser receives only account/phone metadata. Pending tokens
remain in the encrypted cookie; permanent tokens are encrypted in PostgreSQL.
Credential length is bounded to keep the pending cookie within browser limits.

One company has one WABA/phone connection. WABA and phone IDs are globally unique
among Markit connections, preventing two companies from sharing templates or inbound
traffic accidentally. Reauthorization and reconnect retain the same number and
history. Replacing a company's number is deliberately rejected; number migration
and multiple numbers per company require a separate lifecycle design.

Disconnect unsubscribes this app from the company's WABA and then removes its
stored credential, marking the connection inactive. A failed unsubscribe retains
the credential so the admin can resolve/retry it. Disconnect preserves historical
messages; it does not delete the customer's Meta account, number or templates.

## Workspace and API contracts

All paths below use `/api/connect/whatsapp/` and require an authenticated company
admin or manager except the public signature/verification-protected webhook.

| Action | Method | Behavior |
|---|---|---|
| `status` | GET | Configuration/schema readiness and public connection metadata |
| `start` | POST | Start a company/user-bound signup attempt |
| `exchange` | POST | `{state,code,wabaId?,phoneId?}` or `{state,accessToken,wabaId?,phoneId?}`; validate token, account grants and account/phone ownership; explicit account ID supports tokens without granular grants |
| `finish` | POST | `{state,wabaId,phoneId}`; persist selected, revalidated connection |
| `subscribe` | POST | Subscribe this app to the WABA; dashboard messages-field setup is still required |
| `register` | POST | `{pin}`; Cloud API number registration, PIN never persisted |
| `health` | GET | Live phone quality/verification/platform metadata and app subscriptions |
| `profile` | GET/POST | Read/update about, address, description, email and up to two websites |
| `templates` | GET | WABA template status/components/rejection reason; opaque `after` cursor |
| `templates` | POST | `{name,language,category,components}`; real Meta submission |
| `templates` | PUT | `{id,name,language,category,components}`; scoped template edit |
| `templates` | DELETE | `{id}`; scoped specific template/language deletion after UI confirmation |
| `messages` | GET | Latest 50 messages; `before` record cursor for older history; available after disconnect |
| `messages` | POST | `{requestId,to,type,templateId?,components?,text?,consent:true}` |
| `disconnect` | POST | Unsubscribe, erase credential, retain history |
| `webhook` | GET/POST | Meta challenge verification / exact raw-body HMAC validation and event ingestion |

Templates support the basic text/numbered-variable builder and a complete components
JSON editor for more complex formats. Meta validates headers, media handles,
authentication formats and buttons. Existing templates edit their complete components;
name/language are immutable. All template edit/delete/send IDs are verified through
the connection's WABA edge. List responses strip Meta paging URLs because those can
contain access tokens. Send verifies current `APPROVED` status and uses the template's
server-fetched name/language. The Messages form derives inputs from the selected
template using `apps/connect/features/connect/whatsapp/utils/whatsapp-template-inputs.ts`; it has no advanced-parameters
checkbox or send-components JSON editor. Header/body text variables (numbered and
named) receive text fields with sample placeholders. Image/video/document headers
receive a public HTTPS media URL input, documents also offer an optional filename,
and location headers receive latitude/longitude/name/address fields. Dynamic URL
buttons and copy-code buttons receive their own values; static URL/phone/quick-reply
buttons appear as labels without unnecessary inputs. Authentication templates use
one verification-code input for both the message and its OTP button. Named values retain
`parameter_name`; buttons preserve their original zero-based index. Switching
templates clears entered values. Missing required values, invalid media URLs and
out-of-range coordinates are rejected before sending. Specialized components such
as carousels/Flows without a supported form show an explanation and disable sending
instead of asking users to construct JSON or submitting incomplete parameters.
Starting another intentional send also clears the consent confirmation.

## Messaging and webhook guarantees

Recipients are full international numbers; country codes are never silently added.
Each send records an admin consent attestation/time; this is evidence of the admin's
confirmation, not an independently verified opt-in register. Businesses must maintain
their underlying consent records. Free-form text requires a signed inbound message
for that recipient/connection within 24 hours, checked against database time.

An outbound intent is inserted before contacting Meta. A client request UUID dedupes
repeated submissions; reusing it with different content is rejected. The browser
never automatically retries a send. `ACCEPTED` means Meta returned a message ID;
only webhooks confirm `SENT`, `DELIVERED`, `READ` or `FAILED`. Ambiguous network or
persistence errors become `UNKNOWN`; process interruption can leave `PENDING`. These
states must be investigated before another intentional send. Manual sends have no
automatic retry. The separate customer notification outbox also retains uncertain
sends without automatically repeating them.

External mutation actions, send, disconnect and message webhook ingestion lock the connection row. Receipts
cannot overtake the accepted-send transaction. Webhooks resolve both WABA and phone
ID to an active connection. Meta message IDs are unique and duplicate inbound
deliveries do nothing; receipt ranking prevents old sent/failed notifications from
downgrading delivered/read messages. Only text/media metadata is stored for inbound
messages; attachments are not downloaded or displayed. Template approval status is
refreshed from Meta rather than persisted by a template webhook. Activity refresh is
manual. This feature does not invoke the existing shared-number AI responder or
replace billing/coupon/OTP routes.

Message content and recipient numbers are business data. Disconnect retains them;
company deletion cascades through the connection/message foreign keys. No separate
retention timer or bulk campaign automation is included. Customer notification
permissions and STOP processing are described below. Manual invoice sends continue using the older shared sender. OTP and automatic
customer notification sends are disabled.

## Automatic customer notifications

Automatic delivery is disabled. The Notifications tab in
`apps/connect/features/connect/whatsapp/components/ConnectWhatsAppNotifications.vue` retains
client permission records, installation bookings and historical delivery activity.
Event/template controls and Process notifications now are disabled. The settings
API always reports `manualOnly:true` and `enabled:false`, and rejects activation.
The cron acknowledges authorized runs without processing; scanner, processor and
delivery functions reject before accessing the database/provider. Quote sharing
never queues a message. There is no automatic worker send implementation.

The existing `WhatsAppNotification*` and `WhatsAppInstallationAppointment` models
remain authoritative in `schema.zmodel`; this policy requires no schema changes.
Client permissions keep an international recipient and saved client-phone
fingerprint. Signed STOP/UNSUBSCRIBE still revokes permissions once per incoming
Meta ID. The signed webhook stores inbound messages/statuses without replying.

See [retained notification data and historical setup](<NOTIFICATIONS.md>).
`npm run test:whatsapp-notifications` checks manual-only enforcement, signed
webhook processing, manual sends, authorization and the disabled controls in Chromium.

## App Review recording

Use the real connected account and actual recipient WhatsApp UI for recordings;
test fixtures and fake receipts are not submission evidence.

- Messaging permission: show login/company selection, Connect > WhatsApp > Messages,
  choose an approved template, fill recipient/variables, confirm opt-in and send.
  Show the returned message ID and the same message received in WhatsApp Web/mobile.
  Delivery receipts strengthen operational evidence but do not replace the recipient UI.
- Management permission: record a separate video opening Templates, creating a unique
  template with samples, submitting it to Meta and refreshing to show the saved ID/status.
  Show Embedded Signup/account selection if requested by Meta's review instructions.
- Complete Meta's required API tests, wait for dashboard test-call visibility, and attach
  the requested videos/instructions/test credentials in App Review. The app cannot
  submit the review or guarantee permission approval automatically.

## Validation

`npm run test:connect-whatsapp` runs isolated Vue/server type checking, encryption/
signature/validation checks, real local HTTP handlers with an in-memory SQL adapter
and mocked Meta API, and a headless Chrome workflow using the actual Nuxt UI controls.
It covers onboarding, company boundaries, template submission, approval checks,
consent, send deduplication, uncertain responses, receipt replay, reply-window
enforcement, history and disconnect. It performs no database writes, schema changes
or real Meta calls. Real Meta signup, billing, registration, deployment and delivery
still require the operator configuration and separately approved migration.
