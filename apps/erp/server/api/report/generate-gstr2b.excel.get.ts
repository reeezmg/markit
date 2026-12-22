import { reportCompany } from '~/apps/erp/server/features/reports/shared/report-access'
import {defineEventHandler} from 'h3';
import report from './gstr2b.get';
import {gstExcel} from '~/apps/erp/server/features/reports/gst/report-gst-excel';
export default defineEventHandler(async event=>{
  await reportCompany(event, 'viewGstReport', true)
  return gstExcel(event,await report(event),'gstr2b')
});
