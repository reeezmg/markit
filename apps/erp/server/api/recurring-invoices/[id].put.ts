import { invoiceProgramRoute } from '../../features/erp/billing/invoice-program-route'
import { saveRecurringInvoice } from '../../features/erp/recurring-invoices/recurring-invoices'
export default invoiceProgramRoute('viewRecurring', 'editRecurring', (db, ctx, body, id) => saveRecurringInvoice(db, ctx, body, id))

