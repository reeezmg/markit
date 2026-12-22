import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { rentalCents, rentalFailure, rentalText } from './rental-input'
import { rentalAccount } from './rental-posting'
import { rentalPaymentAccountKind, rentalPaymentMethods } from '../../utils/rental-preferences'

/** Keep discounts in the rental fee so per-piece revenue reconciles to the journal. */
export function netRentalFees(fees: number[], discount: number) {
  const total = fees.reduce((sum, fee) => sum + fee, 0)
  if (!discount || !total) return fees
  let gross = 0
  let allocated = 0
  return fees.map(fee => {
    gross += fee
    const next = Number(BigInt(discount) * BigInt(gross) / BigInt(total))
    const net = fee - (next - allocated)
    allocated = next
    return net
  })
}

export async function rentalCoupon(db: PoolClient, companyId: string, clientId: string, rawCode: unknown, fee: number, lock = false) {
  const code = rentalText(rawCode, 'coupon code', 128, false)
  if (!code) return null
  const { rows: [coupon] } = await db.query(`SELECT id,code,type,discount_value,max_discount_amount,min_order_value,
    usage_limit,per_client_limit,times_used,audience_type FROM coupons
    WHERE company_id=$1 AND upper(code)=upper($2) AND is_active AND NOT is_markit
    AND target_type='ALL' AND audience_type<>'PRIVATE' AND type IN ('PERCENTAGE','FLAT')
    AND start_date<=now() AND end_date>=now() ORDER BY id LIMIT 1 ${lock ? 'FOR UPDATE' : ''}`, [companyId, code])
  if (!coupon || (coupon.usage_limit != null && coupon.times_used >= coupon.usage_limit) ||
      fee < Math.round(Number(coupon.min_order_value || 0) * 100)) throw rentalFailure(409, 'This coupon is unavailable for these rental fees.')
  const { rows: [rules] } = await db.query(`SELECT
    (SELECT count(*) FROM coupon_usages WHERE coupon_id=$1 AND client_id=$2) AS uses,
    (SELECT id FROM coupon_clients WHERE coupon_id=$1 AND client_id=$2
       AND ($3 <> 'GENERATE' OR usage_limit>0) ORDER BY id LIMIT 1) AS voucher`, [coupon.id, clientId, coupon.audience_type])
  if ((coupon.per_client_limit != null && Number(rules.uses) >= coupon.per_client_limit) ||
      (coupon.audience_type !== 'ALL' && !rules.voucher)) throw rentalFailure(409, 'This customer cannot use the coupon.')
  const value = Number(coupon.discount_value || 0)
  const rawDiscount = coupon.type === 'FLAT' ? value * 100 : fee * value / 100
  const cap = coupon.max_discount_amount ? Math.round(Number(coupon.max_discount_amount) * 100) : fee
  const cents = Math.max(0, Math.min(fee, cap, Math.round(rawDiscount)))
  if (!Number.isFinite(cents) || cents === 0) throw rentalFailure(409, 'This coupon has no discount on the current rental.')
  return { id: coupon.id, code: coupon.code, cents, voucher: coupon.audience_type === 'GENERATE' ? rules.voucher : null }
}

export async function recordRentalCoupon(db: PoolClient, clientId: string, coupon: NonNullable<Awaited<ReturnType<typeof rentalCoupon>>>) {
  if (coupon.voucher) {
    const result = await db.query('UPDATE coupon_clients SET usage_limit=usage_limit-1 WHERE id=$1 AND usage_limit>0', [coupon.voucher])
    if (!result.rowCount) throw rentalFailure(409, 'This coupon has no remaining uses.')
  }
  await db.query('INSERT INTO coupon_usages(id,coupon_id,client_id,used_at) VALUES($1,$2,$3,now())', [randomUUID(), coupon.id, clientId])
  await db.query('UPDATE coupons SET times_used=times_used+1 WHERE id=$1', [coupon.id])
}

export async function rentalTenders(db: PoolClient, companyId: string, currency: string, body: any, total: number) {
  const method = rentalText(body.paymentMethod, 'payment method', 16)
  const split = method === 'Split'
  if (split && (!Array.isArray(body.payments) || body.payments.length < 2 || body.payments.length > 6)) {
    throw rentalFailure(400, 'Enter two to six payments for a split checkout.')
  }
  const inputs = split ? body.payments : [{ method, accountId: body.paymentAccountId, amount: total / 100 }]
  const tenders = []
  for (const input of inputs) {
    if (!rentalPaymentMethods.includes(input?.method)) throw rentalFailure(400, 'Choose Cash, UPI, Card or Bank for each payment.')
    const cents = rentalCents(input.amount, 'payment amount', split)
    const accountId = await rentalAccount(db, companyId, currency, input.accountId, rentalPaymentAccountKind(input.method))
    tenders.push({ method: input.method as string, accountId, cents })
  }
  if (tenders.reduce((sum, tender) => sum + tender.cents, 0) !== total) throw rentalFailure(409, 'The payments must equal the total to collect.')
  return tenders
}
