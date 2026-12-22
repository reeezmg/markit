import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { updateCustomerProduct } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(true, ['viewAfterSales'], updateCustomerProduct, 'manageServiceUnits')
