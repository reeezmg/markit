import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { configurationList } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(false, ['viewServicePlans', 'manageServiceUnits'], (db, company, _actor, query) => configurationList(db, company, query))
