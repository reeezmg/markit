import type { PoolClient } from 'pg'
import type { RentalFeeDepreciation } from '../../utils/rental-fee-depreciation'
import { rentalCents, rentalFailure } from './rental-input'

export function resolveRentalDepreciation(input: any, feeCents: number, previous: RentalFeeDepreciation | null = null) {
  let rule = previous
  if (input === null || input?.mode === 'none') rule = null
  else if (input !== undefined) {
    const mode = input?.mode
    if (mode !== 'percent' && mode !== 'fixed') throw rentalFailure(400, 'Choose a rental fee decrease type.')
    const step = rentalCents(input.amount, mode === 'percent' ? 'decrease percentage' : 'decrease amount', true)
    if (mode === 'percent' && step > 10_000) throw rentalFailure(400, 'The decrease percentage must be at most 100%.')
    rule = { mode, step, floorCents: rentalCents(input.minimumFee, 'minimum rental fee') }
  }
  if (rule && rule.floorCents > feeCents) throw rentalFailure(400, 'The minimum rental fee cannot exceed the current rental fee.')
  return rule
}

export async function writeRentalDepreciation(db: PoolClient, companyId: string, ids: string[], rule: RentalFeeDepreciation | null) {
  try {
    await db.query('UPDATE rental_units SET fee_depreciation=$3::jsonb WHERE company_id=$1 AND id=ANY($2::text[])',
      [companyId, ids, rule ? JSON.stringify(rule) : null])
  } catch (error: any) {
    if (error.code === '42703' && /fee_depreciation/.test(error.message)) {
      throw rentalFailure(503, 'Rental fee depreciation requires the prepared Rentals pricing migration.')
    }
    throw error
  }
}
