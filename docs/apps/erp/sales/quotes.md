# Quotes

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## `apps/erp/pages/erp/quotes/` — Quotes

`/erp/quotes` (`index.vue`) opens the saved quotes table. Its Add quote button opens
`/erp/quotes/add` (`add.vue`). Clicking a quote number or Edit quote opens
`/erp/quotes/edit/:quoteId` (`edit/[quoteId].vue`). Add/edit routes share
`apps/erp/features/erp/shared/components/QuotesEditor.vue`; Back to quotes navigates to the table. Each link
retains the selected company through `entryCompany`. The `quoteId` route parameter
avoids the shared company context's automatic Bill lookup for an `id` parameter.

These pages use the existing `Quote`, `QuoteItem` and `QuoteCustomFieldValue`
models. ERP → Quotes is available in both sidebar menus. Table and editor use a
single-company `useCompanyScope('form', true)`; the company selector remounts new
forms through `entryCompany` and is locked for saved quotes. Search, detail, save
and deletion use that selected company. Initial edit data loads through
`useAsyncData`; failed loads show Retry and hide the creation form.

Branch administrators can grant quote viewing, editing, status changes, sharing,
draft conversion, deletion, and company preference management independently.
Creating or editing a quote uses the edit grant. Moving it out of Draft or
changing an existing status also requires the status grant. Staff-triggered
conversion checks the configured outcome, including invoice issuance and email.
Customer acceptance through a valid signed link uses the company's approved
automation preferences. [Quote source](<../../../../apps/erp/server/features/erp/quotes/erp-quotes.ts>) ·
[Invoice conversion](<../../../../apps/erp/server/features/erp/quotes/quote-workflow.ts>)

- Customer name/phone search and add/link reuse the billing customer flow. Product
  search reuses `/api/bill/searchItems`; custom item names/descriptions are also allowed.
- Quote product search has All fields, Barcode, Product name, Variant name, Brand
  name, Category name, Subcategory name and Collection name modes. A specific mode
  searches only that field; Brand matches product and variant brand names. All
  fields includes every mode, ranking exact/prefix barcodes first. Searches remain
  case-insensitive substring matches over positive-stock active products/variants
  in the selected company, with five suggestions in the quote editor. Changing
  mode refreshes an existing query and discards stale results. Suggestions display
  their brand/category/collection names alongside barcode, size and price.
- The mode is separate from quote document data and is saved browser-locally in
  `erp:quote-product-search-field:v1`, shared across quote add/edit pages. It restores
  only after mount; unknown values or unavailable storage fall back to All fields.
  `apps/erp/features/erp/shared/utils/quote-product-search.ts` shares allowed values with the SQL builder in
  `apps/erp/server/features/erp/quotes/quote-product-search.ts`. No catalog schema changes are needed.
- Header fields: quote date, optional expiry, reference, subject, prepared-by name and
  DRAFT/SENT/ACCEPTED/DECLINED/EXPIRED status. Staff set statuses explicitly; SENT does
  not send a message and expiry dates do not automatically change stored status.
  Enabled customer approval can record ACCEPTED/DECLINED through a signed link.
- Customer reference is an optional customer enquiry/PO/project identifier; Subject
  is an optional short description of what the quote covers. Prepared by searches
  active users in the selected company by name, staff code or email through the
  existing authorized `/api/getuser?companyId=...` endpoint. Results are filtered
  locally (up to eight), with a debounced search, request reuse, stale-result guards,
  empty/error states and Retry. Selecting a result stores its display name in the
  existing `salesperson` text field, which is restored on edit and printed. Existing
  free-text names remain displayable. New selections use search results; an unfinished
  nonempty search must be selected or cleared before saving. No staff foreign key or
  schema field is added.
- Lines capture quantity (up to three decimal places), unit, tax-inclusive rate,
  percentage discount and included tax rate. Catalogue picks initialize category
  FIXED/VARIABLE tax or variant tax; tax-exclusive catalogue prices are converted to
  inclusive rates. Rates and tax remain editable snapshots rather than live tax rules.
