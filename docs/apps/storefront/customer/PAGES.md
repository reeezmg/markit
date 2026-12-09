### `apps/storefront/pages/ecommerce-cms/customers.vue`

Storefront customer CRM. Search and segment the customer list, open a customer detail view, and inspect orders, shopping data (including wishlist), feedback, notes and follow-up tasks. The page can save follow-ups and complete tasks. This is customer activity, distinct from the seller's staff list in `apps/payroll/pages/users/`.

### `apps/storefront/pages/ecommerce-cms/feedback.vue`

Storefront testimonial/feedback manager. Loads feedback and selectable clients, then lets staff create, edit, delete and order feedback with a customer name or linked client, title, message, rating and display status. Requires title/message and either a selected client or customer name. Uses `/api/ecommerce-cms/feedback` and `/api/ecommerce-cms/feedback/clients`.

### `apps/storefront/pages/ecommerce-cms/marketing.vue`

Campaign and automation dashboard. Loads segment counts, campaigns and delivery-job state from `/api/ecommerce-cms/marketing`. Staff can save campaign drafts, queue or cancel campaigns, and configure abandoned-cart and post-purchase automations. The eligible audience is based on confirmed marketing consent; the UI exposes segments such as all, new, repeat, inactive and cart. Queuing schedules delivery work; opening the page does not itself send a campaign.

The authenticated legacy `/marketing` index replaces its empty page with a history-replacing redirect to this workspace. The sidebar-selected company remains the campaign owner.

### `apps/storefront/pages/ecommerce-cms/messages.vue`

Contact-message inbox. Lists messages from customers, tracks their status, allows deletion, and offers email or WhatsApp reply shortcuts only when the message has the relevant contact detail. The reply buttons launch a reply path; changing inbox status is a separate API action via `/api/ecommerce-cms/messages`.

### `apps/storefront/pages/ecommerce-cms/reviews.vue`

Verified-purchase product-review list. Shows product, customer, rating, review text and photos from `/api/ecommerce-cms/reviews`; staff can delete reviews. The page says verified-purchase reviews publish automatically. There is no approve/edit action in this UI.

