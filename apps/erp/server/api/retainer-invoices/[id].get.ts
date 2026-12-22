import { invoiceProgramRoute } from '../../features/erp/billing/invoice-program-route'
import { readRetainer } from '../../features/erp/retainer-invoices/retainer-invoices'
export default invoiceProgramRoute('viewRetainers', false, (db, ctx, _body, id) => readRetainer(db, ctx.companyId, id))

