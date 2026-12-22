export const stockMovementLabels = {
  opening_stock: 'Opening stock',
  purchase: 'Purchase',
  supplier_return: 'Supplier return',
  supplier_return_edit: 'Supplier return edit',
  supplier_return_cancel: 'Supplier return reversal',
  sale: 'Sale',
  sale_edit: 'Sale edit',
  sale_cancel: 'Sale cancellation',
  sale_restore: 'Sale restored',
  sale_reversal: 'Sale reversal',
  customer_return: 'Customer return',
  transfer_in: 'Transfer in',
  transfer_out: 'Transfer out',
  adjustment: 'Stock adjustment',
  correction: 'Stock correction',
  catalog_removal: 'Stock item removed',
  reassignment_in: 'Stock reassigned in',
  reassignment_out: 'Stock reassigned out',
} as const

export type StockMovement = {
  id: string
  changedAt: string
  companyName: string
  variantName: string
  barcode: string | null
  size: string | null
  kind: keyof typeof stockMovementLabels
  sourceId: string | null
  sourceReference: string | null
  actorName: string | null
  reason: string | null
  beforeQty: number
  afterQty: number
}

export type StockHistory = {
  rows: StockMovement[]
  total: number
  pageSize: number
  branches: { id: string; name: string }[]
}
