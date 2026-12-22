<script setup lang="ts">
import { rentalReceiptPrintData } from '../../receipt/utils/rental-receipt-print'

const { orderId } = defineProps<{ orderId: string }>()
const { companyId, get, link } = useRentalsWorkspace()
const { printBill } = usePrint()
const { data, status, error, refresh } = useAsyncData(`rental-detail-receipt:${companyId}:${orderId}`, () =>
  get('receipt', { id: orderId }))
const receipt = computed(() => data.value ? rentalReceiptPrintData(data.value, companyId) : null)
const receiptPath = computed(() => '/rentals/receipt/' + orderId)
const working = ref(false)
const printError = ref('')
const actions = computed(() => [[
  { label: 'Open receipt', icon: 'i-heroicons-document-text', to: link(receiptPath.value) },
  { label: 'Send receipt', icon: 'i-heroicons-paper-airplane', to: link(receiptPath.value, { action: 'send' }) },
  { label: 'Download PDF', icon: 'i-heroicons-arrow-down-tray', to: link(receiptPath.value, { action: 'download' }) },
]])

async function print() {
  if (!receipt.value || working.value) return
  working.value = true
  printError.value = ''
  try {
    await printBill(receipt.value)
  } catch (failure) {
    if (failure instanceof Error && failure.name === 'AbortError') return
    printError.value = failure instanceof Error ? failure.message : 'Could not print the receipt.'
  } finally {
    working.value = false
  }
}
</script>

<template>
  <p v-if="status === 'pending'" role="status" class="text-sm text-gray-500">Loading receipt…</p>
  <div v-else-if="error" class="space-y-3">
    <UAlert color="red" title="Could not load receipt" :description="rentalErrorText(error)" />
    <UButton color="gray" @click="refresh()">Retry</UButton>
  </div>
  <div v-else-if="receipt" class="space-y-4">
    <div class="flex justify-end gap-2">
      <UButton type="button" color="gray" icon="i-heroicons-printer" :loading="working" @click="print">Print</UButton>
      <UDropdown :items="actions" :popper="{ placement: 'bottom-end', strategy: 'fixed' }">
        <UButton type="button" color="gray" variant="ghost" icon="i-heroicons-ellipsis-horizontal" aria-label="More receipt actions" />
      </UDropdown>
    </div>
    <UAlert v-if="printError" color="red" :description="printError" />
    <ThermalReceipt :data="receipt" />
  </div>
</template>
