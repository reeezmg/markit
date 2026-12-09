import { invoiceProgramRoute } from '../../../features/erp/billing/invoice-program-route'
import { retainerAction } from '../../../features/erp/retainer-invoices/retainer-invoices'
export default invoiceProgramRoute(true, (db, ctx, body, id) => retainerAction(db, ctx, id, body))

