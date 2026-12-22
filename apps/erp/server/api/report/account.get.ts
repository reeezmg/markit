import {defineEventHandler,getQuery} from 'h3';
import {pool} from '~/server/db';
import {reportCompanies} from '~/apps/erp/server/features/reports/shared/report-access';
import {accountingReport,reportWindow} from '~/apps/erp/server/features/reports/shared/report-accounting';
export default defineEventHandler(async event=>{
 const ids=await reportCompanies(event, 'viewAccountsReport'),{from,to}=reportWindow(getQuery(event));
 return accountingReport(pool,ids,from,to);
});
