<script setup lang="ts">
import { rentalReceiptPrintData } from '../utils/rental-receipt-print'
const route = useRoute()
const { companyId, get, link } = useRentalsWorkspace()
const id = String(route.params.id)
const { data, error, status, refresh } = useAsyncData('rental-receipt:' + companyId + ':' + id, () => get('receipt', { id }))
const printable = ref<HTMLElement>()
const printError = ref('')
const working = ref('')
const showSend = ref(false)
const { printBill } = usePrint()
const sum = (field: string) => (data.value?.lines || []).reduce((acc: number, line: any) =>
  acc + Math.round(Number(line[field]) * 100), 0) / 100
const refunded = computed(() => (data.value?.lines || []).reduce((acc: number, line: any) =>
  acc + (line.refunded_at ? Math.round(Number(line.deposit) * 100) - Math.round(Number(line.retained) * 100) : 0), 0) / 100)
const paid = computed(() => sum('rental_fee') + sum('tax') + sum('deposit'))
const details = computed(() => data.value?.checkout_details || {})
const grossRentalFees = computed(() => sum('rental_fee') + Number(details.value.rentalDiscount || 0)
  + Number(details.value.couponDiscount || 0) + Number(details.value.pointsRedeemed || 0) - Number(details.value.adjustment || 0))
const whatsapp = computed(() => {
  const receipt = data.value
  const phone = String(receipt?.customer_phone || '').replace(/\D/g, '')
  const recipient = phone.length === 10 ? '91' + phone : phone
  if (!receipt || !/^\d{11,15}$/.test(recipient)) return ''
  const money = (amount: number) => rentalMoney(amount, receipt.currency)
  const message = [receipt.company_name, 'Rental receipt RENT-' + receipt.number,
    'Issued ' + rentalDate(receipt.issued_at) + ' IST', 'Return by ' + rentalDate(receipt.due_at) + ' IST',
    ...receipt.lines.map((line: any) => line.label + ' (' + line.barcode + ') ' + money(Number(line.rental_fee))),
    'Tax ' + money(sum('tax')), 'Refundable deposit ' + money(sum('deposit')),
    'Paid ' + money(paid.value) + (details.value.method ? ' by ' + details.value.method : ''),
    ...(refunded.value ? ['Deposit refunded ' + money(refunded.value)] : []),
  ].join('\n')
  return 'https://wa.me/' + recipient + '?text=' + encodeURIComponent(message)
})

function browserPrint() {
  if (!printable.value) return
  printError.value = ''
  try { printRentalElement(printable.value, 'RENT-' + data.value.number) }
  catch (failure: any) { printError.value = failure.message }
}

async function receiptAction(action: 'print' | 'download' | 'share') {
  if (working.value || !data.value) return
  working.value = action
  printError.value = ''
  try {
    const document = rentalReceiptPrintData(data.value, companyId)
    if (action === 'print') await printBill(document)
    else {
      const { createThermalReceiptPDF } = await import('~/utils/thermal-receipt.client')
      const pdf = await createThermalReceiptPDF(document)
      const filename = document.invoiceNumber + '.pdf'
      if (action === 'download') pdf.save(filename)
      else {
        const file = new File([pdf.output('blob')], filename, { type: 'application/pdf' })
        if (!navigator.canShare?.({ files: [file] }) || !navigator.share) {
          throw new Error('File sharing is unavailable on this browser. Download the PDF or open WhatsApp.')
        }
        await navigator.share({ title: 'Rental receipt ' + document.invoiceNumber, files: [file] })
      }
    }
  } catch (failure: any) {
    if (failure.name !== 'AbortError') printError.value = failure.message || 'Could not prepare the receipt.'
  } finally { working.value = '' }
}

onMounted(() => {
  let dispatched = false
  watch([data, () => route.query.action], ([receipt, action]) => {
    if (!receipt || dispatched) return
    dispatched = true
    if (action === 'send') showSend.value = true
    if (action === 'print' || action === 'download') void receiptAction(action)
  }, { immediate: true })
})
</script>

