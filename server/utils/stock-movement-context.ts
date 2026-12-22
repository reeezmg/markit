type StockSource = {
  kind?: 'bill' | 'sale_edit' | 'sale_cancel' | 'sale_restore' | 'sale' | 'customer_return'
    | 'supplier_return' | 'supplier_return_edit' | 'supplier_return_cancel' | 'transfer' | 'adjustment'
  id?: string
  reference?: string
  actorId?: string
  reason?: string
}

/** Call inside the stock writer's transaction. The context is local to that transaction. */
export async function setStockMovementContext(db: { query: (sql: string, values: any[]) => Promise<unknown> }, source: StockSource) {
  await db.query("SELECT set_config('markit.stock_movement', $1, true)", [JSON.stringify(source)])
}
