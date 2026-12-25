import { createError, type H3Event } from 'h3'
import { assignedErpAccess, resolveStaffAccess, type SalesAccess, type SalesAction } from '../../../../features/erp/shared/utils/sales-access'
import type { PoolClient } from 'pg'
import { pool } from '../../../../../../server/db'

export const salesAccessKey = 'staff-access'
export type SalesGrant = SalesAccess & { userId: string; role: string; configured?: boolean }

export async function readSalesGrants(event: H3Event, companyIds: string[], db: typeof pool | PoolClient = pool): Promise<Map<string, SalesGrant>> {
  const { data: actor } = await requireAuthSession(event)
  return readSalesGrantsForActor(actor, companyIds, db)
}

export async function readSalesGrantsForActor(actor: { id: string; companyId: string }, companyIds: string[], db: typeof pool | PoolClient = pool): Promise<Map<string, SalesGrant>> {
  const { rows } = await db.query(`
    SELECT c.id, COALESCE(
      CASE WHEN m.status AND NOT m.deleted AND m.delegated_head_office_id IS NULL THEN m.role::text END,
      CASE WHEN h.id IS NOT NULL AND (c.parent_company_id=$3 OR
        (m.status AND NOT m.deleted AND m.delegated_head_office_id=h.id)) THEN 'admin' END
    ) AS role, p.preference_value AS policy
    FROM companies c
    LEFT JOIN company_users m ON m.company_id=c.id AND m.user_id=$1
    LEFT JOIN companies h ON h.id=c.parent_company_id AND h.status AND h.is_head_office AND h.parent_company_id IS NULL
      AND EXISTS (SELECT 1 FROM company_users hm WHERE hm.company_id=h.id AND hm.user_id=$1
        AND hm.status AND NOT hm.deleted AND hm.role='admin' AND hm.delegated_head_office_id IS NULL)
    LEFT JOIN general_preferences p ON p.company_id=c.id AND p.page_name='sales' AND p.preference_key=$4 AND p.active
    WHERE c.id=ANY($2::text[]) AND c.status
  `, [actor.id, companyIds, actor.companyId, salesAccessKey])

  const grants = new Map<string, SalesGrant>()
  for (const row of rows) {
    if (!row.role) continue
    const assignment = row.role === 'admin' ? null : assignedErpAccess(row.policy, actor.id)
    grants.set(row.id, {
      ...resolveStaffAccess(row.role, assignment),
      userId: actor.id, role: row.role, configured: assignment !== null && !assignment.inheritErp,
    })
  }
  return grants
}

export async function requireSalesAction(event: H3Event, companyId: string, ...actions: SalesAction[]) {
  const grant = (await readSalesGrants(event, [companyId])).get(companyId)
  assertSalesActions(grant, ...actions)
  return grant
}

export function assertSalesActions(grant: SalesAccess | undefined, ...actions: SalesAction[]): asserts grant is SalesAccess {
  if (!grant || actions.some(action => !grant.actions.includes(action))) {
    throw createError({ statusCode: 403, statusMessage: 'Your ERP access does not allow this action in this branch.' })
  }
}

export async function filterErpCompanies(event: H3Event, companyIds: string[], ...anyOf: SalesAction[]) {
  const grants = await readSalesGrants(event, companyIds)
  const allowed = companyIds.filter(id => anyOf.some(action => grants.get(id)?.actions.includes(action)))
  if (!allowed.length) throw createError({ statusCode: 403, statusMessage: 'ERP access is required for this selection.' })
  return allowed
}

/** Used by lists before pagination and totals. All supplied IDs have already passed company scope. */
export function salesBillVisibility(grants: Map<string, SalesGrant>, values: unknown[]) {
  const branchIds = [...grants].filter(([, grant]) => grant.sales === 'branch').map(([id]) => id)
  const own = [...grants].filter(([, grant]) => grant.sales === 'own')
  const onlineIds = [...grants].filter(([, grant]) => grant.actions.includes('viewOnlineSales')).map(([id]) => id)
  values.push(branchIds, own.map(([id]) => id), own[0]?.[1].userId ?? null, onlineIds)
  const n = values.length
  return `((b.company_id=ANY($${n - 3}::text[]) OR
    (b.company_id=ANY($${n - 2}::text[]) AND b.user_id=$${n - 1}))
    AND (b.is_markit IS NOT TRUE OR b.company_id=ANY($${n}::text[])))`
}

export async function requireSalesBill(event: H3Event, companyIds: string[], billId: string, action?: SalesAction) {
  const grants = await readSalesGrants(event, companyIds)
  if (action) for (const [id, grant] of grants) {
    if (!grant.actions.includes(action)) grants.delete(id)
  }
  const values: unknown[] = [billId]
  const visibility = salesBillVisibility(grants, values)
  const { rows } = await pool.query(`SELECT b.company_id FROM bills b WHERE b.id=$1 AND ${visibility}`, values)
  const companyId: string | undefined = rows[0]?.company_id
  if (!companyId) throw createError({ statusCode: 404, statusMessage: 'Bill not found in your Sales access.' })
  return { companyId, grant: grants.get(companyId)! }
}
