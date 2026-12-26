Storetools internal app documentation. Source paths in backticks are relative to `storetools/`, unless stated otherwise. Start with [this app guide](<../README.md>); shared identity, company scope and settings are in [shared features](<../../../shared/README.md>).

## Client / CRM Pages

The seller user dropdown exposes Client at `/client` in both sidebar modes. The
standalone Client item is omitted from ERP. Opening this global shortcut preserves
the selected section; the CRM-specific `/client?from=crm` link still selects CRM.

### Dedicated CRM (`/crm`)

CRM reuses this existing `/client` page for all clients and leads. Its single
**Clients / leads** sidebar link opens `/client?from=crm`; `/crm/leads` redirects
there with company/client query context preserved. The overview's Active leads card
opens this same directory. In CRM mode, selecting a name or Row Actions →
**CRM details** opens `apps/crm/features/client/index/components/CRMClientPanel.vue` in a slideover on the same page, preserving
the membership's company. Deep links use `crmClient` and `entryCompany`.
Client identity creation/editing and membership activation remain in the existing
forms below. Company-specific owner, qualification, source, tags and custom fields
are controlled CRM attributes on CompanyClient; they do not duplicate client identity.
Deals/activities reference existing company clients directly. See [ARCH-crm.md](<../README.md>).
Staff row actions include **Add task**, prefilling that row's client and company;
the CRM-mode toolbar also offers an unlinked **Add task** action. The shared
`apps/crm/features/client/index/components/CRMTaskComposer.vue` authorizes the selected company and opens the existing
activity editor. Client CRM details offers Add task alongside Add activity.
CompanyClient retains the two CRM metadata columns. The former business-account
relation was removed on 23 November 2026; see ARCH-crm.md for the verified state.

### Client (`/client`)

**Files:**
- `apps/crm/pages/client/index.vue` — client management table
- `apps/erp/features/erp/billing/shared/components/BillingAddClient.vue` — shared add/link client modal (used in both client page and billing)

**ZenStack hooks used:**
`useFindManyCompanyClient`, `useCountCompanyClient`, `useFindUniqueClient`, `useCreateClient`, `useUpdateClient`, `useUpdateManyClient`, `useUpdatePipeline`, `useUpdateBill`

**Tables touched:** `clients`, `company_clients`, `pipelines`, `bills`, `entries`

---

#### Client List (`index.vue`)
- Lists `CompanyClient` memberships through the page's table company scope, including their shared `Client` and company details. Table row IDs are `companyId:clientId`; row actions use the separate `clientId` and `companyId` values.
- Service history appears in row actions only when that row's owning company enables after-sales; mixed-company tables check each owner independently.
- Points, active status, and flat CRM `pipelineStatus` are displayed from the current company's `CompanyClient` row (included via `companies` relation, filtered by companyId)
- Bills are included with entries — expandable rows show bill history per client
- Search by `name`, `email`, or `phone` (OR condition)
- **Toggle status:** flips `CompanyClient.status` individually via `useUpdateCompanyClient` or bulk via `useUpdateManyCompanyClient`
- **Delete bill:** confirmed, owner-scoped POST to `/api/billSale/deleteBill`.
  The full lifecycle restores sold stock, reverses connected native journals,
  adjusts loyalty/coupon contributions and removes staff-credit source entries.
  It preserves the archived old ledger. Errors remain visible and the list refreshes
  only after success. This is separate from removing the client profile.
- **Edit bill notes:** inline popover with textarea + save button
- **Download as VCF:** exports all current page's clients as `.vcf` vCard file (name, phone, email) — useful to import into phone contacts
- **Pipeline management:** dropdown per client to move through stages (new → prospect → viewing → reject → close)

**Company forms and row actions:**
- **Service history** is inside each customer's Actions dropdown. It opens `/after-sales/customers/:clientId?entryCompany=:companyId` for that membership. `apps/erp/features/after-sales/customers/[clientId]/components/AfterSalesCustomerHistory.vue` lists purchased stock lines and registered units with server-side search/paging. Registered units expose **Actions → View**, linking to `/after-sales/products/:customerProductId` with the same company. Unregistered earlier purchases are marked and do not receive automatic service records or agreements.
- `BillingAddClient` receives `allowCompanySelection` on this page, using an independent form scope and defaulting new records to the head office. Billing callers continue to inherit their billing form's company.
- `apps/crm/features/client/index/components/ClientMembershipForm.vue` edits shared contact details through `/api/clients/membership` after checking the selected company membership. The form explains that contact details are shared.
- Company changes use the confirmed transfer preview. The shared Client identity stays in place; the source membership's dependent records and points move, destination membership links are reused, and destination document numbers are allocated transactionally.
- Client Delete soft-removes only the selected membership by setting
  `CompanyClient.status=false`; no Client or CompanyClient row is deleted.
  Shared identity, points, company links, bills and accounting attribution remain
  intact; no bill reversal or stock adjustment occurs. It uses the existing inactive
  state, so the client remains visible under inactive/all filters and can be activated
  again. Other companies' memberships are unchanged. Bulk status actions target
  explicit company/client pairs. Bill actions retain each bill's stored company.
  None of these actions switch the auth session.

**Pipeline change logic (`changePipeline`):**
- `/api/clients/pipeline` updates the selected company's CompanyClient stage and Pipeline's actual String[] stage fields together in a serializable transaction.
- Stages: `new`, `prospect`, `viewing`, `reject`, `close`. These fields are scalar arrays, not M2M relations.

**Bulk actions:**
- Activate / Deactivate selected clients for the current company: `useUpdateManyCompanyClient({ status: true/false })`
- VCF export: downloads all current-page clients as a single `.vcf` contact file (`generateVcf()` utility)

**Expandable sub-table per client:** shows client's bills with columns: Inv#, Date, Entries count, Value, Notes

**Add client modal:** `BillingAddClient` component (shared with billing flow)

**Pagination:** `useCountCompanyClient` with same filters; standard page/pageCount controls

**Columns:** Name, Phone, Email, Pipeline Status (badge + dropdown to change), Active status, Actions (Service history, Edit, Delete)

---

#### `apps/erp/features/erp/billing/shared/components/BillingAddClient.vue` — Shared Add Client Modal
Used in both the client page and the billing page to add or link a client.

- Looks up client in real-time by phone using `useFindUniqueClient({ where: { phone: '+91{phone}' } })`
- Phone numbers stored with `+91` prefix hardcoded — India-specific
- **New client:** creates `Client` + `CompanyClient` in one Prisma nested write
- Name and email are optional in the shared Add Client modal, including billing and the client directory. A valid 10-digit phone number is still required. A blank name is stored as an empty string using the existing Client string field; existing client linking also accepts an unnamed client.
- **Existing client (from another store):** only creates a new `CompanyClient` link to current company — no duplicate `Client` created
- Keyboard-driven enter flow: phone → name → email → continue button
- `invalidateQueries: false` on create/update (manual cache control, caller refreshes as needed)
- Emits `clientAdded(id, name, phone)` to parent after success

---
