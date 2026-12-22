import { invoiceProgramRoute } from '../../features/erp/billing/invoice-program-route'
import { listRetainers } from '../../features/erp/retainer-invoices/retainer-invoices'
export default invoiceProgramRoute('viewRetainers', false, async (db, ctx, query) => ({ rows: await listRetainers(db, ctx.companyId, query.q, query.status), permissions: ctx.grant.actions }))