- `apps/erp/features/erp/quotes/shared/utils/erp-quote.ts` owns shared validation and calculations. Totals sum rounded line
  amounts, apply a fixed/percentage document discount, then a signed adjustment.
  Included tax is reduced proportionately by the document discount. Adjustments do not
  carry tax. The server computes stored amounts and totals independently of browser totals.
- Payment terms, delivery estimate, notes and conditions print with the quote.
  `apps/erp/features/erp/quotes/shared/components/QuotesPrintPreview.vue` provides A4 browser printing / Save as PDF for
  saved data. Printing never collects payment; accepting a quote can invoke the
  company's configured invoice conversion workflow.
- Saved quotes use the shared Sales-style document table described above, including
  search, status/date/amount filtering, sorting, configurable pagination and exports,
  editing and confirmed soft deletion. Failed saves preserve inputs; unchanged retries
  reuse their request ID. Revision checks reject stale edits. New quote forms auto-save
  incomplete inputs, selected customer, pending customer/staff/product searches and
  request ID to browser localStorage. `apps/erp/features/erp/shared/utils/quote-draft.ts` validates the versioned
  snapshot without requiring a complete/savable quote. Keys `erp:quote-draft:v1:<company>:<user>`
  and `erp:quote-status:v1:<company>:<user>` are captured for the form owner so branch
  changes cannot write the previous form into the new branch. Status changes are
  remembered for the next new quote; edit pages keep the saved server status. Restore
  runs after mount to preserve SSR hydration. Back/navigation/refresh retain new drafts
  without a discard prompt when local storage succeeds. Save clears the new-document
  draft while retaining status; Clear draft explicitly discards it. Storage failures
  display an alert and retain navigation warnings. Saved-document edit pages retain
  their existing unsaved-change confirmation and optimistic server revision checks.

`apps/erp/server/features/erp/quotes/erp-quotes.ts` owns transactional quote persistence. It validates
company-linked customers and company-owned variants under locks, reserves the existing
`quote_counter` with a company row lock, and skips existing number collisions. Numbering
uses the existing prefix (fallback `QT`) plus a hyphen and five-digit counter. It merges
only `_erpQuote` in the existing custom-value JSON, preserving other custom fields.
That namespace records a version, revision, customer name/phone snapshot, payment and
delivery terms, and per-line discount/tax/barcode/size keyed by saved line ID.
`saveSourceRequest` records an idempotency receipt in the existing audit table.
Ordinary quote saves do not change stock or post sales. An ACCEPTED save or customer
acceptance invokes the configured conversion described below; only issuing an invoice
calls the existing bill source and native stock/accounting path. No payment is recorded.
No schema installation or migration runs through the quote routes.

**Preference drawer and customer workflow:** `apps/erp/features/erp/shared/components/QuotesPreferences.vue` opens a right
slideover from the table's Preference button. GET/PUT `/api/quotes/preferences` stores
versioned company settings in existing `general_preferences` (`quotes` / `defaults`),
backing up the prior JSON under `defaults-backup`. Reads require company access;
admin/manager/accountant roles can save. Default customer notes/terms and zero-value
item visibility initialize new quotes. Item visibility remains snapshotted under
`_erpQuote.document`; all items print when the entire quote total is zero.

The quote editor's Notes card contains only Customer notes and Terms and conditions;
sales orders retain their separate payment/delivery controls. Quote preferences
add independent `retainCustomerNotes` and `retainTermsAndConditions` checkboxes,
both unchecked by default. Invoice conversion filters the draft preview snapshot,
issued Bill fields and issued quote snapshot using these choices, leaving the quote
unchanged. Invoice email reads notes/terms from the issued Bill rather than copying
unselected text from the original quote. Preferences use existing JSON storage and
conversion uses existing Bill text columns; no schema migration runs.

