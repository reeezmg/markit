Storetools internal app documentation. Source paths in backticks are relative to `storetools/`, unless stated otherwise. Start with [this app guide](<../README.md>); shared identity, company scope and settings are in [shared features](<../../../shared/README.md>).

# Connect / Instagram

`/connect/instagram` is a separate Connect sidebar page beside WhatsApp Business.
The shared `apps/connect/pages/connect.vue` shell owns the form company selector and remounts
`InstagramWorkspace.vue` when the authorized company changes. The sidebar and APIs
use the existing administrator/manager policy. Connect remains opt-in under
Settings → Sidebar; hiding the menu does not change API authorization.

## Initial scope and deployment boundary

This iteration implements Instagram Login, a refreshable customer inbox, text
replies, signed messaging webhooks, account notification subscription, manual token
renewal and local disconnection. Conversations and the latest
20 message details are fetched from Meta when the operator refreshes or opens a
thread. Attachment-only messages direct the operator to Instagram. There is no
local inbound message-content archive, background token renewal, publishing,
comment moderation, CRM conversion or order creation yet. Webhook metadata does
not replace API inbox reads or push updates to an open browser tab.

`schema.zmodel` owns `InstagramConnection` and `InstagramReply`. The prepared SQL
`prisma/migrations/20261129140000_connect_instagram/migration.sql` is **not applied**.
Webhook metadata adds `InstagramWebhookEvent` through the separately prepared
`20261129153000_instagram_webhooks` migration, also **not applied**. Apply it after
the base Instagram migration, only with explicit authorization.
Application requires separate explicit authorization under `AGENTS.md`. Runtime
schema probes are SELECT-only; missing tables disable connection and show a setup
notice. Generated Prisma schema/client files are not manually changed. These raw
pg APIs do not require the new models in the active generated client; use the
normal generation workflow during deployment preparation.

## Operator setup

Use [Instagram API with Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login),
not the WhatsApp Embedded Signup configuration. Add Instagram to the Meta Business
app and open **Instagram → API setup with Instagram login → Business login settings**.
Use the **Instagram App ID and Instagram App Secret** shown there; these may differ
from the parent Meta app credentials. Accounts must be professional Business or
Creator accounts. A linked Facebook Page is not required for this login route.

Copy the entries in [instagram.env.example](instagram.env.example) into the private server environment:

| Variable | Purpose |
|---|---|
| `INSTAGRAM_APP_ID` | Instagram client ID for OAuth |
| `INSTAGRAM_APP_SECRET` | Instagram client secret; server only |
| `INSTAGRAM_ENCRYPTION_KEY` | Separate stable random secret, at least 32 characters |
| `INSTAGRAM_REDIRECT_URI` | Exact HTTPS callback URL ending `/api/connect/instagram/callback`, without query, fragment or credentials |
| `INSTAGRAM_GRAPH_VERSION` | Optional Graph version, defaults to `v27.0` |
| `INSTAGRAM_VERIFY_TOKEN` | Separate random webhook verification string; enter the same value in Meta and the deployed server environment |

Register that exact callback in Instagram Business Login's OAuth redirect URIs.
Launch Connect from the same HTTPS origin, including for development through an
HTTPS development host. A production redirect must not be paired with a localhost
login launch: its secure state cookie belongs to the launching site. Restart Nuxt
after environment changes. No credential is returned in status or inbox responses.

Request only `instagram_business_basic` and `instagram_business_manage_messages`.
Test with an eligible professional account and the appropriate app/tester roles;
serving accounts the operator does not own/manage requires Advanced Access and App
Review. Before production messaging rollout, deploy and configure the webhook below
and complete the related Meta setup/review. The inbox still uses manual API refresh.
See [Business Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login)
and [messaging requirements](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api).

## Login and company ownership

`POST start` requires the existing same-origin Connect authorization. It creates a
10-minute encrypted HttpOnly/Secure/SameSite=Lax cookie bound to user, company and
random state, and returns the official Instagram authorization URL. Redirect URI
origin must equal the launching origin. The callback consumes the cookie, checks
state, authenticated user, administrator/manager role and current company access,
then exchanges the code server-side for a short token and a long-lived token.
Both flat and `data[0]` Meta token/profile responses are supported. Required granted
permissions, token expiration and professional account type are validated.

The authoritative profile identifier is `user_id`, distinct from the app-scoped
`id`. The account is stored with encrypted credentials, expiration and refresh time.
One account belongs to one company; one company has one account. Renewal must keep
the same account. A company advisory lock and unique constraints enforce ownership.
Callback redirects contain only an outcome and authorized company, never the code,
token or arbitrary upstream error. Error callbacks use a generic failure outcome.

## Inbox and sending

The graph host is fixed to `graph.instagram.com`. Reads return sanitized metadata
and opaque pagination cursors; upstream pagination URLs may contain tokens and are
never returned. Before reading a thread, the backend resolves it through the
connected account's conversations edge filtered by customer ID. Browser-supplied
conversation IDs are never sufficient proof of account ownership.

Replies require a verified incoming customer message within the last 24 hours,
using the latest 20 message details returned by Meta. If the window cannot be
verified, sending is blocked. This deliberately does not use ad-specific extended
windows or Human Agent tags. Text is limited to 1,000 UTF-8 bytes on the server;
the textarea also limits character input. No arbitrary-username or bulk messaging.

