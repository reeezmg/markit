import { requireSalesBill } from '../../features/erp/billing/sales-access'
import { getReadCompanyId } from '~/server/utils/organizationReadScope'
import { requireBillEdit } from '../../features/erp/billing/bill-policy'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope'
import { lockCompanyRequest } from '~/server/utils/lockCompanyRequest'
import { defineEventHandler, readBody, createError } from 'h3'
import { pool } from '~/server/db'


export default defineEventHandler(async (event) => {
  const session = await useCompanyRequestSession(event)
  const { billId, companyId = session.data.companyId, status } = (await readBody(event)) || {}
  if (companyId !== session.data.companyId) throw createError({statusCode:403,statusMessage:'Company access denied'})
  if (!['PAID','PENDING','APPROVED','REJECTED','COMPLETED','FAILED'].includes(status)) throw createError({statusCode:400,statusMessage:'Invalid payment status'})

  if (!billId || !companyId || !status) {
    throw createError({
      statusCode: 400,
      statusMessage: 'billId, companyId and status are required',
    })
  }

  const owner = await getReadCompanyId(event, companyId)
  const { grant } = await requireSalesBill(event, [owner], billId, 'correctPayment')
  const client = await pool.connect()

  try {

    await client.query('BEGIN')
    await lockCompanyRequest(event, client)

    const existingRes = await client.query(
      `
      SELECT invoice_number, payment_status, is_markit
      FROM bills
      WHERE id = $1
        AND company_id = $2
        AND deleted = false
      FOR UPDATE
      `,
      [billId, companyId],
    )

    if (!existingRes.rowCount) {
      throw createError({
        statusCode: 404,
        statusMessage: 'Bill not found or deleted',
      })
    }

    const existingBill = existingRes.rows[0]
    if (!existingBill.is_markit) await requireBillEdit(client, companyId, grant.role, billId)
    if (status === existingBill.payment_status) {
      await client.query('COMMIT')
      return { success: true, invoiceNumber: existingBill.invoice_number, paymentStatus: status }
    }
    throw createError({statusCode:409,statusMessage:'Use the payment actions to collect or remove a payment.'})
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
})
