import {defineEventHandler} from 'h3';
import report from './gstr1.get';
import {gstExcel} from '~/apps/erp/server/features/reports/gst/report-gst-excel';
export default defineEventHandler(async event=>gstExcel(event,await report(event),'gstr1'));
