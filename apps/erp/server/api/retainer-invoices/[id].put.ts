import { invoiceProgramRoute } from '../../features/erp/billing/invoice-program-route'
import { saveRetainer } from '../../features/erp/retainer-invoices/retainer-invoices'
export default invoiceProgramRoute('viewRetainers', 'editRetainers', (db, ctx, body, id) => saveRetainer(db, ctx, body, id))

