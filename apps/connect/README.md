# Connect

This Nuxt layer owns the Connect shell, WhatsApp and Instagram pages, related
integration endpoints, and existing TikTok backend endpoints. Existing `/connect`
and API URLs are preserved; no new social UI or capability is introduced.

- Route entries: `pages/connect.vue`, `pages/connect/`.
- Page UI and logic: `features/connect/`.
- API handlers: `server/api/`; implementation helpers: `server/features/connect/`.
- Shared notification/authentication infrastructure remains in the host.
- Sidebar visibility and server role/company checks retain their existing behavior.

Read [the app contract](<../README.md>), [WhatsApp](<../../docs/apps/connect/whatsapp-business/WHATSAPP.md>)
and [Instagram](<../../docs/apps/connect/instagram/INSTAGRAM.md>).

## Business documentation

Start with [the connect documentation](../../docs/apps/connect/README.md) and [its source flow](../../docs/apps/connect/ARCHITECTURE.md), then choose one task guide. The generated page index locates files; it does not explain all business rules or authorization.
