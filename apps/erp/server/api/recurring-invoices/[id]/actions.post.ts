import { invoiceProgramRoute } from '../../../features/erp/billing/invoice-program-route'
import { recurringAction } from '../../../features/erp/recurring-invoices/recurring-invoices'
export default invoiceProgramRoute(true, (db, ctx, body, id) => recurringAction(db, ctx, id, body))

