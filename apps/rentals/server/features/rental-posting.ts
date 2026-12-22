import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { dateUnlocked } from '../../../erp/server/features/erp/billing/bill-receipts'
import { rentalFailure, rentalText } from './rental-input'
import type { RentalContext } from './rental-route'
import { rentalAccountTypes } from '../../utils/rental-preferences'

export async function rentalAccount(db: PoolClient, companyId: string, currency: string, value: unknown, kind: keyof typeof rentalAccountTypes) {
  const id = rentalText(value, `${kind} account`)
  const { rowCount } = await db.query(`SELECT id FROM accountant_v2_accounting_accounts
    WHERE company_id=$1 AND currency=$2 AND id=$3 AND account_type::text=ANY($4::text[])
    AND is_active=true AND deleted_at IS NULL FOR SHARE`, [companyId, currency, id, rentalAccountTypes[kind]])
  if (!rowCount) throw rentalFailure(409, `Select an active ${kind} account in the rental currency.`)
  return id
}

type Leg = { account: string; side: 'DEBIT' | 'CREDIT'; cents: number }

export async function postRentalJournal(db: PoolClient, ctx: RentalContext, input: {
  id: string; currency: string; type: 'CHECKOUT' | 'DEDUCTION' | 'REFUND' | 'REFUND_REVERSAL' | 'COST'; reference: string
  date: string; lines: Leg[]; customer?: { id: string; name: string }; note?: string; reversedFrom?: string
}) {
  const lines = input.lines.filter(line => line.cents > 0)
  if (!lines.length) return
  const debit = lines.reduce((sum, leg) => sum + (leg.side === 'DEBIT' ? leg.cents : 0), 0)
  const credit = lines.reduce((sum, leg) => sum + (leg.side === 'CREDIT' ? leg.cents : 0), 0)
  if (!Number.isSafeInteger(debit) || debit !== credit) throw new Error('Rental journal must balance')
  await dateUnlocked(db, ctx.companyId, input.date)
  const journalId = randomUUID()
  await db.query(`INSERT INTO accountant_v2_manual_journals
    (id,company_id,entry_number,journal_date,reference_number,notes,currency,total,status,published_at,
     is_system_generated,source_type,source_id,created_by_id,updated_at,reversed_from_id)
    VALUES($1,$2,$3,$4::date,$5,$6,$7,$8,'PUBLISHED',now(),true,$9,$10,$11,now(),$12)`,
  [journalId, ctx.companyId, 'RENT-' + journalId, input.date, input.reference, input.note || 'Rental ' + input.type.toLowerCase(),
    input.currency, debit / 100, 'RENTAL_' + input.type, input.id, ctx.userId, input.reversedFrom ?? null])
  const parties = input.customer ? { client: input.customer } : {}
  for (const leg of lines) {
    await db.query(`INSERT INTO accountant_v2_manual_journal_lines
      (id,company_id,journal_id,account_id,side,amount,description,source_parties,updated_at)
      VALUES($1,$2,$3,$4,$5::"AccountantJournalEntrySide",$6,$7,$8::jsonb,now())`,
    [randomUUID(), ctx.companyId, journalId, leg.account, leg.side, leg.cents / 100, input.reference, JSON.stringify(parties)])
  }
}