There is one active company quote design, stored as `documentDesign` in the same JSON.
The editor offers Standard business, Professional proposal and Compact starter templates.
Applying one replaces only the local layout and supports Undo; Save persists it. Existing
`pdf_template` values remain readable for API compatibility but do not select a layout.
Preference > Design quote navigates to `/erp/quotes/design`; sales orders use
`/erp/sales-orders/design`. Each has its own page file with authenticated,
`layout: false` and `documentDesigner` metadata. `apps/erp/pages/erp.vue` bypasses the Sales
navbar/dashboard wrapper for these routes. `apps/erp/features/erp/shared/components/DocumentDesignerPage.vue` loads and
saves company preferences and renders `apps/erp/features/erp/shared/components/QuotesDesignEditor.vue` as a full-viewport
page. Its right inspector contains Back, Save design and save status; there is no
modal header or Undo/Redo button. Quote and sales-order layers use the same Conditions panel and visible strikethrough typography toggle as receipt/label layers. `designer-rules.ts` evaluates bounded All/Any data comparisons and conditional show/hide, text formatting and paint actions for the canvas and real document output. Numeric conditions use raw document/row values via `quoteDocumentRuleValues` and `quoteItemRuleValues`; nested item rules evaluate separately for each row. `quote-rule-guards.ts` and the design schema prevent visibility rules on required item/totals sections and protected native values or their ancestors. Rules persist in existing version-one design JSON and follow normal Undo/Redo, locks and Save.

Quote and sales-order designers share a Layers /
canvas / inspector workspace with `useDesignerHistory`. Numeric dimension edits and their fixed-size mode change use one transaction; Undo restores both geometry and the previous resizing mode. Layers can be named, reordered,
selected with Shift, hidden, locked and grouped. Required item/totals sections remain
visible and cannot be copied, cut or deleted. Toolbar, keyboard and context-menu
actions enforce these guards and the 30-section limit. Group duplication/paste is
rejected atomically when it would exceed that limit; the clipboard is local to the
open designer.

`apps/erp/features/erp/quotes/shared/utils/quote-layer-definitions.ts` describes the nested template frames and their
text/image/shape nodes. The company frame contains its logo and a details frame;
document metadata, customer cards, totals rows, table headings/row values and
signature/contact content also expose individual layers. `LayerTree.vue` displays
expandable nested rows. Double-click or Ctrl/Command-click drills inside a frame;
the tree selects a child directly. Native live fields start linked to the document.
Product nodes describe the row template, so an edit applies to every product row.
Required amounts/name content cannot be hidden, replaced with static text or cut.

Optional section `elements` store these presentation edits in the existing design
JSON. `apps/erp/features/erp/quotes/shared/utils/quote-layers.ts` resolves the tree, inherited locks and independent
transform selections. Native child X/Y edits are offsets within their layout;
the inspector reports position relative to the parent. Resized image/text nodes
reserve their original flow slot, so resizing a logo does not push company text.
`apps/erp/features/print-design/shared/components/DocumentDesignerQuoteLayer.vue` renders the same transforms/styles in the editor,
print and public document. Native frames move their descendants together. Custom
text, image, shape and frame layers can be inserted inside a selected frame, nested,
duplicated with their children and dragged into other frames in the same section.
Validation limits edits to 100 nodes per section, 300 per design and eight levels,
rejects duplicate keys/cycles/invalid parents, and retains the existing image and
total JSON size limits. This extends version-1 design JSON without database DDL.

