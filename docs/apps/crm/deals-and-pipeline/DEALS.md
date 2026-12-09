## Commercial context and communication

### Sales / ERP deal rules

CRM Settings includes disabled-by-default sales rules with a name, event, pipeline,
optional starting open stage, target stage, forward-only option and an automatic loss
reason when targeting Lost. Events cover quotation SENT/ACCEPTED/DECLINED/EXPIRED,
sales order CONFIRMED/CLOSED/CANCELLED, invoice PAID/PENDING and invoice cancellation
or soft deletion. Rules change only the deal stage/outcome/probability and normal CRM
follow-ups/audit; source sales records, values, payments, stock and journals are not
modified. No rule is installed or enabled automatically.

`crm-sales-rules.ts` reads only explicit QUOTE/BILL/SALES_ORDER links. Ecommerce ORDER
links remain view-only for this automation. Multiple deals for one client are never
matched just by client identity. Linking validates the company/client and initializes
the enabled rules' observations. Saving a new, edited or re-enabled rule starts a new
server-generated revision and baselines its currently linked records; unrelated
settings saves retain the revision. This prevents replaying historical document states.

The existing protected `/api/cron/crm` job runs every 15 minutes and now includes
companies with CRM settings even when no tasks are due. Admin/managers can run saved
rules immediately with `POST /api/crm/sales-rules/run` from **Check rules now**. Both
paths use the existing company CRM advisory lock and transaction. This is observed
state automation, not a sales event stream: intermediate transitions between checks
can collapse to the latest state. Newly linked documents establish a baseline rather
than immediately matching their current state.

Only relevant status/payment transitions trigger rules. Each rule revision/link has
an append-only `CrmAudit` sales-rule observation cursor; unchanged/repeated checks do
nothing. Closed/archived deals, inactive owners/clients, mismatched document clients,
nonmatching pipeline/from-stage and same/backward stages (when forward-only) are
skipped with audit evidence. Rules run in their displayed priority order (movable earlier/later); the first applicable rule wins and one deal changes at most once per check. Overlapping
enabled rules for the same event/pipeline/from-stage are rejected. Automatic wins use
the usual follow-up logic and automatic losses require the configured reason. No
physical schema change, new table or migration is required; settings and audit JSON
contracts are recorded in `schema.zmodel`.

Embedded client context reads company-owned invoices, quotes, ecommerce orders, registered products and earlier storefront activities (up to 50/type). After-sales reads/links honor `includeAfterSales`. Invoices and quotations open existing editors; orders have a scoped summary. CRM detail work/audit lists cap at 100; main lists are paginated and calendar loads at most 5,000 events with a notice.

Email and WhatsApp activities are conversation logs, not mailbox synchronization or outbound sends. HTTPS references are links rather than binary uploads. Manual WhatsApp links and Connect permission controls remain available. CRM changes never grant consent. The CRM Campaigns page is retired. Underlying campaign API support and existing marketing data remain intact; saved CRM segments are not campaign recipient audiences.

