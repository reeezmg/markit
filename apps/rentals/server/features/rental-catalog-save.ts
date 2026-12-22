import { randomUUID } from 'node:crypto'
import { getHeader, getRequestURL, type H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { saveSourceRequest } from '../../../../server/utils/source-save-request'
import type { SalesGrant } from '../../../erp/server/features/erp/billing/sales-access'
import { rentalDressAccess } from '../../utils/rental-permissions'
import { maxRentalPieces } from '../../utils/rental-barcodes'
import type { RentalFeeDepreciation } from '../../utils/rental-fee-depreciation'
import { rentalCents, rentalFailure, rentalText } from './rental-input'
import { resolveRentalDepreciation, writeRentalDepreciation } from './rental-fee-policy'

export function authorizeRentalCatalogSave(event: H3Event, grant: SalesGrant) {
  if (!rentalDressAccess.every(action => grant.actions.includes(action)) || getHeader(event, 'origin') !== getRequestURL(event).origin) {
    throw rentalFailure(403, 'Open Rentals with dress management access in this branch.')
  }
}

function pricing(input: any, previous?: RentalFeeDepreciation | null) {
  const feeCents = rentalCents(input?.fee, 'rental fee')
  return { fee: feeCents / 100, deposit: rentalCents(input?.deposit, 'refundable deposit') / 100,
    depreciation: resolveRentalDepreciation(input?.depreciation, feeCents, previous) }
}

export function prepareRentalProduct(product: any, input: any) {
  if (!product || !product.categoryId ||
      !Array.isArray(product.variants) || !product.variants.length || product.variants.length > maxRentalPieces) {
    throw rentalFailure(400, 'Enter a product name, category and at least one variant.')
  }
  const name = rentalText(product.name, 'product name', 200)
  const prices = pricing(input)
  const pieces: { itemId: string; cost: number }[] = []
  const ids = new Set<string>()
  const variants = product.variants.map((variant: any) => {
    if (!variant || !Array.isArray(variant.items) || !variant.items.length) {
      throw rentalFailure(400, 'Enter a rental quantity for each variant.')
    }
    const cost = rentalCents(variant.pprice ?? 0, 'purchase price') / 100
    const sizes = new Set<string>()
    const items = variant.items.map((item: any) => {
      const id = rentalText(item?.id, 'catalog item')
      const count = Number(item?.qty)
      const size = item?.size == null ? null : rentalText(item.size, 'size', 80)
      const sizeKey = (size || '').toUpperCase()
      if (sizes.has(sizeKey) || (!size && variant.items.length > 1)) throw rentalFailure(400, 'Enter each size once per variant.')
      if (ids.has(id) || !Number.isInteger(count) || count < 1 || pieces.length + count > maxRentalPieces) {
        throw rentalFailure(400, `Enter whole rental quantities between 1 and ${maxRentalPieces} in total.`)
      }
      ids.add(id)
      sizes.add(sizeKey)
      for (let index = 0; index < count; index++) {
        pieces.push({ itemId: id, cost })
      }
      return { ...item, size, qty: 0 }
    })
    return { ...variant, items }
  })
  return { product: { ...product, name, status: true, isServiceProduct: undefined, serviceConfigurationIds: undefined, variants }, prices, pieces }
}

export async function saveRentalCatalogRequest<T>(
  db: PoolClient, companyId: string, grant: SalesGrant, body: any, save: (currency: string) => Promise<T>,
): Promise<T> {
  const { rows: [company] } = await db.query('SELECT currency FROM companies WHERE id=$1 AND status FOR UPDATE', [companyId])
  if (!company) throw rentalFailure(404, 'Active company not found.')
  return saveSourceRequest(db, companyId, grant.userId, 'rental:catalog', body.rental.requestId, body, () => save(company.currency))
}

export async function insertRentalPieces(db: PoolClient, companyId: string, userId: string, currency: string, productId: string,
  rental: ReturnType<typeof prepareRentalProduct>, barcodes: string[]) {
  const { prices } = rental
  const pieces = rental.pieces.map((piece, index) => ({ ...piece, id: randomUUID(), barcode: barcodes[index] }))
  const result = await db.query(`INSERT INTO rental_units
    (id,company_id,catalog_item_id,product_id,product_name,label,barcode,currency,purchase_cost,rental_fee,deposit,created_by)
    SELECT d.id,p.company_id,i.id,p.id,p.name,concat_ws(' · ',p.name,nullif(v.name,''),nullif(i.size,'')),
      d.barcode,$3,d.cost,$4,$5,$6
    FROM jsonb_to_recordset($7::jsonb) AS d(id text,item_id text,barcode text,cost numeric)
    JOIN items i ON i.id=d.item_id AND i.company_id=$1
    JOIN variants v ON v.id=i.variant_id AND v.company_id=i.company_id
    JOIN products p ON p.id=v.product_id AND p.company_id=i.company_id
    WHERE p.id=$2`, [companyId, productId, currency, prices.fee, prices.deposit, userId,
    JSON.stringify(pieces.map(piece => ({ id: piece.id, item_id: piece.itemId, barcode: piece.barcode, cost: piece.cost })))])
  if (result.rowCount !== pieces.length) throw rentalFailure(409, 'Some rental pieces could not be linked. Retry the save.')
  if (prices.depreciation) await writeRentalDepreciation(db, companyId, pieces.map(piece => piece.id), prices.depreciation)
  return pieces.map(({ itemId, barcode }) => ({ itemId, barcode, fee: prices.fee }))
}

export async function checkRentalCatalogEdit(db: PoolClient, companyId: string, currency: string, body: any) {
  const id = rentalText(body.rental.unitId, 'dress')
  const { rows: [product] } = await db.query('SELECT updated_at FROM products WHERE company_id=$1 AND id=$2 FOR UPDATE', [companyId, body.productId])
  if (!product) throw rentalFailure(404, 'The linked catalog product was not found in this branch.')
  if (new Date(body.rental.updatedAt).getTime() !== new Date(product.updated_at).getTime()) {
    throw rentalFailure(409, 'This product changed while you were editing it. Reopen the dress and try again.')
  }
  rentalText(body.product?.name, 'product name', 200)
  const { rows: [unit] } = await db.query(`SELECT u.currency,u.rental_fee,to_jsonb(u)->'fee_depreciation' AS fee_depreciation
    FROM rental_units u WHERE u.company_id=$1 AND u.product_id=$2 AND u.id=$3 FOR UPDATE`, [companyId, body.productId, id])
  if (!unit) throw rentalFailure(404, 'This dress is not linked to the selected product.')
  if (unit.currency !== currency) throw rentalFailure(409, 'This dress uses an earlier company currency.')
  if (body.rental.expectedFee != null &&
      rentalCents(body.rental.expectedFee, 'previous rental fee') !== rentalCents(unit.rental_fee, 'current rental fee')) {
    throw rentalFailure(409, 'The dress rental fee changed. Reopen the dress before saving.')
  }
  const { rows } = await db.query(`SELECT v.id AS variant_id,i.id AS item_id
    FROM variants v LEFT JOIN items i ON i.variant_id=v.id AND i.company_id=v.company_id
    WHERE v.product_id=$1 AND v.company_id=$2 ORDER BY v.id,i.id`, [body.productId, companyId])
  const expected = new Map<string, string[]>()
  for (const row of rows) {
    if (!expected.has(row.variant_id)) expected.set(row.variant_id, [])
    if (row.item_id) expected.get(row.variant_id)!.push(row.item_id)
  }
  for (const variant of body.variants) {
    const itemIds = expected.get(variant?.id)
    if (!itemIds || !Array.isArray(variant.items) || variant.items.length !== itemIds.length ||
        variant.items.some((item: any) => item?.updateInitialQty || !itemIds.includes(item?.id)) ||
        new Set(variant.items.map((item: any) => item.id)).size !== itemIds.length) {
      throw rentalFailure(409, 'The product variants or sizes changed. Reload the dress before editing.')
    }
    expected.delete(variant.id)
  }
  if (expected.size || body.updateInitialQty) throw rentalFailure(409, 'Reload the dress to use the latest product variants.')
  return { id, ...pricing(body.rental, unit.fee_depreciation), hadDepreciation: !!unit.fee_depreciation,
    cost: rentalCents(body.rental.purchaseCost, 'purchase cost') / 100 }
}

export async function updateRentalCatalogPiece(db: PoolClient, companyId: string, productId: string,
  input: Awaited<ReturnType<typeof checkRentalCatalogEdit>>) {
  await db.query(`UPDATE rental_units u SET product_name=p.name,
    label=concat_ws(' · ',p.name,nullif(v.name,''),nullif(i.size,''))
    FROM items i JOIN variants v ON v.id=i.variant_id AND v.company_id=i.company_id
    JOIN products p ON p.id=v.product_id AND p.company_id=i.company_id
    WHERE u.company_id=$1 AND u.product_id=$2 AND i.id=u.catalog_item_id AND p.id=u.product_id AND p.company_id=u.company_id`,
  [companyId, productId])
  await db.query('UPDATE rental_units SET purchase_cost=$3,rental_fee=$4,deposit=$5 WHERE company_id=$1 AND id=$2',
    [companyId, input.id, input.cost, input.fee, input.deposit])
  if (input.depreciation || input.hadDepreciation) await writeRentalDepreciation(db, companyId, [input.id], input.depreciation)
}