The shared `ElementProperties.vue` inspector uses compact Position, Layout,
Appearance, Typography, Fill, Background and Stroke groups alongside existing Content/data
connections. It exposes alignment, X/Y, rotation and flips, measured dimensions,
persisted aspect lock, auto width/height or fixed text boxes, numeric font weight,
six system font families, size presets, Auto/percentage line height,
absolute/percentage letter spacing, vertical text alignment and separate fill
colour/hex, opacity, visibility and presets for up to eight solid fills. Text Background
uses the same colour controls, independent `backgroundOpacity`/`backgroundVisible`,
and Add/Remove background to restore transparency. Non-text backgrounds use Fill.
Helper text explains Fill as text/shape colour and Stroke as the layer outline.
Existing bold/italic/underline and
adapter-specific text options remain available. `apps/erp/features/print-design/shared/utils/designer-presentation.ts`
owns optional shared version-1 presentation fields. `FourValues.vue` expands
corner radius into four independent corners, Padding into four inside edges and
Margin into four outside edges. Margin has a unified value or independent
top/right/bottom/left values (-300 to 300 mm). Root flow sections show existing
`gapBefore`/`gapAfter` as top/bottom fallback; nested layers default to zero.
Explicit `margin`/`marginSides` replace those fallbacks, including zero, and apply
through CSS margin in editor, print and public documents.
Unified controls display Mixed for unequal values; changing the unified value
replaces all overrides, while collapse keeps them. Optional `cornerRadii` and
`paddingSides` override scalar `radius`/`padding`, including explicit zero. These
values save on root sections and nested layers, use Undo/Redo and apply to print
and public documents. Fixed frame children retain parent-relative coordinates.
`QuoteLayer.vue` and root
section styles apply them in editor, print and public documents. Auto text sizes
follow current binding values; a manual resize restores fixed sizing. Layer and
fill visibility/opacity are distinct. Printer editors share these controls through
their raster adapter; no database fields or migrations are added.

`apps/erp/features/print-design/shared/components/DocumentDesignerQuoteCanvas.vue` measures rendered sections in millimetres. Every
section supports dragging, eight resize handles, precise X/Y/width/minimum-height
inputs and rotation. Multi-selection uses Shift-click or an empty-canvas marquee.
Alignment uses selection bounds (the parent frame for a single nested layer, page
margins for a single top-level layer); three or more
layers support horizontal/vertical equal spacing. Groups select and transform
together. Shift constrains moves, proportions and rotation increments; Alt bypasses
snapping or resizes from the center. Snapping compares other visible layers' edges
and centers and page edges/center, with optional 5 mm grid and live guides. Handles
retain their screen size across zoom levels. Pointer capture supports mouse/touch;
Escape, pointer cancellation and lost capture restore original values. A gesture is
one history entry. `apps/erp/features/print-design/shared/utils/designer-geometry.ts` owns the pure geometry calculations.

The canvas provides rulers, move/hand tools, Space/middle-button panning, zoom/fit
and Ctrl/Command-wheel zoom. Arrows nudge 0.5 mm (Shift: 5 mm). Ctrl/Command supports
A select all, C/X/V local copy/cut/paste, D duplicate, G group (Shift: ungroup),
Shift-L lock/unlock, brackets back/front, Z/Shift-Z/Y history, 0 fit, 1 100%, and S
save. Input fields retain native text-editing shortcuts. Keyboard help lists the
actions; right-click opens layer actions. Double-click text edits through an escaped
textarea: blur or Ctrl/Command-Enter commits; Escape cancels. Rectangles/ellipses,
text, live fields, images and dividers do not alter financial data.

`apps/erp/features/print-design/shared/components/DocumentDesignerElementProperties.vue` exposes frame geometry, rotation, opacity,
fill, stroke, radius, stacking, font/color/bold/italic/underline, line height, letter
spacing and image contain/cover/flip. The flat Design inspector follows the selected
layer: parent/name, position and dimensions, linked/static text, typography for text,
image controls for images, appearance and stroke. Page setup is a separate control;
the old Content tab is removed. Table settings appear with the selected table, and
insertion tools are collapsed below layer properties. A4/A5/Letter, page margins,
font/accent and templates remain in Page setup. Locked layers and descendants of
locked frames remain selectable but reject edits
until unlocked. Ctrl/Command-Z undoes and Ctrl/Command-Y redoes local edits
(Shift-Z also redoes); page keyboard listeners are removed on unmount. Input fields
retain native undo/redo. Save design persists current preferences through the
existing validated/authorized PUT and stays on the page; errors retain the draft.
`useDocumentDesignDraft` hands the whole preference draft between the drawer and
the page through Nuxt state, keyed by document kind and company. Back retains it
and returns to the originating route/query, including Sales settings. Reopening
Preference restores it; Cancel or closing that drawer discards unsaved changes.
These drafts last through SPA navigation, not a browser reload. Direct visits load
saved preferences for `entryCompany`; denied management access never mounts the
editor. Load failures offer Retry.

