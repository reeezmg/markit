import { afterSalesRoute } from '../../../features/after-sales/shared/after-sales-route'
import { previewConfiguration } from '../../../features/after-sales/shared/after-sales'
export default afterSalesRoute(false, ['viewServicePlans'], async (db, company, _actor, query) => previewConfiguration(db, company, query), 'manageServicePlans')
