import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { registerManualProduct } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(true, ['viewAfterSales'], registerManualProduct, 'manageServiceUnits')
