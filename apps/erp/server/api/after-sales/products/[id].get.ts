import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { serviceProductDetail } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(false, (db, company, _actor, query) => serviceProductDetail(db, company, query.id))
