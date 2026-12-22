<script setup lang="ts">
import { billSaveActionIcon } from '~/apps/erp/features/erp/shared/utils/bill-save-action-icon'
import { rentalDiscountCents } from '../../../../utils/rental-checkout-totals'
import { rentalAccountTypes, rentalPaymentAccountKind, rentalPaymentMethods, type RentalPaymentMethod } from '../../../../utils/rental-preferences'

type Dress = { id: string; barcode: string; label: string; condition: string; is_out: boolean; rental_fee: string; deposit: string }
type Line = { id: string; barcode: string; label: string; fee: string; expectedFee: string; tax: string; deposit: string }
type Customer = { id: string; name: string; phone: string; points: number }

const { get, currency, link, options, preferences, preferredAccount } = useRentalsWorkspace()
const { save, busy, error } = useRentalSave()
const customerQuery = ref('')
const customer = ref<Customer>()
const addClient = ref(false)
const clientPhone = ref('')
const couponCode = ref('')
const coupon = ref<{ code: string; discount: number }>()
const couponError = ref('')
const quoting = ref(false)
const couponOptions = ref<{ label: string; value: string }[]>([])
let couponListRequest = 0
const redeemedPoints = ref(0)
const skipPoints = ref(false)
const due = ref(rentalLocalDue(1))
const barcode = ref('')
const scanErrors = ref<string[]>([])
const scanning = ref(false)
const scanQueue: string[] = []
const scanCell = ref<HTMLTableCellElement>()
const dressQuery = ref('')
const lines = ref<Line[]>([])
const tender = ref(preferredAccount('Cash'))
const income = ref(preferredAccount('income'))
const liability = ref(preferredAccount('deposit'))
const taxAccount = ref(preferredAccount('tax'))
const reference = ref('')
const customerNotes = ref(preferences.value.customerNotes)
const termsAndConditions = ref(preferences.value.termsAndConditions)
const discount = ref<number | string>(0)
const discountType = ref<'amount' | 'percent'>('amount')
const adjustment = ref<number | string>(0)
const methods = [...rentalPaymentMethods]
const method = ref<RentalPaymentMethod | 'Split'>('Cash')
const splits = ref([
  { id: 1, method: 'Cash' as RentalPaymentMethod, accountId: preferredAccount('Cash'), amount: '' },
  { id: 2, method: 'UPI' as RentalPaymentMethod, accountId: preferredAccount('UPI'), amount: '' },
])
let nextSplit = 3
const receiptActions = [
  { value: 'open', label: 'View receipt', button: 'Pay now' },
  { value: 'print', label: 'Print receipt', button: 'Pay now & Print' },
  { value: 'send', label: 'Send receipt', button: 'Pay now & Send' },
  { value: 'download', label: 'Download receipt', button: 'Pay now & Download' },
] as const
const receiptAction = ref<(typeof receiptActions)[number]>(receiptActions[0])
const receiptMenu = [receiptActions.map(action => ({
  label: action.label,
  icon: billSaveActionIcon(action.value),
  click: () => { receiptAction.value = action },
}))]
const amount = (value: string | number) => Math.round(Number(value || 0) * 100)
const total = computed(() => lines.value.reduce((acc, line) => ({
  fee: acc.fee + amount(line.fee), tax: acc.tax + amount(line.tax), deposit: acc.deposit + amount(line.deposit),
}), { fee: 0, deposit: 0, tax: 0 }))
const couponCents = computed(() => Math.round(Number(coupon.value?.discount || 0) * 100))
const discountCents = computed(() => {
  const value = amount(discount.value)
  return Number.isSafeInteger(value) && Number.isSafeInteger(total.value.fee)
    ? rentalDiscountCents(total.value.fee, value, discountType.value) : 0
})
const adjustmentCents = computed(() => amount(adjustment.value))
const adjustedFee = computed(() => total.value.fee - couponCents.value - discountCents.value + adjustmentCents.value)
const pricingError = computed(() => {
  if (discountCents.value + couponCents.value > total.value.fee) return 'Discounts cannot exceed the rental fees.'
  if (adjustedFee.value < 0 || (adjustmentCents.value && !total.value.fee)) {
    return 'The adjustment requires a rental fee and cannot make the remaining fee negative.'
  }
  return ''
})
const maxPoints = computed(() => options.data.value?.points_value
  ? Math.max(0, Math.min(Number(customer.value?.points || 0), Math.floor(adjustedFee.value / 100))) : 0)