The Content panel at the top of the selected text/image inspector uses
`apps/erp/features/print-design/shared/components/DocumentDesignerDataBinding.vue` for both existing and new layers. **Link to data**
offers searchable groups for Company, Customer, Document, Totals and (within a
repeating product layer) Item row. It previews the selected source; document sample
values are only for the design canvas. Switching to Custom text retains the visible
value as escaped editable text; Uploaded image and the adjacent upload control use
an image instead of the data source. The quick **+ Text**, **+ Linked data** and
**+ Image** buttons insert inside a selected frame, or add a page section otherwise.
Root live-field sections and their value children edit the same source.

`apps/erp/features/erp/quotes/shared/utils/quote-bindings.ts` owns the compatible field catalog and display values from
the supplied document/company, including formatted dates, money, addresses and
per-row item values. Optional section/element `binding` properties extend the
existing version-1 design JSON; an empty element binding explicitly disconnects a
native field, while an absent binding retains its template source. Existing image
overrides remain uploaded images. `setQuoteLayerBinding` in `apps/erp/features/erp/quotes/shared/utils/quote-layers.ts`
applies the same operation to root sections, native children and custom children;
changes preserve layout/styles and participate in local undo/redo and saved designs.
`apps/erp/features/erp/quotes/shared/components/QuotesDocument.vue` and `QuoteLayer.vue` resolve the saved sources for both canvas
and print/public output. Text/images cannot use incompatible sources. Item fields
are available only in repeated layers; **Product details · each row** is a frame
that accepts new child layers and repeats their bindings for each product. Moving
these children outside their row scope is blocked. Required product names, line
amounts and summary amounts retain their original source and cannot become static;
the inspector explains this beside the disabled selector. Locked layers inherit
the same edit restriction for bindings.

`npm run test:document-designer` covers geometry, constraints, saved JSON and protected
sections. `tests/erp-quotes-browser.test.ts` uses mocked APIs and actual Chromium
pointer input to cover movement at 75%/150%, resizing, cancellation, history, groups,
clipboard, locking, inline text and mobile layout, alongside quote/order save/print
regressions. These tests do not write to a database.
`node tests/run-print-template-browser.mjs document-designer-browser.html` checks
canvas/print geometry, hidden-layer spacing, cancellation, resized totals and
validated style saves in an isolated Chromium fixture. It uses the real-time CDP
runner and resolves only the used Lucide icons for the fixture bundle.
`node tests/run-print-template-browser.mjs document-designer-page-browser.html`
checks the actual page components and preference handoff: viewport/sidebar layout,
keyboard history, failed saves, Back/Cancel, company/document isolation, settings
return, denied access and load retry, using mocked APIs without database writes.
`node tests/run-print-template-browser.mjs document-designer-layers-browser.html`
checks independent logo/text movement, sibling stability during logo resizing,
contextual inspector controls, child undo/redo/cancellation, inherited locks,
parent and custom nested frame transforms/duplication, rotated parents, 150% zoom,
save/reopen with live values and canvas/print geometry parity.
`node tests/run-print-template-browser.mjs document-designer-bindings-browser.html`
checks existing/new/nested text and image links, field search/preview, real document
and per-row values, disconnect/reconnect, escaped text, history, source protection,
locks, validated save/reopen and sales-order field labels, without database writes.

Quote, sales-order, receipt and label adapters share `apps/erp/features/erp/shared/components/DocumentDesignerTools.vue`,
`TextProperties.vue`, `CanvasToolbar.vue`, `useDocumentSections` and draft history.
Shared tools offer template application, page presets, custom sections with an optional
first-line heading, plain/bulleted/numbered text and borders. Sections use escaped text,
never HTML. Document-specific bindings/renderers retain quote totals and printer limits.
Reorder/duplicate/delete share guards; quote items/totals cannot be removed or copied.

