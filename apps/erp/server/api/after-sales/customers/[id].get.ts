import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { customerServiceHistory } from '../../../features/after-sales/shared/after-sales-customer-history'
export default afterSalesRoute(false, ['viewAfterSales'], (db, company, _actor, input) => customerServiceHistory(db, company, input))
