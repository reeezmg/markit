import { createError, defineEventHandler, getQuery, setHeader } from 'h3'
import { z } from 'zod'
import { pool } from '~/server/db'
import { getReadCompanyIds } from '~/server/utils/organizationReadScope'
import { readSalesGrants } from '~/apps/erp/server/features/erp/billing/sales-access'
import { canReadParty, erpDirectoryPartyKinds } from '~/apps/erp/server/features/erp/party/activity-access'

const sortColumns = { name: 'lower(name)', kind: 'kind', email: 'lower(email)', phone: 'phone', active: 'active' }
const querySchema = z.object({
  type: z.enum(['all', ...erpDirectoryPartyKinds]).default('all'),
  search: z.string().trim().max(150).default(''),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  size: z.coerce.number().int().min(5).max(50).default(20),
  sort: z.enum(['name', 'kind', 'email', 'phone', 'active']).default('name'),
  direction: z.enum(['asc', 'desc']).default('asc'),
})

export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'no-store')
  const parsed = querySchema.safeParse(getQuery(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Invalid party filters.' })
  const { type, search, page, size, sort, direction } = parsed.data
  const grants = await readSalesGrants(event, await getReadCompanyIds(event))
  const branches = [...grants].filter(([, grant]) => grant.actions.includes('viewParties'))
    .map(([id, grant]) => {
      const allows = (action: typeof grant.actions[number]) => grant.actions.includes(action)
      const users = canReadParty(grant, 'user')
      const clients = canReadParty(grant, 'client')
      const distributors = canReadParty(grant, 'distributor')
      return {
        id, role: grant.role, users, clients, distributors, investors: canReadParty(grant, 'investor'),
        createTypes: [
          ...(clients && (!grant.apps?.includes('crm') || allows('editCrmClients')) ? ['client'] : []),
          ...(users ? ['user'] : []),
          ...(distributors && allows('editDistributors') ? ['distributor'] : []),
          ...(allows('createOtherParties') ? ['other'] : []),
        ],
      }
    })
  if (!branches.length) throw createError({ statusCode: 403, statusMessage: 'Party access is required in this branch.' })
  const order = `${sortColumns[sort]} ${direction} NULLS LAST, kind, "companyId", id`
  const { rows: [result] } = await pool.query(`
    WITH entries AS (
      SELECT 'client' AS kind, c.id, cc.company_id AS "companyId", c.name, c.email, c.phone,
        cc.status AS active, NULL::text AS role
      FROM company_clients cc JOIN clients c ON c.id=cc.client_id
      WHERE cc.company_id=ANY($1::text[]) AND $5 IN ('all','client')
      UNION ALL
      SELECT 'user', u.id, cu.company_id, COALESCE(NULLIF(cu.name,''),u.email), u.email, cu.phone,
        cu.status, cu.role::text
      FROM company_users cu JOIN users u ON u.id=cu.user_id
      WHERE cu.company_id=ANY($2::text[]) AND NOT cu.deleted AND $5 IN ('all','user')
      UNION ALL
      SELECT 'distributor', d.id, dc.company_id, d.name, NULL, a.phone_no, d.status, NULL
      FROM distributor_companies dc JOIN distributors d ON d.id=dc.distributor_id
      LEFT JOIN addresses a ON a.distributor_id=d.id
      WHERE dc.company_id=ANY($3::text[]) AND $5 IN ('all','distributor')
      UNION ALL
      SELECT 'other', id, company_id, name, email, phone, "isActive", NULL
      FROM accountant_v2_accountant_contact
      WHERE company_id=ANY($4::text[]) AND deleted_at IS NULL AND type='OTHER' AND $5 IN ('all','other')
      UNION ALL
      SELECT 'investor', id, company_id, name, NULLIF(profile->>'email',''), NULLIF(profile->>'phone',''), true, NULL
      FROM accountant_v2_investors
      WHERE company_id=ANY($9::text[]) AND $5 IN ('all','investor')
    ), matches AS (
      SELECT * FROM entries WHERE $6='' OR strpos(lower(concat_ws(' ',name,email,phone)),lower($6)) > 0
    ), page_rows AS (
      SELECT * FROM matches ORDER BY ${order} LIMIT $7 OFFSET $8
    )
    SELECT (SELECT count(*)::int FROM matches) AS total,
      COALESCE((SELECT json_agg(page_rows ORDER BY ${order}) FROM page_rows),'[]'::json) AS rows
  `, [
    branches.filter(branch => branch.clients).map(branch => branch.id),
    branches.filter(branch => branch.users).map(branch => branch.id),
    branches.filter(branch => branch.distributors).map(branch => branch.id),
    branches.map(branch => branch.id),
    type, search, size, (page - 1) * size,
    branches.filter(branch => branch.investors).map(branch => branch.id),
  ])
  return { ...result, branches: branches.map(({ id, role, createTypes }) => ({ id, role, createTypes })) }
})
