import { dailyReport } from '~/apps/erp/server/features/reports/daily/report-daily';
import { dailyReportBlock, dailyReportBlocks, type DailyReportBlock } from '~/apps/erp/server/features/reports/daily/report-daily-blocks';
import { defineEventHandler, getQuery, createError } from 'h3';
import { pool } from '~/server/db';
import { reportWindow } from '~/apps/erp/server/features/reports/shared/report-accounting';
import { reportCompany } from '~/apps/erp/server/features/reports/shared/report-access';

export default defineEventHandler(async (event) => {
  const session = await useAuthSession(event);
  const query = getQuery(event);
  const companyId = await reportCompany(event, 'viewDailyReport', query.block === 'print');
  const cleanup = session.data.cleanup ?? false;

  if (!companyId) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
    });
  }

  const showCleanedValues = String(query.showCleanedValues) === 'true';
  const useOriginalCleanupValues = cleanup && !showCleanedValues;
  const includeCleanupPrecedence = cleanup && !showCleanedValues;

  const { from: startDate, to: endDate } = reportWindow(query);

  if (query.block !== undefined && !dailyReportBlocks.includes(query.block as DailyReportBlock)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid daily report block' });
  }
  const context = {
    companyId,
    startDate,
    endDate,
    useOriginalCleanupValues,
    includeCleanupPrecedence,
  };
  return query.block
    ? dailyReportBlock(pool, context, query.block as DailyReportBlock)
    : dailyReport(pool, context);
});
