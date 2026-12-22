import { invoiceProgramRoute } from '../../features/erp/billing/invoice-program-route'
import { listRecurringInvoices } from '../../features/erp/recurring-invoices/recurring-invoices'
export default invoiceProgramRoute('viewRecurring', false, async (db, ctx, query) => ({ rows: await listRecurringInvoices(db, ctx.companyId, query.q, query.status), permissions: ctx.grant.actions }))

