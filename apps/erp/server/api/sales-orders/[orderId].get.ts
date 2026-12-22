import {createError,defineEventHandler,getRouterParam} from 'h3'
import {pool} from '../../../../../server/db'
import {salesDocumentActor} from '../../features/erp/quotes/erp-quotes'
import {readSalesOrder} from '../../features/erp/sales-orders/sales-orders'
export default defineEventHandler(async event=>{
 const {companyId}=await salesDocumentActor(event, 'viewSalesOrders'),id=getRouterParam(event,'orderId')
 if(!id)throw createError({statusCode:400,statusMessage:'Select a sales order.'})
 const db=await pool.connect()
 try{await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');const result=await readSalesOrder(db,companyId,id);await db.query('COMMIT');return result}
 catch(error){await db.query('ROLLBACK');throw error}finally{db.release()}
})
