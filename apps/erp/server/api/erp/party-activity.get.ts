import { createError, defineEventHandler, getQuery, setHeader } from 'h3'
import { z } from 'zod'
import { pool } from '~/server/db'
import { getReadCompanyId } from '~/server/utils/organizationReadScope'
import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { canReadParty, erpDirectoryPartyKinds } from '~/apps/erp/server/features/erp/party/activity-access'
import { partyActivityQuery, partyExists } from '~/apps/erp/server/features/erp/party/activity'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && !value.startsWith('0000')
})
const querySchema = z.object({
  kind: z.enum(erpDirectoryPartyKinds),
  id: z.string().min(1).max(150),
  source: z.string().regex(/^[a-z-]+$/).max(40).default('all'),
  from: date.optional(),
  to: date.optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  size: z.coerce.number().int().min(5).max(50).default(20),
})

export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'no-store')
  const parsed = querySchema.safeParse(getQuery(event))
  if (!parsed.success || (parsed.data.from && parsed.data.to && parsed.data.from > parsed.data.to)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid party activity filters.' })
  }
  const filters = parsed.data
  const companyId = await getReadCompanyId(event)
  const grant = await requireSalesAction(event, companyId, 'viewParties')
  if (!canReadParty(grant, filters.kind)) throw createError({ statusCode: 403, statusMessage: 'Party access is required in this branch.' })
  if (!await partyExists(companyId, filters.kind, filters.id)) throw createError({ statusCode: 404, statusMessage: 'Party not found in this branch.' })
  const { sql, values, categories } = partyActivityQuery(companyId, grant, filters)
  if (filters.source !== 'all' && !categories.some(category => category.value === filters.source)) {
    throw createError({ statusCode: 400, statusMessage: 'This activity type is unavailable for the selected party.' })
  }
  const { rows: [result] } = await pool.query(sql, values)
  return { ...result, categories }
})
