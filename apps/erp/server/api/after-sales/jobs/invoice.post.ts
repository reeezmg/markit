import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { invoiceServiceJob } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(true, ['viewAfterSales'], invoiceServiceJob, 'issueServiceInvoice', 'issueInvoice')
