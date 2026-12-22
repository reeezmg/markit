<script setup lang="ts">
import { useRentalsWorkspace } from '../../shared/composables/useRentalsWorkspace'
import { rentalErrorText, rentalLocalDue, rentalMoney } from '../../shared/utils/rental-display'

type DailyTotals = {
  currency: string
  bookings: number
  issued: number
  returned: number
  checkout_paid: string
  rental_fees: string
  tax: string
  deposits_collected: string
  deposits_retained: string
  refunds_paid: string
  refunds_reversed: string
}

const { companyId, get } = useRentalsWorkspace()
const today = () => rentalLocalDue(0).slice(0, 10)
const date = ref(today())
const { data, status, error, refresh } = useAsyncData(
  computed(() => `rental-daily-report:${companyId}:${date.value}`),
  () => date.value
    ? get<{ date: string; rows: DailyTotals[] }>('daily-report', { date: date.value })
    : Promise.resolve({ date: '', rows: [] }),
)

const activity = [
  { key: 'bookings', label: 'Bookings' },
  { key: 'issued', label: 'Dresses issued' },
  { key: 'returned', label: 'Dresses returned' },
] as const

const payments = [
  { key: 'rental_fees', label: 'Rental fees after discounts and adjustments' },
  { key: 'tax', label: 'Tax collected' },
  { key: 'deposits_collected', label: 'Refundable deposits collected' },
] as const

const settlements = [
  { key: 'deposits_retained', label: 'Deposit deductions' },
  { key: 'refunds_paid', label: 'Refunds paid' },
  { key: 'refunds_reversed', label: 'Refund reversals' },
] as const
</script>

<template>
  <section class="space-y-4">
    <h1 class="text-2xl font-semibold">Daily rental report</h1>
    <div class="flex flex-wrap items-end gap-2">
      <UFormGroup label="Report date (IST)">
        <UInput v-model="date" type="date" />
      </UFormGroup>
      <UButton color="white" :disabled="date === today()" @click="date = today()">Today</UButton>
    </div>

    <p v-if="!date" class="text-sm text-gray-500 dark:text-gray-400">Select a report date.</p>
    <p v-else-if="status === 'pending'" role="status">Loading daily report…</p>
    <div v-else-if="error" class="space-y-3">
      <UAlert color="red" title="Daily report unavailable" :description="rentalErrorText(error)" />
      <UButton color="white" @click="refresh()">Retry</UButton>
    </div>
    <template v-else-if="data?.date === date">
      <UCard v-if="!data.rows.length">No rental activity on this date.</UCard>
      <div v-for="row in data.rows" :key="row.currency" class="space-y-4">
        <p v-if="data.rows.length > 1" class="text-lg font-semibold">{{ row.currency }}</p>
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <UCard v-for="metric in activity" :key="metric.key">
            <dl>
              <dt class="text-sm text-gray-500 dark:text-gray-400">{{ metric.label }}</dt>
              <dd class="mt-1 text-xl font-semibold tabular-nums">{{ row[metric.key] }}</dd>
            </dl>
          </UCard>
          <UCard>
            <dl>
              <dt class="text-sm text-gray-500 dark:text-gray-400">Paid at checkout</dt>
              <dd class="mt-1 text-xl font-semibold tabular-nums">{{ rentalMoney(row.checkout_paid, row.currency) }}</dd>
            </dl>
          </UCard>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <UCard>
            <template #header><h2 class="font-semibold">Checkout breakdown</h2></template>
            <dl class="space-y-3 text-sm">
              <div v-for="metric in payments" :key="metric.key" class="flex justify-between gap-3">
                <dt>{{ metric.label }}</dt>
                <dd class="shrink-0 font-medium tabular-nums">{{ rentalMoney(row[metric.key], row.currency) }}</dd>
              </div>
            </dl>
          </UCard>
          <UCard>
            <template #header><h2 class="font-semibold">Deposit activity</h2></template>
            <dl class="space-y-3 text-sm">
              <div v-for="metric in settlements" :key="metric.key" class="flex justify-between gap-3">
                <dt>{{ metric.label }}</dt>
                <dd class="shrink-0 font-medium tabular-nums">{{ rentalMoney(row[metric.key], row.currency) }}</dd>
              </div>
            </dl>
          </UCard>
        </div>
      </div>
    </template>
  </section>
</template>