Table selection shows shared `apps/erp/features/print-design/shared/components/DocumentDesignerTableProperties.vue` and
`ColumnWidth.vue` controls below the frame properties in Design. These control
columns and cells; individual row-template layers also expose typography/geometry.
Optional `tableStyle` JSON configures minimum body/header
heights (mm), cell padding (mm), body/header type sizes (pt), vertical alignment and
border thickness (mm). Quote product images support independent width/height (5–80 mm),
contain/cover and beside/above placement. Image boxes shrink into narrow columns and
text wraps below when necessary. Table section width is a percentage; alignment uses
the section alignment. Headers allow line breaks. Visible column widths are displayed
as percentages with sliders/numeric inputs and are normalized without changing hidden
columns. Header dividers support pointer dragging/cancellation and arrow-key resizing
(Shift increases the step). A gesture is one undo step; it changes presentation only.
Rows grow beyond their minimum to fit content. Preview/print use the same settings;
legacy designs without `tableStyle` retain their previous layout.

Page setup also supports an optional **Professional proposal** layout and live item
thumbnails within material descriptions. Standard designs retain their existing
appearance. Text sections can treat their first line as a heading; consecutive left
and right text columns render side by side, returning to full width when unpaired.
Live fields can use sign-off/signature or customer-care footer presentation. These
are optional version-1 JSON properties using the existing section/column kinds.
The professional totals show Gross total, the actual discount, Other and Net total;
the style does not set prices, discounts or financial workflow defaults.

The professional header reads the selected company's current logo, name, address,
phone, email and GSTIN through `apps/erp/server/features/erp/quotes/quote-document.ts`. Preferences GET
returns this public company profile for the designer, and saved quote detail includes
`documentCompany` plus the linked customer's most recently updated active address.
Signed public quotes use the same profile/address reader. Address lookup requires the
company/client link and excludes addresses belonging to another company. Bank and
authentication fields are not selected. Missing logo/contact details are omitted;
adding them in company settings populates later previews without embedding a copy
in the design. Item thumbnails use the owned variant's first current image and fall
back to an image placeholder; standalone/custom lines have no catalog image.
The shared `apps/erp/features/erp/quotes/shared/utils/quote-document.ts` formats addresses and accepts HTTPS images,
PNG/JPEG data URLs and CDN object keys, rejecting executable/credentialed URLs.

`apps/erp/features/erp/quotes/shared/utils/quote-design.ts` allowlists content and fields, limits 30 sections and 7 columns,
requires one visible item table/totals and visible item name/amount columns, validates
PNG/JPEG data URLs (350 KB encoded per image, 1.5 MB design total) and rejects remote/SVG
images. The upload UI accepts PNG/JPEG/WebP up to 10 MB, checks signatures and
resizes/compresses through the shared designer image helper before storage.
Legacy layouts retain their section flow and original single-sheet image bounds.
Optional section JSON stores frames (`frameWidth`, `frameHeight`, `x`, `y`), styling,
locks and group IDs, without database columns or migrations. Moving a flow section
stores its original height in `flowHeight` as a hidden placeholder so neighboring
sections retain their positions. New independent images and pasted layers do not
reserve flow space. Reset position/size returns a layer to document flow. Frame
height is a minimum so live text/tables grow rather than clipping content. Width/X
stay within the selected sheet; vertical positions support longer documents up to
the validated 5,000 mm limit. Colors/fonts and image fit are allowlisted.
`apps/erp/features/erp/quotes/shared/components/QuotesDocument.vue` applies these properties in preview and print, excludes canvas
controls/grid from output and compensates print margins for physical placement.
No raw HTML or
executable expressions are stored. `apps/erp/features/erp/quotes/shared/components/QuotesDocument.vue` renders the same live design
in the designer, `PrintPreview.vue` browser print/Save PDF, draft review and public
customer page. Detail/public reads return the current authorized company design;
changing it updates presentation of saved quotes without changing document amounts.
The source writer and invoice conversion snapshots do not embed large design images.
Browser PDF output uses the selected A4/A5/Letter size with saved margins and repeating table headings.
Issued-invoice emails keep their existing invoice PDF renderer.
Accepted-edit and customer-response policies apply to existing quotes too.

