import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { configurationList } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(false, (db, company, _actor, query) => configurationList(db, company, query))
