import { defineEventHandler, getQuery } from 'h3';
import { pool } from '~/server/db';
import { reportCompany } from '~/apps/erp/server/features/reports/shared/report-access';
import { outwardTaxReport } from '~/apps/erp/server/features/reports/gst/report-gst-source';
import { taxAccountingReport, reportWindow } from '~/apps/erp/server/features/reports/shared/report-accounting';
export default defineEventHandler(async (event) => {
  const session = await useAuthSession(event),
    companyId = await reportCompany(event, 'viewGstReport'),
    { from, to } = reportWindow(getQuery(event));
  const [source, accounting] = await Promise.all([
    outwardTaxReport(pool, companyId, from, to, session.data.cleanup ?? false),
    taxAccountingReport(pool, companyId, from, to),
  ]);
  return { ...source, accounting };
});
