# Backend and data access

Use the owning app route and server feature conventions. Follow the existing workflow when changing an endpoint. Keep transport handling in the route and reusable business logic in its owning server feature. [Source organization](../architecture/ORGANIZATION.md) · [Shared API contracts](../architecture/API.md)

## Choose the data access path

| Work | Use |
|---|---|
| Ordinary model CRUD with an existing policy and supported query shape | Use ZenStack and the existing scoped hooks or enhanced client. Verify the model policy in `schema.zmodel` and the company behavior of that endpoint. Request only needed fields and relations. |
| A domain action with validation, permissions or side effects beyond model CRUD | Use the existing dedicated API and business writer. Reuse its access layer and transaction boundary. |
| A set-based report, complex joins/aggregates, PostgreSQL functions, explicit locks or an established SQL transaction | Use parameterized SQL through the shared `pg` pool when it fits the existing contract. Apply company predicates and authorization explicitly because raw SQL bypasses ZenStack policies. |

The generated model endpoint enhances the Prisma client for the authenticated actor and wraps it with organization read scoping. Product list hooks and the bill creation handler illustrate different paths. An unenhanced Prisma client also requires explicit permission and scope checks. [Model endpoint](<../../server/api/model/[...].ts>) · [Products list](../../apps/erp/pages/products/index.vue) · [Shared pool](../../server/db.ts) · [Bill creation](../../apps/erp/server/api/bill/create.post.ts)

## Design the request

- Authenticate and resolve the authorized company scope before protected reads or writes. Treat route parameters, body values and headers as requested inputs. Verify referenced records belong to the permitted company. Use the existing scope helpers that fit the route and preserve read versus write scope. Give validation, forbidden access and conflicts their distinct responses.
- Validate filters, sort keys, page size and body shape. Bind SQL values, and allowlist any identifiers or sort expressions used to construct a statement. Return only fields the caller needs, with a stable order and pagination metadata. Keep existing callers compatible when changing a response.
- Keep writes that must succeed together in one transaction. Use the same checked-out client for all steps, including relevant locks and posting calls. Commit or roll back, then release the client in `finally`. Keep external network calls and retry delays outside the transaction when the workflow allows. Preserve the existing request-id, revision and audit behavior where it applies.

Read the scope helper and the actual handler. The bill path shows company locking and an idempotent source write within one transaction. Use it to trace the domain contract. [Company request scope](../../server/utils/companyRequestScope.ts) · [Company locks](../../server/utils/lockCompanyRequest.ts) · [Save receipts](../../server/utils/source-save-request.ts)

## Make requests faster without breaking the contract

1. Reduce work first. Select only needed fields, use set-based queries to avoid per-row calls, enforce page and batch limits, and fetch detail or history when opened. Measure query count and time on representative data before choosing a more complex query or proposing an index.
2. Run independent operations together after shared authorization and validation. For example, two independent bounded reads can use `Promise.all` if each may use its own pooled connection and the results do not need the same snapshot. Reuse results within the request and keep fan-out within the pool's capacity.
3. Keep dependent operations ordered. Calls to `client.query` on one checked-out client queue on that connection, including when wrapped in `Promise.all`. The Sales list handler has this shape. If its reads ever need the same snapshot, preserve or establish the appropriate transaction boundary, or combine them in one statement. Avoid borrowing another client for work that belongs to the same transaction.
4. Make failure semantics explicit. A required read can fail the whole request. An optional result may have its own error state when the response contract supports partial data. A rejected promise leaves other started operations running. Use bounded concurrency for batches, release connections before retry delays, and retry writes only under the feature's established consistency and idempotency rules.

For frontend reads, scope query keys by company and all relevant filters. Deduplicate identical work, disregard stale requests, and invalidate only affected queries after confirmed writes. For caching across requests, include the necessary company and authorization scope and define freshness and invalidation. [Sales list handler](../../apps/erp/server/api/billSale/findManyBills.post.ts) · [Sales detail panel](../../apps/erp/features/erp/sales/components/SalesDetailPanel.vue)

Schema and posting-function changes start in `schema.zmodel` under the repository's database instructions. Any index or schema proposal requires its own authorized application step. [Database guide](../database/README.md)