Accepted quotes are locked by default in the editor and source writer; preferences
can allow editing. Generated Quote/QuoteItem/QuoteCustomFieldValue writes and generic
mutations of quote GeneralPreference records cannot bypass the source APIs. A linked
issued invoice is never silently changed when its quote is edited.

Share quote generates a 30-day signed, revision-bound `/quote/:token` link for print,
copy or manual WhatsApp sharing. For companies with automatic quote notifications
enabled, the share transaction also queues one client notification for that revision;
it performs no external send before commit. The notification schema is separately
prepared, and absent/disabled notification setup leaves sharing unchanged. See
[WHATSAPP-NOTIFICATIONS.md](<../../connect/whatsapp-business/NOTIFICATIONS.md>). `quote-share.ts` uses QUOTE_SHARE_SECRET, receipt/session
signing secrets or NUXT_AUTH_PASSWORD (minimum 32 characters); domain-separated HMAC
signatures prevent reuse of receipt tokens. Public GET/POST `/api/quote-share` expose
only that quote/company and record one final ACCEPTED/DECLINED response. Approval
must be enabled, the quote current/unexpired, and status DRAFT/SENT. Responses bump
the revision; their original link remains readable until another staff edit. Stale
links, altered tokens and changed repeat decisions reject. Same-decision retries do
not issue again. The public page requires no seller login and is excluded from the
auth plugin's remembered ERP route.

Conversion modes are none, draft or issue-and-email. `quote-workflow.ts` serializes
company/quote writes and persists `_erpQuote.workflow`. Draft invoices store a quote
snapshot and source revision there; they create no Bill, stock or journal until Issue.
`/erp/invoice-drafts` lists/reviews them and is linked from Invoices and the quote
table. Explicit issue requires a current draft revision. Issued invoices use the
existing Credit/PENDING bill source, client membership and ERP receivable setup.
Catalogue lines resolve owned stock by variant/barcode/size; ambiguous/missing stock
requires review. Document discounts allocate in cents before creating invoice lines;
signed zero-tax amount-only adjustments have zero quantity and do not record returns.
The existing source handles stock, native posting and generated coupons at issue.
The source receipt `quote-invoice` plus saved Bill ID prevents duplicate invoices.

Conversion failures roll back to a savepoint while retaining quote acceptance and a
visible retry error. `quotes/:id/workflow` supports retry, explicit draft issue and
email retry. Company currency and issued quote contents are captured with the link;
they do not require a Bill currency column. After issue commits and its connection
is released, `quote-invoice-email.ts` sends the PDF using the existing SMTP_HOST/PORT/
USER/PASS configuration. It reads the issued Bill's client email, current invoice
entries and receipt-derived balance under a Bill read lock; the issued quote snapshot
retains reference/notes/terms. It serializes delivery by quote and records Pending/Sent/Failed.
Email failure never undoes acceptance or creates another Bill. Retry is a staff action;
there is no background email worker. SMTP acceptance is recorded as Sent, not delivery
confirmation; a transport/commit failure after provider acceptance can leave an
uncertain send requiring staff review. Invoice payment stays pending until receipts.

Validation: `npm run test:quotes` runs isolated type checks, mocked source/API tests and
an isolated Chrome/Edge fixture mounting the real list/add/edit routes and shared editor
with Vue Router and UI stand-ins. The fixture covers table-first entry, Add/Back/Edit
navigation, company query preservation, unsaved navigation guards, failed saves/retries,
item pricing, preview, filters, exports, preferences/defaults, accepted locks, draft
issue, public acceptance, sharing, design image/text editing, undo/redo, save/reload and deletion;
it does not exercise authenticated Nuxt login or real database writes.
For schema validation, set `QUOTE_READONLY_DATABASE=1` and run
`node --import tsx --test tests/erp-quotes.test.ts tests/quote-preferences.test.ts`;
the extra tests use READ ONLY and EXPLAIN without ANALYZE, never executing DML or
schema changes. Workflow tests exercise the actual source writer with in-memory
transactions; SMTP is replaced by a capture so no real messages are sent.
