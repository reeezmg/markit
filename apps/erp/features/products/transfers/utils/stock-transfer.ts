export type TransferStockItem = {
  id: string; productId: string; productName: string; variantId: string; variantName: string;
  barcode: string; size: string | null; sizeLabel: string; qty: number; unit: string;
  image: string | null;
};
export type TransferLine = TransferStockItem & { quantity: number };
export type TransferProduct = { id: string; name: string; items: TransferStockItem[] };
export type TransferReview = {
  token: string; sourceName: string; destinationName: string; units: number;
  lines: (TransferLine & { destinationQty: number; sourceAfter: number; destinationAfter: number })[];
};

/** A scan adds one; selecting a product fills each size to its available stock. */
export function addTransferItems(current: TransferLine[], items: TransferStockItem[], all = false): TransferLine[] {
  const next = current.map(row => ({ ...row }));
  for (const item of items) {
    if (item.qty <= 0 || !item.barcode) continue;
    const existing = next.find(row => row.id === item.id);
    const quantity = all ? item.qty : (existing?.quantity || 0) + 1;
    if (quantity > item.qty) throw new Error(`Only ${item.qty} available for ${item.productName} · ${item.size || item.variantName}.`);
    if (existing) Object.assign(existing, item, { quantity });
    else next.push({ ...item, quantity });
  }
  return next;
}

export function validTransferQuantity(value: unknown, available: number): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= available;
}
