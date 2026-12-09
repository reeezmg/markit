import {defineEventHandler} from 'h3';
import report from './gstr3b.get';
import {gstExcel} from '~/apps/erp/server/features/reports/gst/report-gst-excel';
export default defineEventHandler(async event=>gstExcel(event,await report(event),'gstr3b'));