const collected = computed(() => adjustedFee.value - redeemedPoints.value * 100 + total.value.tax + total.value.deposit)
const splitTotal = computed(() => splits.value.reduce((sum, row) => sum + amount(row.amount), 0))
const money = (cents: number) => rentalMoney(cents / 100, currency.value)
const accountTypes = (paymentMethod: RentalPaymentMethod) => rentalAccountTypes[rentalPaymentAccountKind(paymentMethod)]
watch(method, selected => { tender.value = selected === 'Split' ? '' : preferredAccount(selected) })
watch([() => customer.value?.id, () => total.value.fee], async ([clientId, fee]) => {
  coupon.value = undefined
  couponError.value = ''
  redeemedPoints.value = 0
  couponOptions.value = []
  const request = ++couponListRequest
  if (!clientId || !fee) return
  try {
    const matches = await get<{ code: string; type: string }[]>('coupons', { clientId, fee: fee / 100 })
    if (request === couponListRequest) couponOptions.value = matches.map(match => ({ label: match.code, value: match.code }))
  } catch { /* A coupon code can still be entered directly. */ }
})
watch(maxPoints, maximum => { redeemedPoints.value = Math.min(redeemedPoints.value, maximum) })

async function applyCoupon() {
  if (!customer.value || !couponCode.value.trim() || quoting.value) return
  const customerId = customer.value.id
  const fee = total.value.fee
  quoting.value = true
  couponError.value = ''
  try {
    const result = await get<{ code: string; discount: number }>('coupon', { clientId: customerId, code: couponCode.value, fee: fee / 100 })
    if (customer.value?.id === customerId && total.value.fee === fee) coupon.value = result
  } catch (failure) {
    if (customer.value?.id === customerId && total.value.fee === fee) couponError.value = rentalErrorText(failure)
  }
  finally { quoting.value = false }
}

async function clientAdded(id: string, name: string, phone: string) {
  addClient.value = false
  customer.value = { id, name, phone, points: 0 }
  customerQuery.value = ''
  try {
    const matches = await get<Customer[]>('customers', { q: phone })
    const saved = matches.find(row => row.id === id)
    if (customer.value?.id === id && saved) customer.value = saved
  } catch { /* The selected client can still check out. */ }
}

async function searchCustomers(q: string) {
  const matches = await get<Customer[]>('customers', { q })
  return matches.map(client => ({ key: client.id, label: client.name, detail: client.phone, client }))
}

async function searchDresses(q: string) {
  const matches = await get<Pick<Dress, 'barcode' | 'label'>[]>('available', { q })
  return matches.map(dress => ({ key: dress.barcode, label: dress.label, detail: dress.barcode }))
}

function selectDress(option: { key: string }) {
  focusBarcode()
  void scan(option.key)
}

function focusCell(cell?: HTMLTableCellElement) {
  if (!cell?.hasAttribute('data-rental-cell')) return
  const control = cell.querySelector<HTMLElement>('input, button') ?? cell
  control.focus()
  if (control instanceof HTMLInputElement) control.select()
}

function focusBarcode() {
  focusCell(scanCell.value)
}

onMounted(focusBarcode)

function addBarcode() {
  const code = barcode.value.trim()
  if (!code || busy.value) return
  barcode.value = ''
  const input = scanCell.value?.querySelector('input')
  if (input) input.value = ''
  focusBarcode()
  void scan(code)
}

async function scan(code: string) {
  if (busy.value) return
  scanQueue.push(code)
  if (scanning.value) return
  scanErrors.value = []
  scanning.value = true
  for (let queuedCode = scanQueue.shift(); queuedCode !== undefined; queuedCode = scanQueue.shift()) {
    let rejection = ''
    try {
      if (lines.value.length >= 30) rejection = 'A rental can contain up to 30 dresses.'
      else {
        const piece = await get<Dress>('scan', { q: queuedCode })
        if (lines.value.some(line => line.id === piece.id)) rejection = 'This dress is already on the rental.'
        else if (piece.is_out || piece.condition !== 'AVAILABLE') rejection = 'This dress is unavailable.'
        else {
          lines.value.push({ id: piece.id, barcode: piece.barcode, label: piece.label, fee: piece.rental_fee,
            expectedFee: piece.rental_fee, deposit: piece.deposit, tax: '0' })
        }
      }
    } catch (failure) {
      rejection = rentalErrorText(failure)
    }
    if (rejection) scanErrors.value.push(`${queuedCode} · ${rejection}`)
  }
  scanning.value = false
}

