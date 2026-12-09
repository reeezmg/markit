import { createError } from 'h3'
import { sourceRequestAuditId } from '../../../../../../server/utils/source-save-request'
import { readBillingPreferences } from './billing-preferences'
import { canEditBill, checkBillAmounts, type BillPolicy } from '../../../../features/erp/shared/utils/bill-policy'

export async function companyBillPolicy(db: any, companyId: string) {
  return (await readBillingPreferences(db, companyId, 'sale')).preferences.billPolicy!
}

// Use the immutable save receipt. A bill's editable business date cannot establish its age.
export async function billEditPermissions(db: any, policy: BillPolicy, company: string, role: string, ids: string[]) {
  const times = new Map<string, number>()
  if (policy.editMode === 'limited' && policy.editorRoles.includes(role) && ids.length) {
    const auditIds = ids.flatMap(id => ['bill-create', 'bill-issued'].map(resource => sourceRequestAuditId(company, resource, id)))
    const { rows } = await db.query(`SELECT "resourceId" AS id, created_at FROM accountant_v2_accountant_audit
      WHERE id = ANY($1::text[]) AND company_id=$2`, [auditIds, company])
    for (const row of rows) times.set(row.id, new Date(row.created_at).getTime())
    const missing = ids.filter(id => !times.has(id))
    if (missing.length) {
      const history = await db.query(`SELECT h.bill_id AS id, min(h.changed_at) AS created_at FROM bill_history h
        JOIN bills b ON b.id=h.bill_id WHERE b.company_id=$2 AND h.bill_id=ANY($1::text[])
        AND upper(h.operation)='INSERT' GROUP BY h.bill_id`, [missing, company])
      for (const row of history.rows) times.set(row.id, new Date(row.created_at).getTime())
    }
  }
  return new Map(ids.map(id => [id, canEditBill(policy, role, times.get(id))]))
}

export async function requireBillEdit(db: any, company: string, role: string, id: string) {
  const policy = await companyBillPolicy(db, company)
  if (!(await billEditPermissions(db, policy, company, role, [id])).get(id))
    throw createError({ statusCode: 403, statusMessage: 'Company preferences do not allow you to edit this bill.' })
  return policy
}

export function requireBillAmounts(policy: BillPolicy, bill: Parameters<typeof checkBillAmounts>[1], rows: Parameters<typeof checkBillAmounts>[2]) {
  try { checkBillAmounts(policy, bill, rows) }
  catch (error: any) { throw createError({ statusCode: 400, statusMessage: error.message }) }
}
