Storetools internal app documentation. Source paths in backticks are relative to `storetools/`, unless stated otherwise. Start with [this app guide](<../README.md>); shared identity, company scope and settings are in [shared features](<../../../shared/README.md>).

### Products (`/products`)

The ERP access form has branch grants for product viewing, editing and deletion,
along with separate viewing and maintenance grants for categories, brands,
collections and package dimensions. Stock levels, stock adjustments and branch
transfers have their own grants. Changing existing initial quantities requires
stock-adjustment access. Posting a branch transfer also requires the transfer
grant for both stores and existing head-office authority.

#### Stock Adjustment (`/products/stock-adjustment`)

1. Open **Products → Stock Adjustment** with the branch's adjustment history grant. Posting requires the separate stock adjustment grant. Administrators receive both by default.
2. Search by product name or barcode, then select the exact variant and size.
3. Choose **Increase** or **Decrease**, enter a positive whole quantity, and give a reason such as damaged stock or a physical count correction.
4. Review **Available now** and **After adjustment**, then select **Save adjustment**. A decrease can bring available stock down to zero. If stock changes before you save, the page shows the latest quantity for review.

**Total Qty in All Products** is the sum of available units across the product's variants and sizes. A saved adjustment changes the selected item's available quantity by the signed amount, so the product total changes by that same amount. [All Products table](<../../../../apps/erp/pages/products/index.vue#L1188>)

| Action | Small | Medium | Total Qty |
|---|---:|---:|---:|
| Starting stock | 12 | 8 | 20 |
| Decrease Medium by 3 for damaged stock | 12 | 5 | 17 |
| Increase Small by 2 after a physical count | 14 | 5 | 19 |

The adjustment updates available stock and the net manual adjustment quantity. The purchase baseline and sales history are preserved. Product edits and stock reconciliation retain the net adjustment. Enabled stock-control accounts follow the existing item valuation trigger.

The API verifies the displayed stock under a row lock and commits the quantity change and its history entry together. An identical retry with the same request key returns the original receipt. **Recent adjustments** shows up to 50 entries for the selected company, including the item snapshot, reason and before/after quantities. Saved history survives catalog item deletion. [Save API](<../../../../apps/erp/server/api/stock-adjustments/index.post.ts>) · [History API](<../../../../apps/erp/server/api/stock-adjustments/index.get.ts>)

Saving requires the prepared migration to be applied separately. [Stock adjustments migration](<../../../../prisma/migrations/20261213140000_stock_adjustments/migration.sql>)

#### Branch stock transfers (`/products/transfers`)

Head-office admins have **Products → Stock transfers** in ERP navigation. The route
entry loads `features/products/transfers/components/StockTransferWorkspace.vue`
within the ERP app. API authorization rechecks the actual active root head office,
admin membership and active direct branches; company headers never expand access.

Choose a source and destination locally without switching the login company. The
search browser groups available stock by product, variant and size/shade label and
matches names, codes, barcodes, product/variant numbers, brand and category. A
scanner followed by Enter adds one unit; repeated scans increment that size. Rapid
scans queue during stock lookups and review waits until they finish. Camera
scanning uses Capacitor natively and Quagga in browsers, with stream cleanup on
close/unmount. **Add whole product** and size-level **All** fill available quantities;
each selected size remains editable. The page rejects fractions, over-quantity and
more than 500 selected sizes. Changing source confirms clearing the selection.
Drafts and interrupted requests persist by head office/user in localStorage.
On mobile, a fixed selection/review bar keeps the unit count and transfer action
available while browsing; selection controls use larger touch targets. Review and
scanner dialogs trap keyboard focus and support Escape.

Review shows remaining source/destination stock. Confirmation rechecks its token
inside a serializable transaction, moves quantities and records an immutable
snapshot. It does not reassign source products, POs, invoices, sales or payments.
Missing destination catalog rows are copied once through organization-scoped
lineage; onward and reverse movements reuse that lineage. Names, prices, images,
barcodes, sizes, taxonomy, dimensions and compatible custom fields are retained.
New copies receive destination-local product/variant numbers and no source PO link.
Current after-sales configuration definitions/links are copied for new product
copies; existing customer agreements/history stay in their original company.
Unrelated destination barcode collisions, changed destination size/barcode,
inactive records or differing purchase costs reject the transaction rather than
silently merging or overwriting data. Existing destination metadata is retained.

Transfer counters preserve purchase and sold baselines. Product edit/upsert and
both current stock-row reconciliation scripts include net transfers in available
stock. For enabled stock-control companies, transfer posting first reconciles the
baseline, then credits source Stock against an interbranch receivable and debits
destination Stock against an interbranch payable. Transfers create no income,
expense, supplier purchase or customer sale. Accounting date locks apply and the
branches must use the same currency and unit cost. Failed/uncertain responses
retain the exact request for an idempotent retry; known conflicts return to review.
History shows the latest 50 transfers and their immutable line details.

Local preparation: `schema.zmodel` Item/StockTransfer/StockTransferCatalogLink and
`prisma/migrations/20261207120000_branch_stock_transfers/migration.sql`. **The
migration is not applied.** It also updates `generate_item_barcode`: trusted
transfer inserts retain supplied labels; ordinary inserts reuse same-size item
barcodes before consulting the globally unique original registry. The page can
prepare drafts before installation and displays a setup-pending state; writes
return 503 until the tables/counters and posting functions exist. Apply only after separate explicit
database authorization, before deploying the regenerated Prisma client.

Verification: `npm run test:stock-transfers` (isolated types, stock lifecycle and
desktop/mobile Chrome flows). `npm run test:stock-transfers:readonly` additionally
executes search/preview SQL using CTE fixtures inside PostgreSQL `BEGIN READ ONLY`;
it creates no schemas or records. No live stock transfers were executed.

Service repair parts use `Product.isServiceProduct` (`products.is_service_product`,
default false). `/after-sales/items` links into the same add/edit forms with the
service-product option preselected for new records. The shared Create component,
company-local drafts, staging, batch saves, direct saves and product/PO readers retain
the flag. Variants, stock and purchases use the same existing tables and behavior.
Service billing can select regular and service products together. Classification does
not automatically change publishing/status. Migration `20261030170000_service_items`
is prepared locally; installation requires separate authorization.

After-sales configurations: product add/edit includes a multi-selector for reusable
maintenance, warranty and guarantee configurations when the owning company enables
after-sales. The service-product checkbox is hidden along with this selector when
disabled; existing saved classifications/links are preserved. Product drafts and raw-SQL
create/update/batch-save paths persist company-owned links. Archived links can be
retained but not newly selected. Existing customer agreements keep sale snapshots;
see [ARCH-after-sales.md](<../after-sales/AFTER-SALES.md>) for configuration amendments and service workflows.

Head-office admins default to the active head office plus active direct branches. Each table uses `useCompanyScope('table')` and `CompanyTableFilter.vue`; filters remain local to the component and participate in query keys. `CompanyFormField.vue` is inside add/edit forms: new forms default to the active head office, while edits load the stored owner through `/api/organization/context`. Related quick-add fields inherit their enclosing form company. Product, brand, category, collection, dimension, and stock tables use the local scope. Product and purchase-order forms resolve the saved owner before initializing settings. Product drafts use company-specific storage keys. Requests use explicit company IDs without updating the authentication session or sidebar company. `useOrganizationActions.ts` resolves row ownership locally. Changing an existing record's company opens the transfer preview, requires explicit destination mappings and linked-record confirmation, then moves the saved record in a transaction. Save other form changes before confirming a transfer. See [API.md](<../../../architecture/API.md>) for transfer and authorization details.

Company query composition uses `utils/companyWhere.ts` in both the generated-hook adapter and server authorization proxy. Existing `AND` clauses are appended as a flat array (never an array inside `AND`). The category list uses both statuses when its status filter is empty, avoiding `OR: []`. Product form category, collection, brand, and subcategory options react to the form company and remain scoped to that company.

Product/variant numbers (2026-10-29): the product list, product edit page and purchase draft table display `PROD-{productNo}` / `VAR-{variantNo}`. Product list search accepts these references or the numeric number alongside name/code/barcode search. Numbers are company-local, database-assigned identifiers separate from UUIDs and variant `code`; see [SCHEMA.md](<../../../database/SCHEMA.md>) and migration `20261029120000_catalog_numbers`, which is installed on both authorized Neon databases.

Products with no `purchaseorderId` have **Add purchase order** and **Link to Purchase order** actions. Add opens `/products/add?from=distributor-purchase-order&productId=...&entryCompany=...`; Link opens `apps/erp/features/products/index/components/ProductsLinkPurchaseOrderModal.vue`, searches the owning company's saved POs, and navigates to the same editor with `poId` and `isEdit=true`. Both stage the product without changing its saved link. `apps/erp/features/products/add/components/AddProductExistingProducts.vue` is a compact searchable popover in `apps/erp/features/products/shared/components/AddProductTopBar.vue`, immediately left of Delivery Type. Its input searches unassigned saved products by product name or company-local product number; the endpoint also retains variant name/code/number matching. The selected products render alongside new staged products and the PO's existing products; duplicates are excluded. New-PO selections persist in the company-specific product draft. Existing-PO additions use separate local state, so unrelated new-product drafts are not attached to the edited PO.

Selected saved products are read-only in the purchase draft. Removing them only removes the pending selection. Purchase quantities and totals use `initialQty` (falling back to `qty` for new unsaved items), preserving already-sold stock. New products added while editing a PO now stage until Save as well. `apps/erp/features/products/shared/components/AddProductTable.vue` receives `localOnlyIds` to keep removal of selected/staged rows off the product-delete API. Save sends `existingProductIds` to `products/save-batch`; all selected links, new records and PO totals commit in one transaction. Missing/foreign-company products and products assigned to another PO reject the save; failed saves retain the local selections for retry. Existing settlements are not changed. Previously saved PO product edits/deletions retain their existing immediate API behavior.

**Files:**
- `apps/erp/pages/products/index.vue` — Product listing, search, barcode scan, quick image upload
- Product row expansion uses a writable ref for `v-model:expand`; the former plain constant threw when the table emitted an expansion update. The page compilation suite checks direct `v-model` assignments across all pages.
- `apps/erp/pages/products/add.vue` — Add new product with purchase order + distributor
- `apps/erp/pages/products/edit/[id].vue` — Edit existing product
- `apps/erp/pages/products/brands/index.vue` — Brand management table
- `apps/erp/pages/products/brands/add.vue` — Add brand; editing an existing brand uses `apps/erp/pages/products/brands/edit/[id].vue`
- `apps/erp/pages/products/categories/index.vue` — Category management table with PDF export
- `apps/erp/pages/products/categories/edit/[id].vue` — Category + subcategory full edit
- Service charge saves and service invoice issuance reuse/create a company-owned Service Charges category in this same catalogue. An existing inactive match is restored without changing its tax settings; a GeneralPreference reference preserves the association through renames. These writes are transactional and audited by the after-sales service; see [ARCH-after-sales.md](<../after-sales/AFTER-SALES.md>).
- Category create/edit reject whitespace-only names before mutation. New categories default to Get it live enabled on `/products/categories/add` and in the Add Category popup on the product form. The shared `AddCategoryCreate.vue` explicitly defaults its Boolean `editLive` prop to true; editing preserves a saved false value. Both create entry points save the chosen live status, including an explicit inactive choice. Create preserves explicit zero tax/margin values. The catalog browser harness includes category create, row-action edit, reload and confirmed delete in each company; its fixture guard permits only run-owned categories with no nested child writes.
- `apps/erp/pages/products/stocks/index.vue` — Stock aggregate view (groupBy + filters)
- `apps/erp/features/products/shared/components/AddProductCreate.vue` — Product fields form (name, brand, category, subcategory, description)
- `apps/erp/features/products/shared/components/AddProductVariants.vue` — Variant fields form (name, code, unit, sprice, pprice, dprice, discount, qty, sizes)
- `apps/erp/features/products/shared/components/AddProductMedia.vue` — Image upload per variant with AI enhancement
- `apps/erp/features/products/shared/components/AddProductLive.vue` — "Get it live" toggle (product status), default ON
- `apps/erp/features/products/shared/components/AddProductTopBar.vue` — Purchase info modal (distributor, bill, payment, discount, tax, adjustment)
- `apps/erp/features/products/shared/components/AddProductTable.vue` — PO product table used in add/edit page
- `apps/erp/features/products/shared/components/AddProductLinkList.vue` — Anchor quick-links sidebar for add page
- `apps/erp/server/api/products/create.post.ts` — Raw SQL product creation with retry (batched multi-row variant/item inserts; writes `brand_id` — earlier `brand` column bug fixed)
- `apps/erp/server/api/products/[id].get.ts` — Raw SQL product read (product+brand+category+subcategory+variants+items), replaces `useFindUniqueProduct` on the edit page
- `apps/erp/server/api/products/update.post.ts` — Raw SQL product update: COALESCE product fields, prune removed variants/items, batched multi-row variant + item upserts (ON CONFLICT), server-side tax recalc, and returns the updated product shape via `RETURNING` rows so the edit page can avoid an immediate refetch. The item INSERT supplies all declared columns, including the `variant_id` placeholder (fixed after the omitted value caused every item-bearing update to roll back). Replaces nested `useUpdateProduct`
- `apps/erp/server/api/products/category-tax.get.ts` — Raw SQL category tax fields (`?id=`), replaces `useFindUniqueCategory` for tax recalc
- `apps/erp/server/api/products/by-ids.post.ts` — Raw SQL product list by id array (with brand/category/subcategory + variants + items incl. `initialQty`), replaces `useFindManyProduct` for the draft table
- `apps/erp/server/api/products/delete.post.ts` — Raw SQL product delete (`{ id }`, company-scoped; variants/items cascade), replaces `useDeleteProduct`
- The Products list (`apps/erp/pages/products/index.vue`) also uses this delete endpoint so removing a purchased product recalculates its PO and linked accounting. It sends the row's company, lets the server clean up media, and invalidates product/stock/purchase query caches.
- `apps/erp/server/api/products/save-batch.post.ts` — **Deferred batch save** (one transaction): all staged products + variants + items (batched multi-row), optional new PO (`po`) or link to existing (`poId`), PO header purchase source and optional numbered payment; Credit POs create no DC; uses `INSERT ... RETURNING` for variants/items so trigger barcodes are returned without extra variant/item readback queries. O(1) round-trips regardless of product count
- `apps/erp/server/api/purchaseorder/save.post.ts` — Raw SQL atomic PO create (counter-1 numbering, link products, PO header purchase source and optional numbered payment; Credit POs create no DC); replaces the `handleSaveWithPO` ZenStack chain
- `apps/erp/server/api/purchaseorder/update.post.ts` — Raw SQL atomic PO edit: PO-header source updates that preserve recorded payments and standalone credits; replaces `syncEditedPurchasePayment`
- `apps/erp/server/api/purchaseorder/[id].get.ts` — Raw SQL PO read (PO + products + variants + items), replaces `useFindUniquePurchaseOrder`
- `scripts/bench-product.mjs` / `bench-po.mjs` / `bench-save-batch.mjs` — rollback integrity+timing harnesses (BEGIN…ROLLBACK; nothing persists)
- `npm run test:product-stock` executes the actual product-handler item-upsert SQL against PostgreSQL in a rollback-only fixture. Covers purchase edits after sales, stale metadata saves, initial-only quantity changes and attempts to overwrite current/sold counters, overselling and supplier returns; it changes no schemas.
- `npm run test:products-distributor-accounting:api` exercises real product/PO, return, distributor payment/receipt and billing handlers against installed accounting triggers. Assertions cover account movements and physical quantities; commits become savepoints and the entire run rolls back. PO model-delete cascading is checked directly in SQL; browser login/clicks are outside this harness.
- `apps/erp/server/api/stock-aggregate.post.ts` — Stock aggregation by group
- `apps/erp/server/api/options/categories.ts` — Filter options: active categories
- `apps/erp/server/api/options/brands.ts` — Filter options: distinct brand names from active products
- `apps/erp/server/api/options/distributors.ts` — Filter options: distributors linked to company
- `apps/erp/server/api/options/ratings.ts` — Filter options: distinct ratings from active products
- `composables/useModelCache.ts` — `invalidateModels(...models)`: invalidates ZenStack/TanStack query keys (`['zenstack', Model, ...]`) after raw-SQL writes, which bypass hook cache updates and the global 5-minute `staleTime` (`plugins/vue-query.ts`). PurchaseOrder, DistributorPayment, DistributorCredit and PurchaseReturn writes also invalidate the embedded DistributorCompany query; payment writes invalidate PurchaseOrder dues. Called from product add/edit, purchase and distributor payment flows so tables show updated source totals without a browser reload.

**ZenStack hooks used:**
> **NOTE:** `apps/erp/pages/products/add.vue`, `apps/erp/pages/products/edit/[id].vue`, and `apps/erp/features/products/shared/components/AddProductTable.vue` are **fully converted off ZenStack** to the raw-SQL endpoints listed above (no `~/lib/hooks`). The hook list below still applies to the *other* product pages (`index.vue`, `brands/`, `categories/`, `purchase.vue` for reads/new-product creation).
> `useFindManyProduct`, `useFindUniqueProduct`, `useUpdateProduct`, `useUpdateManyProduct`, `useCountProduct`, `useDeleteProduct`, `useFindFirstItem`, `useCreatePurchaseOrder`, `useFindUniquePurchaseOrder`, `useUpdatePurchaseOrder`, `useUpsertVariant`, `useUpdateVariant`, `useDeleteManyVariant`, `useDeleteManyItem`, `useFindUniqueCategory`, `useFindManyCategory`, `useUpdateCategory`, `useUpdateManyCategory`, `useDeleteCategory`, `useCreateSubcategory`, `useUpdateSubcategory`, `useDeleteSubcategory`, `useFindManyBrand`, `useCreateBrand`, `useUpdateBrand`, `useUpdateManyBrand`, `useCountBrand`, `useDeleteBrand`, `useCreateDistributor`, `useFindManyDistributor`, `useCreateDistributorCredit`, `useUpdateManyDistributorCredit`, `useDeleteManyDistributorCredit`, `useCreateDistributorPayment`, `useUpdateManyDistributorPayment`, `useDeleteManyDistributorPayment`, `useUpdateDistributorCompany`

**Tables touched:** `products`, `variants`, `items`, `categories`, `subcategories`, `brands`, `purchase_orders`, `distributors`, `distributor_companies`, `distributor_credits`, `distributor_payments`, `save_error_requests`

---

#### Stock quantity invariant

Available quantity is `initial_qty - sold_qty - supplier returns + transferred_in_qty - transferred_out_qty + adjusted_qty`. The transfer and adjustment counters default to zero. Compatible product edits and reconciliation treat absent counters as zero before installation. Generated item creates (including nested and bulk creates) seed initial quantity from the submitted initial/current quantity and start sold quantity at zero. Generated writes reject transfer and adjustment counters, and generated updates cannot change available/initial/sold counters. Initial-quantity edits use the product API to preserve sales, returns, transfers and adjustments. The legacy `POST /api/item` creates stock only for company-owned variants without existing items, in a serializable transaction. It refuses to replace existing items, barcodes or sales history.

Product upserts lock existing item rows before the statement that sums supplier returns, so a concurrent committed return is visible. Offline returns, ecommerce cancellation and received ecommerce returns move available and sold counters equally in opposite directions; sold quantity may become negative for net returns and is never clamped independently.

`scripts/reconcile-company-stock-rows.mjs` requires explicit company ID/name/report prefix. Default execution is read-only. Authorized `--apply` backs up item rows and stock control, fingerprints existing accounting/source history, updates only available quantities, and invokes the installed stock-control reconciliation. It verifies all initial/sold values and source documents are unchanged, all quantities and Stock accounts tally, existing journals remain intact, and a repeat reconciliation posts nothing. It never changes database schemas.

#### Product PurchaseOrder Link
The current `/products/add` flow stages products in `localStorage['product_drafts']` and writes them through `/api/products/save-batch` only when Save succeeds. That transaction can include a new PO or link an existing PO; products do not have to be attached to a PO. PO edit/new-from-distributor flows use `/products/purchase?poId=...`.

---

#### `POST /api/products/create` — Product Creation (Raw SQL)
Product creation does NOT use ZenStack or Prisma — it uses raw SQL (`pg` pool) for atomicity and retry reliability.

**Flow:**
1. INSERT into `products` table
2. INSERT all `variants` in the same transaction
3. INSERT all `items` for each variant
4. Tax calculated per variant from category `taxType`:
   - `FIXED` → use `category.fixedTax`
   - `VARIABLE` → use `taxBelowThreshold` or `taxAboveThreshold` based on `sprice` vs `thresholdAmount`
5. Images sorted with `'front'` view first before insert

**Retry logic:** 3 attempts with exponential backoff (200ms → 400ms) on transient error codes:
`40001, 40P01, 53300, 57P01, 55006, 08006, 08003, P1001`

**On failure:** Logs to `save_error_requests` table with `companyId`, `requestData` (JSON), `errorMessage`

---

#### `apps/erp/pages/products/index.vue` — Product List
- Paginated product list with search (name/code/brand), category filter, status filter, rating filter
- Uses Quagga2 barcode scanner — scans barcode on camera, looks up item via `useFindFirstItem`
- Image carousel via Swiper
- Quick image upload: upload photo directly from list → updates product images via `AwsService`
- **Bulk actions:** delete many, deactivate many via `useUpdateManyProduct`
- **Print labels:** Choose **Print** in a product's row menu or check rows and choose **Print selected**. The preview includes every variant and size with stock, using one copy per unit currently in stock. The selection applies to the current page. When selected rows span stores, use the Store selector in the preview and print each store's labels with its own design and printer settings.
- Purchase order section: inline PO creation from product list view (for restocking)

---

#### `apps/erp/pages/products/add.vue` — Add Product

Catalog items and physical rental pieces share the company's barcode counter.
Rentals reserves its piece labels within the product save transaction. [Rental barcode allocation](../../rentals/ARCHITECTURE.md)
Multi-section form with purchase info at top.

The **Collection** switch in [ERP Settings → Products](<../../../shared/settings/SETTINGS.md#current-product-settings-page>) controls whether Add Product shows the Collection field and its quick-create option for the selected company. The field is visible by default. Hiding it preserves collection assignments on existing products.

**Sub-components used:** `AddProduct/TopBar`, `AddProduct/Create`, `AddProduct/Variants`, `AddProduct/Media`, `AddProduct/Live`, `AddProduct/linkList`, `AddProduct/Table`

**Deferred "stage then batch-save" model (current):** "Add Product" does **not** write to the DB. It uploads images to S3 (uuids only) and stages a fully self-contained product object. New-product drafts persist `stagedProducts` and `existingProducts` through `useProductDraft` in `localStorage['product_drafts:' + companyId]`; existing-PO additions have separate local state. The left `AddProduct/Table` renders this list directly. Edit/delete of a not-yet-saved product are local array operations. On **Save**, one call to `POST /api/products/save-batch` writes staged products + variants + items and selected existing-product links in a single transaction (+ optional new PO), and returns created products with trigger-generated barcodes. Staged products and selections are cleared only after success; failures keep them for retry. The save uses a constant number of SQL round trips regardless of product count.

**Flow:**
1. `TopBar` collects distributor, bill no, bill date, payment type, discount, tax, adjustment, delivery type
2. `Create` collects product-level fields (name, brand, category, subcategory, description)
3. `Variants` collects variant fields (per variant: name, code, sprice, pprice, dprice, discount, qty, sizes)
4. `Media` uploads images to S3 on Add (uuids are stored in the staged product; files aren't localStorage-serializable)
5. Add Product → `handleAdd` stages the product locally (`buildStagedProduct`) and resets the form for the next entry — no DB write
6. Edit (`handleEdit`) replaces the staged entry in place; delete removes it from `draft.stagedProducts` — all local
7. Save dispatcher `handleSave` → `handleSaveNoPO` (no PO) / `handleSaveWithPO` (creates PO via `save-batch` `po`) / `handleSaveEditedPurchaseOrder` (PO-edit → `save-batch` with `poId`); barcodes come from the endpoint response. Reset only on success.
8. The current create/edit PO entry page is `/products/add` with `from=distributor-purchase-order` and optional `poId`/`isEdit`. The legacy `/products/purchase?poId=...` page remains a separate flow; its purchase/payment save uses `/api/purchaseorder/update` and existing-product editing uses `/api/products/update`.

**TopBar payment logic:**
- `deliveryType` persisted to `localStorage` (key: `lastDeliveryType`) — restores last used on next open
- Can create new distributor inline without leaving the page (ZenStack `useCreateDistributor`)
- Discount: positive = percentage off, negative = flat deduction
- `oldPaymentType` vs `paymentType` pattern: tracks the original payment type to reject unsafe changes with recorded payments; PO edits preserve payment amounts

**Variant pricing logic (`Variants.vue`):**
- `dprice` auto-defaults to `sprice` when first set (if user hasn't manually changed it)
- Editing `dprice` → auto-calculates `discount%` = `(sprice - dprice) / sprice * 100`
- Editing `discount%` → auto-calculates `dprice` = `sprice * (1 - discount/100)`
- `unit` defaults to `Nos` and is persisted on the parent `Variant` row
- `qty` auto-calculated from sum of all item quantities when sizes are present

**Item/Sizes logic:**
- No sizes → single item with `size = null`, qty = variant qty
- With sizes → multiple items with distinct size labels and individual quantities
- Total qty = sum of all item qtys

---

#### `apps/erp/pages/products/edit/[id].vue` — Edit Product
- **Converted off ZenStack to raw-SQL endpoints** (no `~/lib/hooks`): reads via `GET /api/products/[id]`, tax recalc via `GET /api/products/category-tax`, save via `POST /api/products/update`.
- **`add.vue` uses the raw-SQL API flow:** new staged products are committed through `/api/products/save-batch`; existing product edits use `/api/products/update`; PO edits use `/api/purchaseorder/update` and PO reads use `/api/purchaseorder/[id]`. It does not directly create each staged product through `/api/products/create`. `initial_qty` is seeded on item INSERT. Product and purchase edit inputs are labelled "Initial quantity" and load `item.initialQty`, never current stock. Existing item edits change only initial quantity (`updateInitialQty: true` on the item, or the legacy request-level purchase flag). All edit screens send the item flag only when the initial-quantity input differs from its loaded value, so an unchanged save preserves the latest stored initial quantity. Current quantity follows the stock quantity invariant above and uses the latest stored counters; incoming current/sold counters and `updateStockQty` cannot overwrite them. Supplier-return quantity is summed from company-scoped `purchase_return_items`/`purchase_returns`. Normal product metadata saves leave initial quantity unchanged; changing its initial-quantity input sends the explicit item flag. Product and purchase edits recalculate PO totals. Negative remaining stock is retained for oversold items.
- Save sends the variant/item buffer to `/api/products/update`, which prunes removed variants/items and upserts the rest in one transaction
- The edit form renders `AddProductVariants` from that same save buffer. Its per-variant size-label picker uses the company-configured options (for example `Size`, `Shade`, or another label), and edits persist to `variants.size_label` through `/api/products/update`.
- `deleteMany` semantics preserved server-side (variants/items not in the current list are deleted)
- Barcode print modal: per-item qty input before printing barcodes
  - Single item (no size): one barcode input
  - Multiple items (sizes): per-size qty inputs
- Validation: category required; `dprice` cannot exceed `sprice`
- Tax details on category change come from `GET /api/products/category-tax`.

---

#### `apps/erp/pages/products/brands/`
- `index.vue`: Expandable rows showing brand → categories → product counts + total qty
  - Brand qty = sum of all item.qty across all variants/products of that brand (client-side calculation)
  - Bulk deactivate via `useUpdateManyBrand`
- `add.vue`: Dedicated brand creation page with name, target audience, description, status and image upload (`useCreateBrand`). Delete is an action on the brand list via `useDeleteBrand`.

---

#### `apps/erp/pages/products/categories/`
- `index.vue`: Expandable rows → subcategories with product counts and qty
  - Delete guarded: cannot delete category if it has products (`products.length > 0` check)
  - PDF download: `GET /api/category/stock-by-category.pdf`
- `edit/[id].vue`: Full category edit — name, HSN, shortCut, taxType, fixedTax, thresholdAmount, taxBelowThreshold, taxAboveThreshold, margin, targetAudience
  - Subcategories managed inline (add/edit/delete in same page)
  - Refreshes `categoryStore` after save

---

#### `apps/erp/pages/products/stocks/index.vue` — Stock Aggregate
- Calls `POST /api/stock-aggregate` (NOT ZenStack — custom route)
- Filter options fetched from `/api/options/categories`, `/api/options/brands`, `/api/options/ratings`, `/api/options/distributors`
- GroupBy options: `product`, `date`, `category`, `brand`, `rating`, `distributor`
- Shows totals: Total Qty, Stock in MRP (`qty * sprice`), Total Stock Value (`qty * pprice`)

#### `POST /api/stock-aggregate`

Stock aggregation reads current scoped variant items. Brand options expose Brand IDs and names; the stock reader filters `Product.brandId` and groups by related Brand name. Supplier and date restrictions share one purchase-order filter. Group dictionaries have no prototype. Stock option lists default to arrays while requests load; the POST stock endpoint performs reads only.
- Uses **Prisma** (not raw SQL)
- Fetches variants with items + product (category, subcategory, purchaseorder+distributor)
- Groups and sums: `stock` (sprice × qty), `purchaseStock` (pprice × qty), `qty`

---

#### `apps/erp/features/products/shared/components/AddProductMedia.vue` — Image Upload
- Each variant has its own `Media` component instance (indexed by `props.index`). Unchanged empty image props preserve the existing arrays; product edit also ignores identical media emissions, preventing a parent/child update loop for products without images.
- Image views: `front`, `back`, `side`, `extra` — user can change via dropdown
- File input uses `accept="image/*"` without a `capture` attribute, allowing the mobile system chooser to offer Camera, Photos, or Files.
- Images stored on AWS S3 — accessed via `https://images.markit.co.in/{uuid}`
- Cache-busting: appends `?t={product.updatedAt}` to existing images
- AI enhancement button shown if `session.isAiImage = true` AND image is already uploaded (not a new file)
  - Calls `AwsService.aify(uuid, view, categoryName, targetAudience)`
  - After AI: calls `useUpdateProduct` with `updatedAt: new Date()` to bust cache, then emits `refetch`

---


### Distributor (`/distributor`)

> **Moved to dedicated file:** See [ARCH-pages-distributor.md](<../distributor/DISTRIBUTOR.md>) for full distributor documentation (index, credit, purchase orders, form).

---


### `apps/erp/pages/products/categories/add.vue` — Add Category
**Data:** `useCreateCategory` — creates a new category for the current company

**Fields:** name, shortCut (keyboard shortcut), HSN code, description, margin %, targetAudience, optional image (uploaded to AWS S3 via `AwsService`)

Uses `useCategoryStore` for local cache update after creation.

**Note:** `products/categories/edit/[id].vue` is the full edit page (documented under the Products section) — handles name, HSN, taxType, fixedTax, threshold amounts, margin, targetAudience, subcategories.

---

### Product details and history

Click a product row or its name on [All Products](<../../../../apps/erp/pages/products/index.vue>) to open its Product and History tabs. Checkboxes, expand buttons, status switches and row menus keep their own actions. History follows the Sales presentation with newest-first snapshots, expandable saved details and 20 records per page. Product versions show the saved name, status, description, category, brand, variant prices, barcodes and quantities.

History loads from the selected product's company through the [history API](<../../../../apps/erp/server/api/erp/record-history.get.ts>). Once the snapshot migration is installed, creating or editing a product, its variants or its item setup records one revision per product per transaction. Sales and other stock-counter updates alone leave the revision count unchanged. Existing products begin accruing history on their next catalog change.

**Stock history** lists posted changes to available quantity. Open it from the product tabs, a variant's **Variant stock history** button, or an item's clock button. Filter the product view by linked branch, variant name, exact barcode, movement type, or date. Each entry shows the branch, variant, barcode or size, and signed change with before and after quantities for that item. Source references, staff names, and allowed adjustment or transfer notes appear when recorded. Users need both product and stock access in each listed branch. Linked branch copies use the existing stock-transfer lineage.

The [stock history API](<../../../../apps/erp/server/api/erp/stock-history.get.ts>) reads the prepared item movement ledger. Purchases, opening stock, supplier returns, sales, customer returns, cancellations, restorations, transfers, adjustments, and corrections can change available quantity. An older write path without source details still records the observed quantity change and uses the available counters to classify it. Inventory history starts after the migration is installed. Existing quantity snapshots remain available in **History**.

### `apps/erp/pages/products/edit/[id].vue` — Edit Product
The edit page loads the product from `GET /api/products/{id}`, looks up category tax through `/api/products/category-tax`, and saves through `POST /api/products/update`. It pre-fills product and variant fields, supports media editing and barcode-label printing, and observes configured variant inputs. This is a raw-SQL API flow, not the old `useFindUniqueProduct`/`useUpdateProduct` ZenStack flow.

---


---
## Additional current catalog pages

### `apps/erp/pages/products/collections/index.vue`

Collection list for organizing storefront products into named groups. Uses company-scoped collection hooks to load a searchable, status-filtered, paginated table. Staff can open add/edit, toggle status, and delete a collection. A collection is a catalog grouping, not a product stock record.

### `apps/erp/pages/products/collections/add.vue`

Create a company collection with name and optional descriptive/display information through `useCreateCollection`. It validates the name before saving and returns to the collection flow on success.

### `apps/erp/pages/products/collections/edit/[id].vue`

Loads one collection by route ID with `useFindUniqueCollection` and saves edits through `useUpdateCollection`. This is separate from editing products that belong to the collection.

### `apps/erp/pages/products/dimensions/index.vue`

Maintains reusable product/package dimension records. Lists records from `/api/dimensions`, creates them with `POST`, and updates/deletes a selected record with the ID route. This is the dimension library, not the per-product editor.

### `apps/erp/pages/products/brands/edit/[id].vue`

Loads the brand by ID with `useFindUniqueBrand`; saves name, target audience, description and live status through `useUpdateBrand`. This is distinct from the add-brand route.

### `apps/erp/pages/products/purchase.vue`

Purchase-order product entry/edit page. The route can receive `poId` and an edit flag from distributor pages. New-product creation still uses hooks. Editing an existing product uses `/api/products/update` with item-level `updateInitialQty: true` only for changed initial quantities and request-level `syncPurchaseOrder: true`, so purchased quantities are saved separately from remaining stock and the PO totals are recalculated. Saving the purchase header and payment uses `/api/purchaseorder/update` in one transaction. PO edits and product-driven total recalculation synchronize existing same-supplier purchase journals through `purchase-accounting-update.ts` before commit. The journal ID/entry number remains stable; its current amounts/lines follow the source and previous values are stored in audit JSON. Save-batch applies this again after transaction account overrides. No schema or trigger changes are required. Do not assume the deferred `save-batch` model of `/products/add` applies here.

The purchase information `TopBar` includes `DistributorAccountSelection` for connected
distributors. It emits `accountingAccounts` with payable/stock/tax/cash/bank choices.
Both add and purchase pages send those choices to their save endpoint; the server's
`selectDistributorAccounts` validates company and account type and saves the source
snapshot inside the same transaction. Existing same-supplier purchase edits update
the linked journal in place before commit; deferred triggers handle first postings
and other source transitions. See [ARCH-pages-distributor.md](<../distributor/DISTRIBUTOR.md>) for import and reconciliation.

### Product label print preview

On [Product Edit](../../../../apps/erp/pages/products/edit/%5Bid%5D.vue), select **Print** for a variant, enter the number of labels for each item or size, then select **Preview labels**. Set an item’s quantity to zero to leave it out. Select **Print** in the preview to send the job using the product’s store settings.

The label preview on All Products, Product Edit, Add Product and Purchase shows each page using the selected sheet design’s paper size, margins, and gaps. A Normal printer uses A4 when the label design has no sheet layout. Use **Start position** and **Number to skip** to leave a range blank on the current page. Start position defaults to the first available slot, with slots numbered left to right and top to bottom. Select any slot to skip or restore it, or clear all skips for the current page. Copies keep their order and continue onto the next page when needed. With **Fill one sheet per distinct label**, each label fills the available slots on its own page.

Preview and printing use the same artwork and positions. The browser remembers skips by company, design, and sheet layout on that device. Roll printing through a thermal printer has no sheet skip controls.

Select **Edit label quantities** in the [product-label preview](../../../../apps/erp/features/products/shared/components/BarcodeComponent.vue). Reduce the copies per variant and size, or enter zero to omit that item. **Apply quantities** updates the preview and the sheet or thermal print job. Reduced counts take precedence over **Fill one sheet per distinct label** for that job. When switching stores, the open preview keeps each store’s edits. For individually barcoded rental pieces, reducing a quantity keeps the first pieces in the job’s existing order.

### Related variables on product labels

Product list, add, purchase and edit label payloads carry the saved item ID and its company ID. `utils/load-label-variables.client.ts` batches distinct identities by company before custom preview/printing, reuses each result for quantity copies, and rejects missing/ambiguous items. Canvas preview, WebUSB and native Bluetooth printing share this enrichment. The preview and `usePrint().printLabel` resolve the owning company's default design. Thermal output uses the assigned USB device or native Bluetooth printer and the saved TSPL/CPCL/ZPL language. Sheet output opens the system print dialog. CPCL and ZPL require a saved design. Related fields require an online lookup unless the supplied label data is already enriched; legacy flat-field labels keep their existing offline behavior. The authorized label-variable API supplies company, product relations and supplier values.

Printer Settings' full-page label editor can search an existing item through the company-scoped bill search endpoint and preview its authorized label-variable payload. This is a read-only preview: the template stores field links, while the selected product and simulated discount modes affect only preview/PDF/test-print data. See [SETTINGS.md](<../../../shared/settings/SETTINGS.md>), Printer.

Product-list Date cells use the explicit en-IN locale and Asia/Kolkata timezone. Ambient Node/browser locale settings must not change the hydrated cell text.

Product-label barcode resolution accepts both flat `barcode` and enriched `item.barcode`. If a configured item-barcode element has no value but a saved item ID exists, label-variable loading looks up the barcode within that company, even for a flat-only design. Missing barcode values reject the job before transmission instead of silently omitting the symbol. Barcode errors do not trigger the native TSPL fallback. Legacy TSPL labels measure CODE128 modules and reduce bar width to fit a 50 mm label with quiet zones, rather than always using three-dot bars.

Product collection quick creation: `apps/erp/features/products/shared/components/AddProductCreate.vue` offers Create
in the Collection selector's unmatched-search slot, matching brand/category behavior.
`QuickCreateCollectionModal.vue` prefills the searched name and saves name/description
through the existing Collection hook with the active form company, live status and
all audiences. On success the product form selects the returned collection and
restores focus; cancel and errors preserve the product draft. Coverage plans use
`apps/erp/features/products/shared/components/AfterSalesProductSelector.vue` and its shared-rules quick-create modal (see
ARCH-after-sales.md). Existing collection management and coverage links remain.