function handleGridKey(event: KeyboardEvent) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
  if (!(event.target instanceof HTMLElement)) return
  const cell = event.target.closest<HTMLTableCellElement>('td[data-rental-cell]')
  const row = cell?.parentElement
  if (!cell || !(row instanceof HTMLTableRowElement)) return

  const { key, shiftKey } = event
  if (cell === scanCell.value && (key === 'Enter' || (key === 'Tab' && !shiftKey && barcode.value.trim()))) {
    event.preventDefault()
    addBarcode()
    return
  }

  const rows = row.closest('tbody')?.rows
  const previous = rows?.[row.sectionRowIndex - 1]
  const next = rows?.[row.sectionRowIndex + 1]
  const column = cell.cellIndex
  let target: HTMLTableCellElement | undefined
  switch (key) {
    case 'ArrowUp': target = previous?.cells[column]; break
    case 'ArrowDown': target = next === scanCell.value?.parentElement ? scanCell.value : next?.cells[column]; break
    case 'ArrowLeft':
    case 'ArrowRight':
      if (cell === scanCell.value) return
      target = key === 'ArrowLeft'
        ? Array.from(row.cells).slice(0, column).reverse().find(candidate => candidate.hasAttribute('data-rental-cell'))
        : Array.from(row.cells).slice(column + 1).find(candidate => candidate.hasAttribute('data-rental-cell'))
      break
    case 'Enter':
      if (event.target instanceof HTMLButtonElement) return
      target = row.cells[column + 1]?.hasAttribute('data-rental-cell')
        ? row.cells[column + 1] : next?.cells[1]
      break
    default: return
  }
  event.preventDefault()
  focusCell(target)
}

async function removeLine(index: number) {
  lines.value.splice(index, 1)
  await nextTick()
  const rows = scanCell.value?.closest('tbody')?.rows
  focusCell(rows?.[index]?.cells[1])
}

async function checkout() {
  if (busy.value || pricingError.value) return
  if (barcode.value.trim()) {
    scanErrors.value = ['Press Enter to add the barcode before paying.']
    focusBarcode()
    return
  }
  if (!customer.value || !lines.value.length || scanning.value || quoting.value) {
    error.value = 'Choose a customer and scan at least one dress.'
    return
  }
  if (method.value === 'Split' && (splitTotal.value !== collected.value || splits.value.some(row => !row.accountId || amount(row.amount) <= 0))) {
    error.value = 'Enter a payment account and amount for each split. The split must equal the total.'
    return
  }
  const date = new Date(due.value + ':00+05:30')
  if (!Number.isFinite(date.getTime())) { error.value = 'Enter the return date and time.'; return }
  const action = receiptAction.value.value
  const result = await save<{ id: string }>({ action: 'checkout', clientId: customer.value.id, dueAt: date.toISOString(),
    lines: lines.value.map(({ id, fee, expectedFee, tax, deposit }) => ({ id, fee, expectedFee, tax, deposit })).sort((a, b) => a.id.localeCompare(b.id)),
    paymentAccountId: tender.value, incomeAccountId: income.value, depositAccountId: liability.value,
    taxAccountId: taxAccount.value, reference: reference.value, paymentMethod: method.value,
    ...(method.value === 'Split' ? { payments: splits.value.map(({ method, accountId, amount }) => ({ method, accountId, amount })) } : {}),
    couponCode: coupon.value?.code, redeemedPoints: redeemedPoints.value, skipPoints: skipPoints.value, expectedTotal: collected.value / 100,
    customerNotes: customerNotes.value, termsAndConditions: termsAndConditions.value,
    discount: discount.value || '0', discountType: discountType.value, adjustment: adjustment.value || '0' })
  if (result) await navigateTo(link('/rentals/receipt/' + result.id, { action }))
}
</script>

