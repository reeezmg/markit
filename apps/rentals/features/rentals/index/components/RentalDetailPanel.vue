<script setup lang="ts">
import { TabGroup, TabList, Tab, TabPanels, TabPanel } from '@headlessui/vue'
import { rentalHistory, type RentalDressLine, type RentalOrderSummary } from '../utils/rental-detail'

const { order } = defineProps<{ order: RentalOrderSummary }>()
const emit = defineEmits<{ close: []; settled: [notice: string] }>()
const { companyId, get } = useRentalsWorkspace()
const title = ref<HTMLElement>()
const tabIndex = ref(0)
const tabs = ['Receipt', 'Dresses', 'History']
const { data, status, error, refresh, execute } = useAsyncData(
  `rental-order-dresses:${companyId}:${order.id}`, () => get<RentalDressLine[]>('order-dresses', { id: order.id }),
  { immediate: false },
)
const history = computed(() => rentalHistory(order, data.value ?? []))
const outstanding = computed(() => data.value?.filter(dress => !dress.returned_at).length ?? order.outstanding)
const depositHeld = computed(() => data.value
  ? data.value.reduce((total, dress) => total + (dress.refunded_at ? 0
    : Math.round(Number(dress.deposit) * 100) - Math.round(Number(dress.retained) * 100)), 0) / 100
  : order.deposit_held)

onMounted(() => title.value?.focus())
watch(tabIndex, index => {
  if (index > 0 && status.value === 'idle') void execute()
})

function settled(message: string) {
  emit('settled', message)
  void refresh()
}
</script>

<template>
  <section class="min-w-0 flex-1 overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900" aria-label="Selected rental">
    <header class="flex items-center justify-between gap-3 border-b border-gray-200 bg-gray-50 px-4 py-3 dark:border-gray-800 dark:bg-gray-800/50">
      <div class="min-w-0">
        <h2 ref="title" tabindex="-1" class="truncate text-sm font-semibold">RENT-{{ order.number }}</h2>
        <p class="truncate text-xs text-gray-500 dark:text-gray-400">{{ order.customer_name }}</p>
      </div>
      <UButton type="button" color="gray" variant="ghost" icon="i-heroicons-x-mark"
        aria-label="Back to rental list" title="Back to rental list" @click="emit('close')" />
    </header>
    <TabGroup as="div" :selected-index="tabIndex" @change="tabIndex = $event">
      <TabList class="flex gap-3 border-b border-gray-200 px-4 dark:border-gray-800" aria-label="Rental details">
        <Tab v-for="tab in tabs" :key="tab" v-slot="{ selected }" as="template">
          <button type="button" class="border-b-2 px-3 py-3 text-sm font-medium focus-visible:outline-primary-500"
            :class="selected ? 'border-primary-500 text-primary-600 dark:text-primary-400' : 'border-transparent text-gray-500 dark:text-gray-400'">
            {{ tab }}
          </button>
        </Tab>
      </TabList>
      <TabPanels class="max-h-[75vh] overflow-auto">
        <TabPanel class="p-4">
          <RentalPaymentDetails :order-id="order.id" />
        </TabPanel>
        <TabPanel class="space-y-3 p-4">
          <dl class="grid grid-cols-2 gap-3 rounded-lg bg-gray-50 p-3 text-sm dark:bg-gray-800/50 sm:grid-cols-3">
            <div><dt class="text-gray-500">Due (IST)</dt><dd>{{ rentalDate(order.due_at) }}</dd></div>
            <div><dt class="text-gray-500">Dresses out</dt><dd>{{ outstanding }} of {{ order.pieces }}</dd></div>
            <div><dt class="text-gray-500">Deposit held</dt><dd>{{ rentalMoney(depositHeld, order.currency) }}</dd></div>
          </dl>
          <p v-if="status === 'idle' || status === 'pending'" role="status" class="text-sm text-gray-500">Loading dresses…</p>
          <div v-else-if="error" class="space-y-2">
            <UAlert color="red" title="Could not load dresses" :description="rentalErrorText(error)" />
            <UButton color="gray" @click="refresh()">Retry</UButton>
          </div>
          <RentalActivity v-else :order="order" :dresses="data ?? []" @settled="settled" />
        </TabPanel>
        <TabPanel class="p-4">
          <p v-if="status === 'idle' || status === 'pending'" role="status" class="text-sm text-gray-500">Loading history…</p>
          <div v-else-if="error" class="space-y-2">
            <UAlert color="red" title="Could not load history" :description="rentalErrorText(error)" />
            <UButton color="gray" @click="refresh()">Retry</UButton>
          </div>
          <ol v-else class="divide-y divide-gray-200 text-sm dark:divide-gray-800">
            <li v-for="event in history" :key="event.id" class="space-y-1 py-3">
              <div class="flex flex-wrap items-baseline justify-between gap-x-3">
                <span class="font-medium">{{ event.title }}</span>
                <time :datetime="event.date" class="text-xs text-gray-500">{{ rentalDate(event.date) }}</time>
              </div>
              <p v-if="event.detail">{{ event.detail }}</p>
              <p v-if="event.note" class="whitespace-pre-wrap break-words text-gray-500">{{ event.note }}</p>
              <p v-if="event.amount !== null" class="tabular-nums">
                {{ event.amount < 0 ? 'Deposit deduction ' : '' }}{{ rentalMoney(Math.abs(event.amount), order.currency) }}
              </p>
            </li>
          </ol>
        </TabPanel>
      </TabPanels>
    </TabGroup>
  </section>
</template>
