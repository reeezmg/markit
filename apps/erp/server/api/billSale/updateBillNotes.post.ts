import { requireSalesBill } from '../../features/erp/billing/sales-access'
import { getReadCompanyId } from '~/server/utils/organizationReadScope'
import { requireBillEdit } from '../../features/erp/billing/bill-policy'
import { defineEventHandler, readBody, createError } from 'h3'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope'
import { lockCompanyRequest } from '~/server/utils/lockCompanyRequest'
import { pool } from '~/server/db'

export default defineEventHandler(async (event) => {
  const { billId, companyId, notes } = await readBody(event)

  if (!billId || !companyId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'billId and companyId are required',
    })
  }

  const session = await useCompanyRequestSession(event)
  if (companyId !== session.data.companyId) throw createError({ statusCode: 403, statusMessage: 'Company access denied' })
  const owner = await getReadCompanyId(event, companyId)
  const { grant } = await requireSalesBill(event, [owner], billId, 'editBill')
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    await lockCompanyRequest(event, client)
    const bill = (await client.query('SELECT is_markit FROM bills WHERE id=$1 AND company_id=$2 AND deleted=false FOR UPDATE', [billId, companyId])).rows[0]
    if (!bill) throw createError({ statusCode: 404, statusMessage: 'Bill not found or deleted' })
    if (!bill.is_markit) await requireBillEdit(client, companyId, grant.role, billId)
    const res = await client.query(
      `
      UPDATE bills
      SET notes = $3,
          updated_at = now()
      WHERE id = $1
        AND company_id = $2
        AND deleted = false
      RETURNING id
      `,
      [billId, companyId, notes ?? null]
    )

    if (!res.rowCount) {
      throw createError({
        statusCode: 404,
        statusMessage: 'Bill not found or deleted',
      })
    }

    await client.query('COMMIT')
    return {
      success: true,
      billId: res.rows[0].id,
    }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
})
