import { defineEventHandler, getQuery, setHeader, createError } from 'h3'
import { pool } from '~/server/db'
import { getReadCompanyId, getReadCompanyIds } from '~/server/utils/organizationReadScope'
import { assignedErpAccess, legacySalesAccess, type ErpAccessPolicy } from '~/apps/erp/features/erp/shared/utils/sales-access'
import { readSalesGrants, salesAccessKey } from '../../features/erp/billing/sales-access'

export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'no-store')
  if (getQuery(event).selection === '1') {
    const grants = await readSalesGrants(event, await getReadCompanyIds(event))
    return { companies: [...grants].map(([id, access]) => ({
      id, sales: access.sales, actions: access.actions, apps: access.apps, canManage: access.role === 'admin',
    })) }
  }
  const companyId = await getReadCompanyId(event)
  const grant = (await readSalesGrants(event, [companyId])).get(companyId)
  if (!grant) throw createError({ statusCode: 403, statusMessage: 'Active branch membership is required.' })
  if (getQuery(event).manage !== '1') return {
    companyId, access: { sales: grant.sales, actions: grant.actions, apps: grant.apps }, canManage: grant.role === 'admin', configured: grant.configured === true,
  }
  if (grant.role !== 'admin') throw createError({ statusCode: 403, statusMessage: 'Only branch administrators can manage Staff access.' })

  const { rows } = await pool.query(`
    SELECT p.preference_value AS policy, COALESCE((SELECT json_agg(json_build_object(
      'id', m.user_id, 'name', m.name, 'code', m.code, 'role', m.role) ORDER BY m.name, m.code)
      FROM company_users m WHERE m.company_id=c.id AND m.status AND NOT m.deleted
        AND m.delegated_head_office_id IS NULL AND m.role<>'admin'), '[]'::json) AS staff
    FROM companies c LEFT JOIN general_preferences p ON p.company_id=c.id AND p.page_name='sales'
      AND p.preference_key=$2 AND p.active
    WHERE c.id=$1 AND c.status
  `, [companyId, salesAccessKey])
  if (!rows[0]) throw createError({ statusCode: 404, statusMessage: 'Active branch not found.' })
  const { policy, staff }: { policy: ErpAccessPolicy | undefined; staff: { id: string; role: string }[] } = rows[0]
  return {
    revision: policy?.revision ?? null,
    profiles: Object.entries(policy?.profiles ?? {}).map(([id, profile]) => ({ id, ...profile })),
    staff: staff.map((member: { id: string; role: string }) => ({
      ...member,
      access: assignedErpAccess(policy, member.id),
      profileId: policy?.profileAssignments?.[member.id] ?? null,
      defaults: legacySalesAccess(member.role),
    })),
  }
})
