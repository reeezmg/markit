import { retainerActionPermissions } from '~/apps/erp/features/erp/shared/utils/sales-access'
import { invoiceProgramRoute } from '../../../features/erp/billing/invoice-program-route'
import { retainerAction } from '../../../features/erp/retainer-invoices/retainer-invoices'
export default invoiceProgramRoute('viewRetainers', retainerActionPermissions, (db, ctx, body, id) => retainerAction(db, ctx, id, body))

