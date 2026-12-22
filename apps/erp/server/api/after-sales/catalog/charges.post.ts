import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { saveServiceCharge } from '../../../features/after-sales/shared/after-sales-catalog'
export default afterSalesRoute(true, ['viewServiceCatalog'], saveServiceCharge, 'manageServiceCharges')
