import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { saveServiceJob } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(true, ['viewAfterSales'], saveServiceJob, 'manageServiceJobs')
