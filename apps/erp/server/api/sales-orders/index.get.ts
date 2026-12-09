import {defineEventHandler,getQuery} from 'h3'
import {pool} from '../../../../../server/db'
import {quoteCompany} from '../../features/erp/quotes/erp-quotes'
import {salesOrderListQuery} from '../../features/erp/sales-orders/sales-orders'
export default defineEventHandler(async event=>{
 const {companyId}=await quoteCompany(event)
 const query=salesOrderListQuery(companyId,getQuery(event)),{rows}=await pool.query(query.sql,query.values)
 return {...rows[0],total:Number(rows[0].total)}
})
