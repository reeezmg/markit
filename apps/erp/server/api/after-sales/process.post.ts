import { afterSalesRoute } from '../../features/after-sales/shared/after-sales-route'
import { processServices } from '../../features/after-sales/shared/after-sales'
export default afterSalesRoute(true, ['viewAfterSales'], (db, company) => processServices(db, company), 'processAfterSales')
