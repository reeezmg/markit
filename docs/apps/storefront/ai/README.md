# AI

This folder follows **storefront → AI** in the Storetools sidebar.

## Screens

| Sidebar page | URL | Source entry |
|---|---|---|
| Markit Bots | `/ai/bots` | [apps/storefront/pages/ai/bots.vue](../../../../apps/storefront/pages/ai/bots.vue) |
| Usage | `/ai/usage` | [apps/storefront/pages/ai/usage.vue](<../../../../apps/storefront/pages/ai/usage.vue>) |
| Models | `/ai/models` | [apps/storefront/pages/ai/models.vue](<../../../../apps/storefront/pages/ai/models.vue>) |

## Read for this area

- [MODELS-AND-USAGE](<MODELS-AND-USAGE.md>)
- [Markit Bots preview](#markit-bots-preview)

Read the matching topic, then inspect its page, feature component and selected API handler. The menu controls presentation; permissions and company scope must be checked in the server implementation.

## Markit Bots preview

Open **Storetools → AI → Markit Bots** to switch among sample bot profiles and preview their conversations. **New bot** opens a role picker with Store assistant, Storefront designer and Inventory helper roles. Customize the parcel mascot's shell color, display and eyes, and use **Rotate preview** to view the parcel from different angles. The active bot can be edited from its conversation header.

Each bot keeps its own message draft when you switch profiles. Profiles, drafts and outgoing preview messages live in page memory and reset on reload. Access follows the existing Storefront staff rules with the `storefront.bots.view` grant. Bot replies are disabled in the preview. [Workspace source](../../../../apps/storefront/features/ai/bots/components/MarkitBotsWorkspace.vue)
