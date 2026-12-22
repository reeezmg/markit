import { recurringActionPermissions } from '~/apps/erp/features/erp/shared/utils/sales-access'
import { invoiceProgramRoute } from '../../../features/erp/billing/invoice-program-route'
import { recurringAction } from '../../../features/erp/recurring-invoices/recurring-invoices'
export default invoiceProgramRoute('viewRecurring', recurringActionPermissions, (db, ctx, body, id) => recurringAction(db, ctx, id, body))

