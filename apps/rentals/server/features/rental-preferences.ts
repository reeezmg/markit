import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { emptyRentalPreferences, rentalAccountTypes, rentalPreferenceAccountFields, rentalPreferencePage } from '../../utils/rental-preferences'
import { rentalAccount } from './rental-posting'
import { rentalFailure, rentalText } from './rental-input'
import type { RentalContext } from './rental-route'

type Account = { id: string; type: string }

export async function readRentalPreferences(db: PoolClient, companyId: string, accounts: Account[]) {
  const { rows: [row] } = await db.query(`SELECT preference_value FROM general_preferences
    WHERE company_id=$1 AND page_name=$2 AND preference_key='defaults' AND active`, [companyId, rentalPreferencePage])
  const preferences = emptyRentalPreferences()
  const value = row?.preference_value
  if (value?.version !== 1) return preferences
  preferences.customerNotes = typeof value.customerNotes === 'string' ? value.customerNotes.slice(0, 5000) : ''
  preferences.termsAndConditions = typeof value.termsAndConditions === 'string' ? value.termsAndConditions.slice(0, 10000) : ''
  for (const { key, kind } of rentalPreferenceAccountFields) {
    const accountId = value.accounts?.[key]
    if (accounts.some(account => account.id === accountId && rentalAccountTypes[kind].includes(account.type))) {
      preferences.accounts[key] = accountId
    }
  }
  return preferences
}

export async function saveRentalPreferences(db: PoolClient, { companyId }: RentalContext, body: any) {
  if (body.version !== 1 || !body.accounts || typeof body.accounts !== 'object' || Array.isArray(body.accounts)) {
    throw rentalFailure(400, 'Enter valid Rentals preferences.')
  }
  if ([body.customerNotes, body.termsAndConditions, ...rentalPreferenceAccountFields.map(field => body.accounts[field.key])]
    .some(value => value !== undefined && typeof value !== 'string')) {
    throw rentalFailure(400, 'Enter valid Rentals accounts and receipt text.')
  }
  const { rows: [company] } = await db.query('SELECT currency FROM companies WHERE id=$1 AND status FOR UPDATE', [companyId])
  if (!company) throw rentalFailure(404, 'Active company not found.')
  const preferences = emptyRentalPreferences()
  preferences.customerNotes = rentalText(body.customerNotes, 'customer notes', 5000, false)
  preferences.termsAndConditions = rentalText(body.termsAndConditions, 'terms and conditions', 10000, false)
  for (const { key, kind } of rentalPreferenceAccountFields) {
    const accountId = rentalText(body.accounts[key], 'default account', 128, false)
    if (accountId) preferences.accounts[key] = await rentalAccount(db, companyId, company.currency, accountId, kind)
  }
  const { deposit, tax } = preferences.accounts
  if (deposit && deposit === tax) throw rentalFailure(400, 'Choose separate default accounts for tax and refundable deposits.')

  await db.query(`INSERT INTO general_preferences(id,company_id,page_name,preference_key,preference_value,active)
    SELECT $3,company_id,page_name,'defaults-backup',preference_value,true FROM general_preferences
    WHERE company_id=$1 AND page_name=$2 AND preference_key='defaults'
    ON CONFLICT(company_id,page_name,preference_key) DO UPDATE SET preference_value=EXCLUDED.preference_value,active=true`,
  [companyId, rentalPreferencePage, randomUUID()])
  await db.query(`INSERT INTO general_preferences(id,company_id,page_name,preference_key,preference_value,active)
    VALUES($1,$2,$3,'defaults',$4::jsonb,true)
    ON CONFLICT(company_id,page_name,preference_key) DO UPDATE SET preference_value=EXCLUDED.preference_value,active=true`,
  [randomUUID(), companyId, rentalPreferencePage, JSON.stringify(preferences)])
  return preferences
}
