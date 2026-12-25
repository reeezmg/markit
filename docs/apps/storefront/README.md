# Storefront / Storetools tab

The seller ecommerce workspace: CMS, storefront source/editor, AI provider pages, order fulfilment and shipping. The customer-facing storefront and Builder are separate applications.

For another app or an ambiguous feature, use [the app contents and keyword index](<../../ARCH-INDEX.md>).

## Browse like the sidebar

| Sidebar group | Documentation folder | Pages |
|---|---|---|
| Storefront Editor | [storefront-editor/](<storefront-editor/README.md>) | Storefront Editor |
| Content | [content/](<content/README.md>) | FAQ, Blogs, Gallery, Policies |
| Customer | [customer/](<customer/README.md>) | Messages, Customers, Marketing, Feedback, Product Reviews |
| Commerce | [commerce/](<commerce/README.md>) | Payment, Shipping |
| Orders | [orders/](<orders/README.md>) | Orders, Pickup, Failed deliveries, Requests, Returns, Exchange |
| AI | [ai/](<ai/README.md>) | Markit Bots, Usage, Models |
| Settings | [settings/](<settings/README.md>) | Delivery options and order request policies |

The table follows the full admin menu with invoicing, after-sales and staff tracking enabled. Visibility varies with plan, role, workflow, head-office capability and saved preferences. Simplified menus can flatten or omit these groups. All apps here are internal Nuxt layers, not mobile apps or separate deployments.

## Start a change

1. Open the matching sidebar folder above.
2. Read the relevant topic and [the app request flow](ARCHITECTURE.md).
3. Follow the actual source entry and its handler. [PAGES.md](PAGES.md) is the generated route/API inventory, not a permission or runtime contract.

- [Technical, cross-group and historical references](reference/README.md)

## Ownership and maintenance

The labels and routes come from [buildSidebarMenu](../../../utils/sidebar-menu.ts); nested Sales and Finance links come from its imported catalogs. Keep folder names and this table aligned when navigation changes. Shared identity, companies, clients, login and settings remain under [shared features](<../../shared/README.md>). Sidebar shortcuts do not transfer implementation ownership.

Detailed guides retain prior operational history; dated migration or adoption notes do not authorize another run. Verify behavior against current code before editing.