<template>
  <section class="max-w-4xl space-y-4">
    <div class="flex flex-wrap justify-between gap-2">
      <UButton :to="link('/rentals')" color="gray" variant="ghost" icon="i-heroicons-arrow-left">Rentals</UButton>
      <div v-if="data" class="flex flex-wrap gap-2">
        <UButton icon="i-heroicons-printer" :loading="working === 'print'" @click="receiptAction('print')">Print receipt</UButton>
        <UButton color="gray" icon="i-heroicons-paper-airplane" @click="showSend = true">Send receipt</UButton>
        <UButton color="gray" icon="i-heroicons-arrow-down-tray" :loading="working === 'download'" @click="receiptAction('download')">Download PDF</UButton>
        <UButton color="gray" variant="ghost" @click="browserPrint">Browser print</UButton>
      </div>
    </div>
    <UAlert v-if="printError" color="red" :description="printError" />
    <UAlert v-if="error" color="red" :description="rentalErrorText(error)" />
    <UButton v-if="error" color="gray" @click="refresh()">Retry</UButton>
    <p v-else-if="status === 'pending'">Loading receipt…</p>
    <UCard v-else-if="data">
      <article ref="printable" class="space-y-4">
        <header>
          <p class="text-sm font-medium">{{ data.company_name }}</p>
          <h1 class="text-2xl font-semibold">Rental receipt RENT-{{ data.number }}</h1>
          <p class="mt-2">{{ data.customer_name }} {{ data.customer_phone }}</p>
          <p>Issued {{ rentalDate(data.issued_at) }} IST</p>
          <p class="font-medium">Return by {{ rentalDate(data.due_at) }} IST</p>
          <p v-if="data.payment_reference">Payment reference {{ data.payment_reference }}</p>
          <p v-if="details.method">Payment method {{ details.method }}</p>
          <p v-if="details.payments?.length > 1">
            {{ details.payments.map((payment: any) => payment.method + ' ' + rentalMoney(payment.amount, data.currency)).join(' · ') }}
          </p>
        </header>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead><tr class="border-y border-gray-200 dark:border-gray-800"><th class="p-2">Dress</th><th class="p-2">Fee</th><th class="p-2">Tax</th><th class="p-2">Deposit</th><th class="p-2">Return</th></tr></thead>
            <tbody>
              <tr v-for="line in data.lines" :key="line.barcode" class="border-b border-gray-200 dark:border-gray-800">
                <td class="p-2">{{ line.label }}<br />{{ line.barcode }}</td>
                <td class="p-2">{{ rentalMoney(line.rental_fee, data.currency) }}</td>
                <td class="p-2">{{ rentalMoney(line.tax, data.currency) }}</td>
                <td class="p-2">{{ rentalMoney(line.deposit, data.currency) }}</td>
                <td class="p-2">
                  <template v-if="line.returned_at">Returned {{ rentalDate(line.returned_at) }}</template>
                  <template v-else>Out</template>
                  <div v-if="line.refunded_at">Refunded {{ rentalDate(line.refunded_at) }}<br v-if="line.refund_reference" />{{ line.refund_reference }}</div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="space-y-1 text-sm">
          <p>Rental fees {{ rentalMoney(grossRentalFees, data.currency) }}</p>
          <p v-if="details.rentalDiscount">Rental discount {{ rentalMoney(details.rentalDiscount, data.currency) }}</p>
          <p v-if="details.couponDiscount">Coupon {{ details.couponCode }} {{ rentalMoney(details.couponDiscount, data.currency) }}</p>
          <p v-if="details.adjustment">Adjustment {{ rentalMoney(details.adjustment, data.currency) }}</p>
          <p v-if="details.pointsRedeemed">Points redeemed {{ details.pointsRedeemed }}</p>
          <p v-if="details.pointsEarned">Points earned {{ details.pointsEarned }}</p>
          <p>Tax {{ rentalMoney(sum('tax'), data.currency) }}</p>
          <p>Refundable deposits {{ rentalMoney(sum('deposit'), data.currency) }}</p>
          <p class="font-semibold">Collected {{ rentalMoney(paid, data.currency) }}</p>
          <p v-if="sum('retained')">Deposit deductions {{ rentalMoney(sum('retained'), data.currency) }}</p>
          <p v-if="refunded">Deposit refunded {{ rentalMoney(refunded, data.currency) }}</p>
          <p>Deposit still held {{ rentalMoney(sum('deposit') - sum('retained') - refunded, data.currency) }}</p>
        </div>
        <div v-if="details.customerNotes || details.termsAndConditions" class="grid gap-4 text-sm sm:grid-cols-2">
          <div v-if="details.customerNotes">
            <h2 class="font-semibold">Customer notes</h2>
            <p class="whitespace-pre-wrap break-words">{{ details.customerNotes }}</p>
          </div>
          <div v-if="details.termsAndConditions">
            <h2 class="font-semibold">Terms and conditions</h2>
            <p class="whitespace-pre-wrap break-words">{{ details.termsAndConditions }}</p>
          </div>
        </div>
      </article>
    </UCard>
    <UModal v-model="showSend">
      <UCard>
        <template #header><h2 class="font-semibold">Send rental receipt</h2></template>
        <UAlert v-if="printError" class="mb-3" color="red" :description="printError" />
        <div class="flex flex-wrap gap-2">
          <UButton :loading="working === 'share'" @click="receiptAction('share')">Share PDF</UButton>
          <UButton v-if="whatsapp" :to="whatsapp" target="_blank" rel="noopener noreferrer" color="gray">Open WhatsApp</UButton>
          <UButton color="gray" :loading="working === 'download'" @click="receiptAction('download')">Download PDF</UButton>
        </div>
      </UCard>
    </UModal>
  </section>
</template>