<template>
  <section class="space-y-5">
    <header>
      <h1 class="text-2xl font-semibold">Rental billing</h1>
    </header>
    <UCard>
      <div class="grid gap-4 md:grid-cols-2">
        <div class="space-y-2">
          <UFormGroup v-if="!customer" label="Customer" required>
            <div class="flex gap-2">
              <RentalBillingSearch id="rental-customer-search" v-model="customerQuery" class="flex-1"
                label="Search customers" placeholder="Name or phone" empty-message="No matching customers."
                :lookup="searchCustomers" :disabled="busy" @selected="customer = $event.client" />
              <UButton type="button" icon="i-heroicons-user-plus" square aria-label="Add client" title="Add client" :disabled="busy"
                @click="clientPhone = customerQuery; addClient = true" />
            </div>
          </UFormGroup>
          <div v-if="customer" class="flex flex-wrap items-center gap-2 text-sm">
            <span class="font-medium">{{ customer.name }} · {{ customer.phone }}</span>
            <UBadge v-if="options.data.value?.points_value" color="gray">{{ customer.points || 0 }} points</UBadge>
            <UButton type="button" size="xs" variant="ghost" color="gray" :disabled="busy" @click="customer = undefined">Change</UButton>
          </div>
        </div>
        <UFormGroup label="Return date and time (IST)" required>
          <UInput v-model="due" type="datetime-local" required form="rental-checkout-form" :disabled="busy" />
        </UFormGroup>
      </div>
    </UCard>
    <form id="rental-checkout-form" class="space-y-4" @submit.prevent="checkout">
      <fieldset :disabled="busy" class="min-w-0 space-y-4">
        <UCard :ui="{ body: { base: 'space-y-4' } }">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p id="rental-grid-help" class="text-sm text-gray-500 dark:text-gray-400">
              Scan a barcode or type it and press Enter. Use the arrow keys to move between cells.
            </p>
            <RentalBillingSearch id="rental-dress-search" v-model="dressQuery" class="w-full sm:w-80"
              label="Search dresses" placeholder="Search dresses by name or barcode" empty-message="No available dresses found."
              :lookup="searchDresses" :disabled="busy" @selected="selectDress" />
          </div>
          <div class="overflow-x-auto pb-1">
            <table class="w-full min-w-[44rem] text-left text-sm" aria-label="Rental dresses" @keydown="handleGridKey">
              <thead class="border-b border-gray-100 text-xs font-medium uppercase text-gray-500 dark:border-gray-800 dark:text-gray-400"><tr>
                <th scope="col" class="w-8 px-1 py-2 text-center">SN</th>
                <th scope="col" class="w-40 px-1 py-2">Barcode</th><th scope="col" class="px-1 py-2">Dress</th>
                <th scope="col" class="w-24 whitespace-nowrap px-1 py-2">Rental fee</th><th scope="col" class="w-24 px-1 py-2">Tax</th>
                <th scope="col" class="w-24 px-1 py-2">Deposit</th><th scope="col" class="w-24 px-2 py-2 text-right">Value</th>
                <th scope="col" class="w-8"><span class="sr-only">Actions</span></th>
              </tr></thead>
              <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
                <tr v-for="(line, index) in lines" :key="line.id">
                  <td class="px-1 text-center tabular-nums text-gray-500">{{ index + 1 }}</td>
                  <td data-rental-cell class="px-0.5 py-1"><UInput :model-value="line.barcode" :aria-label="`Barcode for row ${index + 1}`" size="sm" readonly /></td>
                  <td data-rental-cell class="min-w-40 px-0.5 py-1"><UInput :model-value="line.label" :title="line.label" :aria-label="`Dress for row ${index + 1}`" size="sm" readonly /></td>
                  <td data-rental-cell class="px-0.5 py-1"><UInput v-model="line.fee" :aria-label="`Rental fee for ${line.barcode}`" type="number" min="0" step="0.01" size="sm" required /></td>
                  <td data-rental-cell class="px-0.5 py-1"><UInput v-model="line.tax" :aria-label="`Tax for ${line.barcode}`" type="number" min="0" step="0.01" size="sm" required /></td>
                  <td data-rental-cell class="px-0.5 py-1"><UInput v-model="line.deposit" :aria-label="`Deposit for ${line.barcode}`" type="number" min="0" step="0.01" size="sm" required /></td>
                  <td class="whitespace-nowrap px-2 text-right tabular-nums">{{ money(amount(line.fee) + amount(line.tax) + amount(line.deposit)) }}</td>
                  <td data-rental-cell class="text-right"><UButton type="button" color="red" variant="ghost" size="xs" square icon="i-heroicons-trash"
                    :aria-label="`Remove ${line.barcode}`" title="Remove dress" @click="removeLine(index)" /></td>
                </tr>
                <tr>
                  <td class="px-1 text-center tabular-nums text-gray-500">{{ lines.length + 1 }}</td>
                  <td ref="scanCell" data-rental-cell class="min-w-36 px-0.5 py-1">
                    <UInput v-model="barcode" :loading="scanning" aria-label="Dress barcode" aria-describedby="rental-grid-help" enterkeyhint="enter"
                      autocomplete="off" :spellcheck="false" placeholder="Scan barcode" size="sm" maxlength="64" />
                  </td>
                  <td class="px-0.5 py-1"><UInput aria-label="Dress on next line" size="sm" disabled /></td>
                  <td class="px-0.5 py-1"><UInput aria-label="Rental fee on next line" size="sm" disabled /></td>
                  <td class="px-0.5 py-1"><UInput aria-label="Tax on next line" size="sm" disabled /></td>
                  <td class="px-0.5 py-1"><UInput aria-label="Deposit on next line" size="sm" disabled /></td>
                  <td class="px-2 text-right tabular-nums text-gray-500">{{ money(0) }}</td>
                  <td data-rental-cell class="text-right">
                    <UButton type="button" color="gray" size="xs" variant="ghost" square icon="i-heroicons-plus"
                      aria-label="Add dress" title="Add dress" :disabled="!barcode.trim()" @click="addBarcode" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <span role="status" class="sr-only">{{ scanning ? 'Looking up barcodes…' : '' }}</span>
          <ul v-if="scanErrors.length" role="alert" class="space-y-1 text-sm text-red-600 dark:text-red-400">
            <li v-for="(message, index) in scanErrors" :key="index">{{ message }}</li>
          </ul>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="space-y-2">
              <UFormGroup v-if="couponOptions.length && !coupon" label="Available coupons">
                <USelect :options="couponOptions" :model-value="couponCode" placeholder="Select a coupon" :disabled="quoting"
                  @update:model-value="couponCode = $event; applyCoupon()" />
              </UFormGroup>
              <UFormGroup label="Coupon">
                <div class="flex gap-2">
                  <UInput v-model="couponCode" placeholder="Enter coupon code" :disabled="!customer || !!coupon" class="flex-1" />
                  <UButton v-if="coupon" color="gray" type="button" @click="coupon = undefined">Remove</UButton>
                  <UButton v-else color="gray" type="button" :loading="quoting" :disabled="!customer || !total.fee" @click="applyCoupon">Apply</UButton>
                </div>
              </UFormGroup>
              <p v-if="couponError" role="alert" class="text-sm text-red-600">{{ couponError }}</p>
            </div>
            <div v-if="customer && options.data.value?.points_value" class="space-y-2">
              <UFormGroup label="Loyalty points">
                <div class="flex gap-2">
                  <UInput :model-value="redeemedPoints" readonly class="flex-1" />
                  <UButton type="button" color="gray" :disabled="!maxPoints && !redeemedPoints" @click="redeemedPoints = redeemedPoints ? 0 : maxPoints">
                    {{ redeemedPoints ? 'Remove' : 'Redeem' }}
                  </UButton>
                </div>
              </UFormGroup>
              <UCheckbox v-model="skipPoints" label="Skip earning points" />
            </div>
          </div>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <UFormGroup label="Payment method" required><USelect v-model="method" :options="[...methods,'Split']" /></UFormGroup>
            <RentalAccountField v-if="method !== 'Split'" :key="method" v-model="tender" label="Received into" :types="accountTypes(method)" />
            <RentalAccountField v-model="income" label="Rental income account" :types="['INCOME','OTHER_INCOME']" />
            <RentalAccountField v-if="total.deposit > 0" v-model="liability" label="Refundable deposit account" :types="['OTHER_CURRENT_LIABILITY']" />
            <RentalAccountField v-if="total.tax > 0" v-model="taxAccount" label="Output tax account" :types="['OTHER_CURRENT_LIABILITY']" />
            <UFormGroup label="Payment reference"><UInput v-model="reference" maxlength="200" /></UFormGroup>
          </div>
          <div v-if="method === 'Split'" class="space-y-3">
            <div v-for="row in splits" :key="row.id" class="grid items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
              <UFormGroup label="Method"><USelect :model-value="row.method" :options="methods"
                @update:model-value="row.method = $event; row.accountId = preferredAccount($event)" /></UFormGroup>
              <RentalAccountField :key="row.method" v-model="row.accountId" label="Received into" :types="accountTypes(row.method)" />
              <UFormGroup label="Amount"><UInput v-model="row.amount" type="number" min="0.01" step="0.01" required /></UFormGroup>
              <UButton type="button" color="gray" variant="ghost" :disabled="splits.length <= 2"
                @click="splits = splits.filter(part => part.id !== row.id)">Remove</UButton>
            </div>
            <UButton type="button" color="gray" :disabled="splits.length >= 6"
              @click="splits.push({ id: nextSplit++, method: 'Cash', accountId: preferredAccount('Cash'), amount: '' })">Add payment</UButton>
            <p class="text-sm">Split total {{ money(splitTotal) }} / {{ money(collected) }}</p>
          </div>
        </UCard>
        <div class="grid items-start gap-4 lg:grid-cols-3">
          <UCard class="lg:col-span-2">
            <h2 class="mb-4 text-base font-semibold">Notes</h2>
            <div class="grid gap-4 sm:grid-cols-2">
              <UFormGroup label="Customer notes">
                <UTextarea v-model="customerNotes" placeholder="Additional details for the customer" :rows="3" maxlength="5000" />
              </UFormGroup>
              <UFormGroup label="Terms and conditions">
                <UTextarea v-model="termsAndConditions" placeholder="Return, late fee or damage terms" :rows="3" maxlength="10000" />
              </UFormGroup>
            </div>
          </UCard>
          <UCard>
            <div class="space-y-4 text-sm">
              <div class="flex justify-between gap-3"><span class="text-gray-500">Subtotal</span><span>{{ money(total.fee) }}</span></div>
              <UFormGroup label="Rental discount">
                <div class="flex gap-2">
                  <UInput v-model.number="discount" type="number" min="0" :max="discountType === 'percent' ? 100 : 9999999999.99"
                    step="0.01" aria-label="Rental discount" class="min-w-0 flex-1" />
                  <USelect v-model="discountType" :options="[{ label: currency || 'Amount', value: 'amount' }, { label: '%', value: 'percent' }]"
                    aria-label="Discount type" />
                </div>
              </UFormGroup>
              <div class="flex justify-between gap-3 text-gray-500"><span>Discount</span><span>− {{ money(discountCents) }}</span></div>
              <div v-if="couponCents" class="flex justify-between gap-3 text-gray-500"><span>Coupon discount</span><span>− {{ money(couponCents) }}</span></div>
              <UFormGroup label="Adjustment">
                <UInput v-model.number="adjustment" type="number" min="-9999999999.99" max="9999999999.99" step="0.01" />
              </UFormGroup>
              <div v-if="redeemedPoints" class="flex justify-between gap-3 text-gray-500"><span>Points redeemed</span><span>− {{ money(redeemedPoints * 100) }}</span></div>
              <div class="flex justify-between gap-3 text-gray-500"><span>Tax</span><span>{{ money(total.tax) }}</span></div>
              <div class="flex justify-between gap-3 text-gray-500"><span>Refundable deposit</span><span>{{ money(total.deposit) }}</span></div>
              <p v-if="pricingError" role="alert" class="text-red-600 dark:text-red-400">{{ pricingError }}</p>
              <div class="flex justify-between gap-3 border-t border-gray-200 pt-4 text-xl font-semibold tabular-nums dark:border-gray-700">
                <span>Total</span><span>{{ money(collected) }}</span>
              </div>
            </div>
          </UCard>
        </div>
      </fieldset>
      <UAlert v-if="error" color="red" :description="error" />
      <div class="flex justify-start">
        <div class="flex w-full sm:w-auto">
          <UButton type="submit" color="green" class="flex-1 rounded-r-none" block
            :icon="billSaveActionIcon(receiptAction.value)" :loading="busy" :disabled="busy || scanning || quoting || !lines.length || !customer || !!pricingError">
            {{ receiptAction.button }}
          </UButton>
          <UDropdown :items="receiptMenu" :disabled="busy" :popper="{ placement: 'top-end' }">
            <UButton type="button" color="green" class="rounded-l-none px-3" icon="i-heroicons-chevron-up"
              aria-label="After-payment receipt action" :disabled="busy" />
          </UDropdown>
        </div>
      </div>
    </form>
    <BillingAddClient v-model:model="addClient" v-model:phone-no="clientPhone" :client-added="clientAdded" />
  </section>
</template>