`InstagramReply` persists an intent before sending. Request ID is bound to the
connection, conversation, recipient, text and initiating actor. Reusing it returns
the original status without sending again; changed payloads return 409. `PENDING`
and `UNKNOWN` intents are never automatically retried. A connection row lock
serializes sending with renewal/disconnection. Meta acceptance is `ACCEPTED`, not
delivery confirmation. The UI keeps that attempt locked until the operator
explicitly starts another message. Interrupted attempts may remain `PENDING` and
must be checked in Instagram; no automatic recovery resends them.

Token renewal requires an unexpired token older than 24 hours since last issue or
refresh, following Meta's long-lived token rules. Expired accounts must reconnect.
Disconnect works even after token expiry, clears the saved credential, and keeps
reply audit history. It does not revoke Meta grants; operators can remove the
application in Instagram website permissions.

## API surface

All seller actions are under `/api/connect/instagram/:action` with the authorized
`x-company-id` context. Mutations require same-origin requests; automatic HTTP
retries are disabled in the workspace.

| Action | Method | Contract |
|---|---|---|
| `status` | GET | Configuration/schema readiness and public connection metadata |
| `start` | POST | Official OAuth URL and secure state cookie |
| `callback` | GET | Meta callback; verifies state/user/company, saves credential and redirects |
| `conversations` | GET | Recent conversations; optional `after` cursor |
| `messages` | GET | `conversationId`, `recipientId`; verifies account ownership and reply window |
| `reply` | POST | `requestId`, `conversationId`, `recipientId`, `text`; persists send intent |
| `refresh` | POST | Renews an eligible long-lived token |
| `disconnect` | POST | Disables connection and erases saved token |
| `subscribe` | POST | Connected-account `subscribed_apps` subscription for `messages,messaging_seen` |
| `webhook` | GET/POST | Public verification challenge and signed event delivery; separate from seller authentication |

Implementation: `apps/connect/features/connect/instagram/components/ConnectInstagramWorkspace.vue`,
`apps/connect/server/features/connect/instagram/connect-instagram.ts`, `apps/connect/server/api/connect/instagram/[action].ts` and
`callback.get.ts`. The shared `connectCompany` guard is currently reused from
`apps/connect/server/features/connect/whatsapp/connect-whatsapp.ts`; credential crypto is reused with a distinct
Instagram key/domain label. No WhatsApp sender/configuration values are reused.

## Webhook setup and event handling

Configure Meta's **Instagram → API setup with Instagram login → Configure
webhooks** callback as `https://<markit-host>/api/connect/instagram/webhook` and
enter the deployed `INSTAGRAM_VERIFY_TOKEN` value. This is distinct from the OAuth
callback. Client certificates are not required by this handler. Verification GETs
require subscribe mode, the matching nonempty token and a numeric challenge;
they return the exact challenge as plain text with no database dependency.

Select `messages` and `messaging_seen` in the Meta app dashboard. After completing
Instagram login in Markit, open Instagram **Settings → Enable messaging
notifications** to subscribe that professional account through
`graph.instagram.com/<account>/subscribed_apps`. Meta must confirm `success:true`;
the application does not infer successful delivery from subscription alone.
Use Meta's Test action and a real test DM, then check **Refresh notification
status** for the last persisted event's receipt time. Meta's webhook documentation
requires Live mode for app-user notifications and the appropriate access level;
switching Live alone does not grant missing permissions or Advanced Access.
See [Meta webhook setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup).

`apps/connect/server/api/connect/instagram/webhook.ts` verifies `X-Hub-Signature-256` with
HMAC-SHA256 over the exact raw bytes using `INSTAGRAM_APP_SECRET`. Requests are
bounded to 2 MB and 2,000 combined entries/events. Invalid signatures return 401;
malformed supported envelopes return 400. There is no seller-session dependency,
no Meta API call and no automatic reply in this public handler.

`apps/connect/server/features/connect/instagram/instagram-webhook.ts` accepts Instagram Login messaging envelopes
(object or a batch of objects). It records MESSAGE, ECHO, DELETED and SEEN events
with a message ID and valid millisecond timestamp. At least one sender/recipient
must match the envelope's professional account. Message text, media URLs, customer
IDs, and raw payloads are not stored. Comment/other unsupported events and malformed
individual records are ignored. Entry-account routing resolves only active saved
connections. Unknown/disconnected accounts are acknowledged without persistence.

Event IDs hash the normalized account, event kind, message ID and timestamp, so
duplicate deliveries/JSON formatting changes cannot duplicate metadata. Connection
row locks serialize event storage with disconnect; multi-account batches lock in
account order. The handler acknowledges only after commit, and persistence/setup
failures return non-2xx so Meta can retry. Supported event processing requires all
three prepared Instagram tables; GET verification does not. Reply status remains
API acceptance/uncertainty; the metadata event store does not assert delivery or
read receipts on outbound audit rows.

## Verification

`npm run test:connect-instagram` runs focused TypeScript, HTTP handlers with mocked
Meta/pg, and the actual Vue workspace in Chromium. Tests cover role/company/CSRF
checks, state mismatch and replay, permission denial, encryption, account ownership,
conversation ownership, UTF-8 bounds, closed windows, send deduplication, uncertain
results, renewal, expiry, disconnection and company-scoped browser requests.
`tests/instagram-webhook.test.ts` covers verification without a schema, exact-byte
signatures, duplicate delivery, account routing, unsupported events, metadata-only
storage, size bounds and failure responses. Browser coverage includes subscription.
The browser runner also supports mobile dimensions via `PRINT_TEST_WINDOW_SIZE`.
Tests perform no live Meta calls or database writes/DDL. Real OAuth remains
unverified until operator credentials and database setup are available.
