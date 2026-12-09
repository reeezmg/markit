import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { serviceCatalog } from '../../../features/after-sales/shared/after-sales-catalog'
export default afterSalesRoute(false, (db, companyId, _actor, input) => serviceCatalog(db, companyId, input))
