import {defineEventHandler,getQuery} from 'h3';
import {pool} from '~/server/db';
import {reportCompanies} from '~/apps/erp/server/features/reports/shared/report-access';
import {reportWindow} from '~/apps/erp/server/features/reports/shared/report-accounting';
import {profitReport} from '~/apps/erp/server/features/reports/profit/report-profit';
export default defineEventHandler(async event=>{
 const session=await useAuthSession(event),ids=await reportCompanies(event, 'viewProfitReport'),{from,to}=reportWindow(getQuery(event));
 return profitReport(pool,ids,from,to,session.data.cleanup??false);
});
