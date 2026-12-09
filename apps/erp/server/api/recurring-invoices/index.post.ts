import { invoiceProgramRoute } from '../../features/erp/billing/invoice-program-route'
import { saveRecurringInvoice } from '../../features/erp/recurring-invoices/recurring-invoices'
export default invoiceProgramRoute(true, (db, ctx, body) => saveRecurringInvoice(db, ctx, body))

