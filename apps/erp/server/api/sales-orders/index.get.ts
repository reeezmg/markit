import {defineEventHandler,getQuery} from 'h3'
import {pool} from '../../../../../server/db'
import {salesDocumentActor} from '../../features/erp/quotes/erp-quotes'
import {salesOrderListQuery} from '../../features/erp/sales-orders/sales-orders'
import {assertSalesActions} from '../../features/erp/billing/sales-access'
export default defineEventHandler(async event=>{
 const { companyId, grant } = await salesDocumentActor(event, 'viewSalesOrders')
 const params = getQuery(event)
 if (params.export === '1') assertSalesActions(grant, 'exportErpReports')
 const query=salesOrderListQuery(companyId,params),{rows}=await pool.query(query.sql,query.values)
 return {...rows[0],total:Number(rows[0].total), permissions: grant.actions}
})
