import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { archiveConfiguration } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(true, ['viewServicePlans'], archiveConfiguration, 'archiveServicePlans')
