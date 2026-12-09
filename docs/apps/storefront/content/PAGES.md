### `apps/storefront/pages/ecommerce-cms/blogs.vue`

Blog management. Lists posts and opens a create/edit form with title, content, image and publication state. The editor supports image upload. It loads and creates posts through `/api/ecommerce-cms/blogs`, updates/deletes individual posts, and uploads images through `/api/upload`. Publishing is controlled by the saved status, not by visiting this page.

### `apps/storefront/pages/ecommerce-cms/faq.vue`

FAQ content manager. Lists questions, answers, order and publication status; creates, edits and deletes entries through `/api/ecommerce-cms/faq`. Both question and answer are required before saving.

### `apps/storefront/pages/ecommerce-cms/gallery.vue`

Gallery manager for storefront photos and videos. Users may upload files or enter supported external image/YouTube links, set the name and display settings, edit entries and delete entries. The page validates media type, file size and URL before saving. It calls the gallery API and upload API; a gallery entry and an uploaded media file are separate concerns.

### `apps/storefront/pages/ecommerce-cms/policies.vue`

Storefront legal/policy content editor. Provides standard policy slots (refund, return, terms, privacy, cookies, shipping and cancellation) plus custom policies. Staff edit text and titles, then save the policy set. This controls storefront content, not legal compliance by itself.

