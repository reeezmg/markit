import type { PoolClient } from 'pg'
import { rentalFailure } from './rental-input'

const barcodeBlock = 999_999
const maxBarcodeCounter = 2_147_483_647

// Match the ERP generate_item_barcode function's store code, letter blocks and padding.
export function formatRentalBarcode(storeCode: number, sequenceNumber: number) {
  let letters = ''
  for (let block = Math.floor((sequenceNumber - 1) / barcodeBlock); block >= 0; block = Math.floor(block / 26) - 1) {
    letters = String.fromCharCode(65 + block % 26) + letters
  }
  return `${storeCode}${letters}${String(sequenceNumber % barcodeBlock).padStart(6, '0')}`
}

/** Reserve a block in the same transaction as the dress inserts and request receipt. */
export async function reserveRentalBarcodes(db: PoolClient, companyId: string, count: number) {
  if (!count) return []
  const { rows: [company] } = await db.query(`SELECT storecode, barcode_counter FROM companies
    WHERE id=$1 AND status FOR UPDATE`, [companyId])
  if (!company) throw rentalFailure(404, 'Active company not found.')
  let counter = company.barcode_counter
  if (!Number.isInteger(counter) || counter < 1) throw rentalFailure(409, 'The company barcode counter is invalid.')

  const barcodes: string[] = []
  while (barcodes.length < count) {
    const remaining = count - barcodes.length
    if (counter + remaining > maxBarcodeCounter) throw rentalFailure(409, 'The company barcode sequence is exhausted.')
    const candidates = Array.from({ length: remaining }, (_, index) => formatRentalBarcode(company.storecode, counter + index))
    counter += candidates.length
    const { rows } = await db.query(`SELECT barcode FROM variant_size_barcodes WHERE barcode=ANY($2::text[])
      UNION
      SELECT upper(barcode) AS barcode FROM items WHERE company_id=$1 AND upper(barcode)=ANY($2::text[])
      UNION
      SELECT barcode FROM rental_units WHERE company_id=$1 AND barcode=ANY($2::text[])`, [companyId, candidates])
    const occupied = new Set(rows.map(row => row.barcode))
    barcodes.push(...candidates.filter(barcode => !occupied.has(barcode)))
  }
  await db.query('UPDATE companies SET barcode_counter=$2 WHERE id=$1', [companyId, counter])
  return barcodes
}
