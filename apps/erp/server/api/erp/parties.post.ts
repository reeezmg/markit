import { createError, defineEventHandler, getHeader, getRequestURL, readBody } from 'h3'
import { z } from 'zod'
import { pool } from '~/server/db'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope'
import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'

const schema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(150),
  email: z.string().trim().max(150).pipe(z.union([z.string().email(), z.literal('')])),
  phone: z.string().trim().max(40),
})

export default defineEventHandler(async event => {
  if (getHeader(event, 'origin') !== getRequestURL(event).origin) {
    throw createError({ statusCode: 403, statusMessage: 'Open Party from this Markit site before saving.' })
  }
  const { data: { companyId } } = await useCompanyRequestSession(event)
  await requireSalesAction(event, companyId, 'viewParties', 'createOtherParties')
  const parsed = schema.safeParse(await readBody(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Enter a name and valid contact details.' })
  const { id, name, email, phone } = parsed.data
  const { rowCount } = await pool.query(`
    INSERT INTO accountant_v2_accountant_contact (id, company_id, type, name, email, phone, updated_at)
    VALUES ($1,$2,'OTHER',$3,NULLIF($4,''),NULLIF($5,''),now()) ON CONFLICT (id) DO NOTHING
  `, [id, companyId, name, email, phone])
  if (!rowCount) {
    const { rows } = await pool.query(`
      SELECT id FROM accountant_v2_accountant_contact
      WHERE id=$1 AND company_id=$2 AND type='OTHER' AND deleted_at IS NULL
        AND name=$3 AND email IS NOT DISTINCT FROM NULLIF($4,'') AND phone IS NOT DISTINCT FROM NULLIF($5,'')
    `, [id, companyId, name, email, phone])
    if (!rows.length) throw createError({ statusCode: 409, statusMessage: 'These details changed after saving. Close this form and refresh the list.' })
  }
  return { id }
})
