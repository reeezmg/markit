import { afterSalesRoute } from '../../features/after-sales/shared/after-sales-route'
import { serviceStaffList } from '../../features/after-sales/shared/after-sales'
export default afterSalesRoute(false, (db, company) => serviceStaffList(db, company))
