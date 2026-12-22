import {reportCompany} from '~/apps/erp/server/features/reports/shared/report-access'
import { createError, defineEventHandler, getQuery } from 'h3'
import { gatherSummary } from '~/apps/erp/server/features/reports/summary/reportSummary'

export default defineEventHandler(async (event) => {
  const session = await useAuthSession(event)
  const companyId = await reportCompany(event, 'viewSummaryReport')

  if (!companyId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  if (session.data.type !== 'admin') {
    throw createError({ statusCode: 403, statusMessage: 'Admin access required' })
  }

  const query = getQuery(event)

  return gatherSummary({
    companyId,
    from: (query.from as string | undefined) ?? null,
    to: (query.to as string | undefined) ?? null,
    cleanup: session.data.cleanup ?? false,
  })
})
