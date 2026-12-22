import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { serviceProductList } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(false, ['viewAfterSales', 'processReturn'], (db, company, _actor, query) => serviceProductList(db, company, query))
