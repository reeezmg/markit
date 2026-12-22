export type RentalDressSelection = {
  id: string
  label: string
  barcode: string
  currency: string
  condition: string | null
  is_out: boolean | null
  rental_fee: string | null
  deposit: string | null
}

export type RentalDressPerformance = {
  uses: string | number
  revenue: string
  charges: string
  costs: string
  margin: string
  purchase_cost: string
  profit: string
}
