import { invoiceProgramRoute } from '../../features/erp/billing/invoice-program-route'
import { readRecurringInvoice } from '../../features/erp/recurring-invoices/recurring-invoices'
export default invoiceProgramRoute(false, (db, ctx, _body, id) => readRecurringInvoice(db, ctx.companyId, id))

