# Connect Known Issues

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Bugs

| File | Bug |
|---|---|
| `tiktok/getToken.post.ts` | `app_key`/`app_secret` hardcoded in source; hardcoded `x-tts-access-token` header (expired token) |
| `tiktok/getShopName.get.ts` | Same hardcoded credentials; `generateSign` called with wrong args (object instead of path string) |
| `whatsapp/webhook.ts` | `VERIFY_TOKEN = 'markit123'` hardcoded (should be env var); inbound WhatsApp AI reply flow still depends on this token being configured in Meta webhook settings |
