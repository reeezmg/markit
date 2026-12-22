import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { saveConfiguration } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(true, ['viewServicePlans'], saveConfiguration, 'manageServicePlans')
