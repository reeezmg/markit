<script setup lang="ts">
import type { RentalDressLine, RentalOrderSummary } from '../utils/rental-detail'

const { order, dresses } = defineProps<{ order: RentalOrderSummary; dresses: RentalDressLine[] }>()
const emit = defineEmits<{ settled: [notice: string] }>()
const { preferredAccount, allows } = useRentalsWorkspace()
const { save, busy, error: saveError } = useRentalSave()
const selected = ref<RentalDressLine>()
const opened = ref(false)
const condition = ref('CLEANING')
const retained = ref('0')
const notes = ref('')
const refundNow = ref(true)
const refundAccountId = ref('')
const refundReference = ref('')
const reversing = computed(() => Boolean(selected.value?.refunded_at))
const balance = computed(() => selected.value ? Math.max(0, Math.round(Number(selected.value.deposit) * 100)
  - Math.round(Number(selected.value.returned_at ? selected.value.retained : retained.value) * 100)) / 100 : 0)

function open(row: RentalDressLine) {
  selected.value = row
  condition.value = 'CLEANING'
  retained.value = '0'
  notes.value = ''
  refundNow.value = allows('rentals.activity.refund')
  refundAccountId.value = preferredAccount('refund')
  refundReference.value = ''
  saveError.value = ''
  opened.value = true
}

async function settle() {
  const row = selected.value
  if (!row) return
  const result = row.refunded_at
    ? await save({ id: row.id, action: 'reverse-refund', refundedAt: row.refunded_at, reason: notes.value })
    : await save({ id: row.id, action: row.returned_at ? 'refund' : 'return', condition: condition.value,
      retained: retained.value, notes: notes.value, refundNow: refundNow.value,
      refundAccountId: refundAccountId.value, refundReference: refundReference.value })
  if (!result) return
  opened.value = false
  emit('settled', row.refunded_at ? 'Refund reversed. The deposit is due again.' : row.returned_at ? 'Refund recorded.' : 'Dress checked in.')
}
</script>

<template>
  <section class="space-y-3">
    <p v-if="!dresses.length" class="text-sm text-gray-500">No dresses on this rental.</p>
    <div v-else class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
      <table class="w-full text-left text-sm">
        <thead class="bg-gray-50 text-gray-600 dark:bg-gray-900 dark:text-gray-300">
          <tr><th scope="col" class="p-3">Dress</th><th scope="col" class="p-3">Status</th><th scope="col" class="p-3">Deposit</th><th scope="col" class="p-3"><span class="sr-only">Actions</span></th></tr>
        </thead>
        <tbody class="divide-y divide-gray-200 dark:divide-gray-800">
          <tr v-for="row in dresses" :key="row.id">
            <td class="p-3"><p class="font-medium">{{ row.label }}</p><p class="font-mono text-xs text-gray-500">{{ row.barcode }}</p></td>
            <td class="p-3 whitespace-nowrap">
              <UBadge :color="row.returned_at ? 'gray' : order.overdue ? 'red' : 'primary'" variant="soft">
                {{ row.returned_at ? 'Returned' : order.overdue ? 'Overdue' : 'Out' }}
              </UBadge>
              <p v-if="row.returned_at" class="mt-1 text-xs text-gray-500">{{ rentalDate(row.returned_at) }}</p>
              <p v-if="row.return_condition" class="text-xs capitalize text-gray-500">{{ row.return_condition.toLowerCase() }}</p>
            </td>
            <td class="p-3 whitespace-nowrap">
              {{ rentalMoney(row.deposit, order.currency) }}
              <p v-if="row.refunded_at" class="text-xs text-gray-500">Refunded {{ rentalMoney(Number(row.deposit) - Number(row.retained), order.currency) }}</p>
              <p v-if="Number(row.retained)" class="text-xs text-gray-500">Deducted {{ rentalMoney(row.retained, order.currency) }}</p>
            </td>
            <td class="p-3"><div class="flex flex-wrap gap-2 whitespace-nowrap">
              <UButton v-if="!row.returned_at && allows('rentals.activity.view', 'rentals.activity.return')" size="xs" color="gray" variant="outline" @click="open(row)">Check in</UButton>
              <UButton v-if="row.returned_at && !row.refunded_at && Number(row.deposit) > Number(row.retained) && allows('rentals.activity.view', 'rentals.activity.refund')" size="xs" color="gray"
                variant="outline" @click="open(row)">Refund deposit</UButton>
              <UButton v-if="row.refunded_at && allows('rentals.activity.view', 'rentals.activity.refund')" size="xs" color="gray"
                variant="outline" @click="open(row)">Reverse refund</UButton>
            </div></td>
          </tr>
        </tbody>
      </table>
    </div>
    <UModal v-model="opened" :prevent-close="busy">
      <UCard v-if="selected">
        <template #header><h2 class="font-semibold">{{ reversing ? 'Reverse refund' : selected.returned_at ? 'Refund deposit' : 'Check in dress' }}</h2></template>
        <form class="space-y-4" @submit.prevent="settle">
          <p class="text-sm">{{ selected.label }} · {{ selected.barcode }} · {{ order.customer_name }}</p>
          <fieldset v-if="reversing" :disabled="busy" class="space-y-3">
            <p class="text-sm">Reverse the recorded {{ rentalMoney(balance, order.currency) }} refund and make the deposit due again.</p>
            <UFormGroup label="Reason" required><UTextarea v-model="notes" maxlength="500" required /></UFormGroup>
          </fieldset>
          <fieldset v-else :disabled="busy" class="space-y-3">
            <template v-if="!selected.returned_at">
              <UFormGroup label="Condition after return"><USelect v-model="condition" :options="rentalConditionOptions" /></UFormGroup>
              <UFormGroup label="Late or damage deduction"><UInput v-model="retained" type="number" min="0" :max="selected.deposit" step="0.01" required /></UFormGroup>
              <UFormGroup :label="Number(retained) ? 'Reason for deduction' : 'Condition notes'" :required="Number(retained) > 0">
                <UTextarea v-model="notes" maxlength="500" :required="Number(retained) > 0" />
              </UFormGroup>
              <UCheckbox v-if="balance > 0 && allows('rentals.activity.refund')" v-model="refundNow" label="Record the refund now" />
            </template>
            <p class="text-sm font-medium">Deposit to refund {{ rentalMoney(balance, order.currency) }}</p>
            <template v-if="balance > 0 && (selected.returned_at || refundNow)">
              <RentalAccountField v-model="refundAccountId" label="Paid from" :types="['CASH','BANK']" />
              <UFormGroup label="Refund reference"><UInput v-model="refundReference" maxlength="200" /></UFormGroup>
            </template>
          </fieldset>
          <UAlert v-if="saveError" color="red" :description="saveError" />
          <div class="flex justify-end gap-2">
            <UButton color="gray" :disabled="busy" @click="opened = false">Cancel</UButton>
            <UButton type="submit" :loading="busy" :color="reversing ? 'red' : 'primary'">{{ reversing ? 'Reverse refund' : selected.returned_at ? 'Confirm refund paid' : balance && refundNow ? 'Check in and confirm refund paid' : 'Confirm check-in' }}</UButton>
          </div>
        </form>
      </UCard>
    </UModal>
  </section>
</template>
