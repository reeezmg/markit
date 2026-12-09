# CRM Known Issues

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Consolidated Bug Index

|---|---|
| `apps/crm/pages/client/index.vue` | **Fixed locally (2026-10-06):** bill deletion uses the full owner-scoped service to restore stock and reverse native journals. Client removal marks only its membership inactive, preserving client/bill/account links and financial history. |
| `apps/crm/pages/client/index.vue` | ~~`fromPipeline` param ignored in disconnect — clients not in `prospectClients` not removed from stage~~ **FIXED** — `changePipeline` now disconnects `${fromPipeline}Clients` and stores the flat stage on current-company `CompanyClient.pipelineStatus`. |
