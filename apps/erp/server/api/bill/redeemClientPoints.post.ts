import { lockCompanyRequest } from '~/server/utils/lockCompanyRequest';
import { defineEventHandler, readBody, createError } from 'h3'
import { pool } from '~/server/db'
import { getReadCompanyId } from '~/server/utils/organizationReadScope'
import { filterErpCompanies } from '../../features/erp/billing/sales-access'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)

  const {
    companyId,
    clientId,
    points,
    mode, // 'redeem' | 'revert'
  } = body || {}

if (
  typeof companyId !== 'string' || !companyId ||
  typeof clientId !== 'string' || !clientId ||
  !Number.isFinite(Number(points)) || Number(points) <= 0 ||
  !['redeem', 'revert'].includes(mode)
) {
  throw createError({
    statusCode: 400,
    statusMessage: 'companyId, clientId, points and mode are required',
  })
}
  const owner = await getReadCompanyId(event, companyId)
  await filterErpCompanies(event, [owner], 'payNow', 'issueInvoice', 'editBill')

  const client = await pool.connect()

  try {
    await client.query('BEGIN')
      await lockCompanyRequest(event, client);

    const query =
      mode === 'redeem'
        ? `
          UPDATE company_clients
          SET points = points - $3
          WHERE company_id = $1
            AND client_id = $2
            AND points >= $3
          RETURNING points;
        `
        : `
          UPDATE company_clients
          SET points = points + $3
          WHERE company_id = $1
            AND client_id = $2
          RETURNING points;
        `

    const res = await client.query(query, [
      owner,
      clientId,
      points,
    ])

    if (res.rowCount === 0) {
      throw new Error('Insufficient points or client not found')
    }

    await client.query('COMMIT')

    return {
      points: res.rows[0].points,
    }
  } catch (err: any) {
    await client.query('ROLLBACK')

    throw createError({
      statusCode: 500,
      statusMessage: err.message || 'Failed to update points',
    })
  } finally {
    client.release()
  }
})
