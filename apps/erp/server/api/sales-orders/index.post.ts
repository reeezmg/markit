import {defineEventHandler,readBody} from 'h3'
import {pool} from '../../../../../server/db'
import {salesDocumentActor} from '../../features/erp/quotes/erp-quotes'
import {writeSalesOrder} from '../../features/erp/sales-orders/sales-orders'
export default defineEventHandler(async event=>{
 const context=await salesDocumentActor(event, 'viewSalesOrders', 'editSalesOrders')
 const body=await readBody(event),db=await pool.connect()
 try {await db.query('BEGIN');const result=await writeSalesOrder(db,context,body);await db.query('COMMIT');return result}
 catch(error){await db.query('ROLLBACK');throw error}finally{db.release()}
})
