import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { serviceJobList } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(false, ['viewAfterSales'], (db, company, _actor, input) => serviceJobList(db, company, input))
