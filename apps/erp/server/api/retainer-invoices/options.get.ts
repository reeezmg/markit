import { invoiceProgramRoute } from '../../features/erp/billing/invoice-program-route'
import { retainerOptions } from '../../features/erp/retainer-invoices/retainer-invoices'
export default invoiceProgramRoute('viewRetainers', false, (db, ctx) => retainerOptions(db, ctx.companyId))

