import { randomUUID } from 'node:crypto'
import { createError, defineEventHandler, getHeader, getRequestURL, readBody } from 'h3'
import { z } from 'zod'
import { pool } from '~/server/db'
import { getReadCompanyId } from '~/server/utils/organizationReadScope'
import {
  normalizeSalesAccess, salesActionKeys, staffAccessApps, type ErpAccessPolicy, type SalesAction, type StaffAccessApp,
} from '~/apps/erp/features/erp/shared/utils/sales-access'
import { readSalesGrants, salesAccessKey } from '../../features/erp/billing/sales-access'

const revision = z.string().uuid().nullable()
const profileId = z.string().uuid()
const access = z.object({
  sales: z.enum(['none', 'own', 'branch']),
  actions: z.array(z.enum(salesActionKeys as [SalesAction, ...SalesAction[]])).max(salesActionKeys.length * 2),
  apps: z.array(z.enum(staffAccessApps as [StaffAccessApp, ...StaffAccessApp[]])).max(staffAccessApps.length).optional(),
  inheritErp: z.boolean().optional(),
}).transform(normalizeSalesAccess)
const assignmentInput = z.object({
  revision, userId: z.string().trim().min(1).max(128), access: access.nullable().optional(),
  profileId: profileId.optional(),
}).refine(input => (input.access !== undefined) !== Boolean(input.profileId))
const profileInput = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('saveProfile'), revision, profileId: profileId.optional(), name: z.string().trim().min(1).max(80), access }),
  z.object({ operation: z.literal('deleteProfile'), revision, profileId }),
])

export default defineEventHandler(async event => {
  if (getHeader(event, 'origin') !== getRequestURL(event).origin) {
    throw createError({ statusCode: 403, statusMessage: 'Open ERP Settings on this Markit site before saving.' })
  }
  const companyId = await getReadCompanyId(event)
  const parsed = z.union([profileInput, assignmentInput]).safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Select valid ERP access settings.' })
  const input = parsed.data
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE', [companyId])
    const admin = (await readSalesGrants(event, [companyId], db)).get(companyId)
    if (admin?.role !== 'admin') throw createError({ statusCode: 403, statusMessage: 'Only branch administrators can manage Staff access.' })
    const previous: ErpAccessPolicy | undefined = (await db.query(`SELECT preference_value FROM general_preferences WHERE company_id=$1
      AND page_name='sales' AND preference_key=$2 AND active`, [companyId, salesAccessKey])).rows[0]?.preference_value
    if ((previous?.revision ?? null) !== input.revision) {
      throw createError({ statusCode: 409, statusMessage: 'ERP access changed. Reload the settings and apply your changes again.' })
    }
    const assignments = { ...previous?.assignments }
    const profiles = { ...previous?.profiles }
    const profileAssignments = { ...previous?.profileAssignments }
    const nextRevision = randomUUID()
    let audit: { id: string; action: string; before: unknown; after: unknown }
    if ('operation' in input) {
      const id = input.profileId ?? randomUUID()
      const before = profiles[id] ?? null
      if (input.profileId && !before) throw createError({ statusCode: 404, statusMessage: 'ERP profile not found in this branch.' })
      if (input.operation === 'deleteProfile') {
        const linked = Object.keys(profileAssignments).filter(userId => profileAssignments[userId] === id)
        const active = linked.length && (await db.query(`SELECT user_id FROM company_users WHERE company_id=$1
          AND user_id=ANY($2::text[]) AND status AND NOT deleted AND role<>'admin'
          AND delegated_head_office_id IS NULL FOR UPDATE`, [companyId, linked])).rowCount
        if (active) {
          throw createError({ statusCode: 409, statusMessage: 'Reassign staff members before deleting this profile.' })
        }
        for (const userId of linked) {
          delete profileAssignments[userId]
          assignments[userId] = { sales: 'none', actions: [], apps: before?.access.apps }
        }
        delete profiles[id]
        audit = { id, action: 'deleted', before, after: null }
      } else {
        if (Object.entries(profiles).some(([key, profile]) => key !== id && profile.name.toLowerCase() === input.name.toLowerCase())) {
          throw createError({ statusCode: 409, statusMessage: 'A profile already uses this name in this branch.' })
        }
        profiles[id] = { name: input.name, access: input.access }
        audit = { id, action: before ? 'updated' : 'created', before, after: profiles[id] }
      }
    } else {
      const { userId } = input
      const member = await db.query(`SELECT user_id FROM company_users WHERE company_id=$1 AND user_id=$2
        AND status AND NOT deleted AND delegated_head_office_id IS NULL AND role<>'admin' FOR UPDATE`, [companyId, userId])
      if (!member.rowCount) throw createError({ statusCode: 404, statusMessage: 'Select an active staff member in this branch.' })
      const before = { access: assignments[userId] ?? null, profileId: profileAssignments[userId] ?? null }
      if (input.profileId && !profiles[input.profileId]) {
        throw createError({ statusCode: 404, statusMessage: 'ERP profile not found in this branch.' })
      }
      delete assignments[userId]
      delete profileAssignments[userId]
      if (input.profileId) profileAssignments[userId] = input.profileId
      if (input.access) assignments[userId] = input.access
      audit = { id: userId, action: 'updated', before, after: { access: input.access ?? null, profileId: input.profileId ?? null } }
    }
    await db.query(`INSERT INTO general_preferences(id,company_id,page_name,preference_key,preference_value,active)
      VALUES($1,$2,'sales',$3,$4::jsonb,true)
      ON CONFLICT(company_id,page_name,preference_key) DO UPDATE SET preference_value=EXCLUDED.preference_value,active=true`,
    [randomUUID(), companyId, salesAccessKey, JSON.stringify({ version: 1, revision: nextRevision, assignments, profiles, profileAssignments })])
    await db.query(`INSERT INTO accountant_v2_accountant_audit(id,company_id,"userId",action,resource,"resourceId","after",updated_at)
      VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,now())`,
    [nextRevision, companyId, admin.userId, audit.action, 'operation' in input ? 'erp-access-profile' : 'erp-sales-access',
      audit.id, JSON.stringify({ before: audit.before, after: audit.after })])
    await db.query('COMMIT')
    return { revision: nextRevision, profileId: 'operation' in input ? audit.id : input.profileId ?? null }
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally { db.release() }
})
