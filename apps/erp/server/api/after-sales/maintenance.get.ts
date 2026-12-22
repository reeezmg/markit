import { afterSalesRoute } from '../../features/after-sales/shared/after-sales-route'
import { maintenanceList } from '../../features/after-sales/shared/after-sales'
export default afterSalesRoute(false, ['viewAfterSales'], (db, company, _actor, query) => maintenanceList(db, company, query))
