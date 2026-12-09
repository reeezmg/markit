# Connect architecture

Connect is the seller's company-bound external communication app. It provides WhatsApp and Instagram workspaces; the source also contains TikTok backend routes. An existing backend route does not imply a complete new channel UI.

## Trace a WhatsApp action

1. [WhatsApp route](../../../apps/connect/pages/connect/whatsapp.vue) is a thin wrapper around [ConnectWhatsAppWorkspace](../../../apps/connect/features/connect/whatsapp/components/ConnectWhatsAppWorkspace.vue).
2. The workspace calls `/api/connect/whatsapp/:action`. [Action dispatcher](../../../apps/connect/server/api/connect/whatsapp/[action].ts) combines the action with the HTTP method and uses the shared connection helpers; inspect the exact branch for body limits, credential access and allowed operations.
3. [connectCompany](../../../apps/connect/server/features/connect/whatsapp/connect-whatsapp.ts) requires authenticated admin/manager access, authorizes the selected company and enforces same-origin non-GET requests. It returns company/user context rather than trusting an arbitrary request company.
4. The same helper file provides `ensureConnectSchema`. Despite its name, the reviewed implementation probes existing tables with SELECT and reports missing setup. Do not convert request readiness into schema installation.
5. `/status` reports setup/configuration/schema readiness and public connection data. Missing setup is a configuration state, not permission for an agent to invent credentials or run DDL.

## Instagram and notifications

[Instagram dispatcher](../../../apps/connect/server/api/connect/instagram/[action].ts) reuses company access and dispatches connection, conversation and reply work through Instagram-specific helpers. OAuth callbacks and webhooks have their own route files; inspect their verification paths before changing them rather than routing them through a UI-only action.

[Notification cron](../../../apps/connect/server/api/cron/whatsapp-notifications.get.ts) authenticates the operator request and returns `disabled: true`, `manualOnly: true`, with no results. Historical automation setup notes in [notifications](<whatsapp-business/NOTIFICATIONS.md>) do not enable automatic sending. Preserve the explicit manual-sending policy unless a separate change is requested.

## Where to edit

| Task | Start |
|---|---|
| WhatsApp workspace UI | Wrapper and workspace above, then its generated page guide |
| WhatsApp onboarding, connection, template or message action | Action dispatcher and [WhatsApp contracts](<whatsapp-business/WHATSAPP.md>) |
| Instagram account/inbox/reply lifecycle | Instagram dispatcher and [Instagram contracts](<instagram/INSTAGRAM.md>) |
| Signed external callback/webhook behavior | The channel's separate callback/webhook source and security helpers |
| Usage/notification policy | [Notifications](<whatsapp-business/NOTIFICATIONS.md>), channel APIs and manual-only cron |

Keep tokens server-side and company-bound; environment examples document variable names, not working credentials. Representative verification sources: [tests/connect-whatsapp.test.ts](../../../tests/connect-whatsapp.test.ts), [tests/connect-instagram.test.ts](../../../tests/connect-instagram.test.ts). This review sent no external messages and executed no provider setup or database application.
