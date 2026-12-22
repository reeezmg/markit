<script setup lang="ts">
import { billingErrorMessage } from '~/apps/erp/features/erp/billing/shared/utils/billing-error'

interface ProductVersion {
  name: string
  status: boolean
  description?: string
  categoryName?: string
  brandName?: string
  variants: {
    id: string; name: string; code?: string; unit?: string; size_label?: string; s_price: number; p_price?: number; status: boolean
    items: { id: string; size?: string; barcode?: string; initial_qty: number; qty: number }[]
  }[]
}

interface PurchaseVersion {
  supplierName?: string
  bill_no?: string
  payment_type?: string
  total_amount: number
  discount?: number
  tax?: number
  adjustment?: number
  due_cleared: boolean
  lines: { id: string; product: string; variant: string; size?: string; barcode?: string; qty: number; unit?: string; rate: number }[]
  payments: { id: string; date: string; method?: string; amount: number; remarks?: string }[]
}

type Version = { id: string; operation: string; changedAt: string; data: ProductVersion | PurchaseVersion }
const props = defineProps<{
  entity: 'PRODUCT' | 'PURCHASE_ORDER'
  recordId: string
  companyId: string
  revision?: unknown
  fetcher: (url: string, options?: any) => Promise<{ rows: Version[]; total: number; pageSize: number }>
}>()

const page = ref(1)
const pageSize = ref(20)
const total = ref(0)
const versions = ref<Version[]>([])
const loading = ref(false)
const errorMessage = ref('')
const label = computed(() => props.entity === 'PRODUCT' ? 'product' : 'purchase order')
let requestVersion = 0

async function load() {
  const version = ++requestVersion
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await props.fetcher('/api/erp/record-history', {
      headers: { 'x-company-id': props.companyId, 'x-company-filter': props.companyId },
      query: { type: props.entity, id: props.recordId, page: page.value },
    })
    if (version !== requestVersion) return
    versions.value = result.rows
    total.value = result.total
    pageSize.value = result.pageSize
  } catch (error) {
    if (version === requestVersion) errorMessage.value = billingErrorMessage(error)
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

watch([page, () => props.revision], load, { immediate: true })
onBeforeUnmount(() => { requestVersion++ })

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const date = (value: string) => new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
const product = (version: Version) => version.data as ProductVersion
const order = (version: Version) => version.data as PurchaseVersion
</script>

<template>
  <div class="p-4">
    <p class="mb-4 text-xs text-gray-500">Recorded {{ label }} snapshots, newest first. Expand a record to see its saved details.</p>
    <p v-if="loading" role="status">Loading history…</p>
    <div v-else-if="errorMessage" class="space-y-3">
      <UAlert color="red" title="Could not load history" :description="errorMessage" />
      <UButton color="gray" @click="load">Retry</UButton>
    </div>
    <p v-else-if="!versions.length" class="text-sm text-gray-500">No {{ label }} history recorded.</p>
    <div v-else class="space-y-3">
      <details v-for="record in versions" :key="record.id" class="rounded-lg border border-gray-200 p-3 dark:border-gray-800">
        <summary class="cursor-pointer text-sm">
          <span class="font-medium">{{ record.operation }}</span> · {{ date(record.changedAt) }}
          <span v-if="entity === 'PURCHASE_ORDER'" class="ml-2 font-semibold">{{ currency.format(order(record).total_amount) }}</span>
          <span v-else class="ml-2 font-semibold">{{ product(record).name }}</span>
        </summary>
        <div v-if="entity === 'PRODUCT'" class="mt-3 space-y-3 text-sm">
          <p>{{ [product(record).status ? 'Active' : 'Inactive', product(record).categoryName, product(record).brandName].filter(Boolean).join(' · ') }}</p>
          <p v-if="product(record).description" class="whitespace-pre-wrap">{{ product(record).description }}</p>
          <div v-for="variant in product(record).variants" :key="variant.id" class="overflow-auto">
            <h3 class="font-medium">{{ variant.name }} <span v-if="variant.code" class="font-normal text-gray-500">· {{ variant.code }}</span></h3>
            <p class="text-xs text-gray-500">
              {{ variant.status ? 'Active' : 'Inactive' }} · Selling {{ currency.format(variant.s_price) }}
              <template v-if="variant.p_price != null"> · Purchase {{ currency.format(variant.p_price) }}</template>
            </p>
            <table v-if="variant.items.length" class="mt-1 w-full text-left text-xs">
              <thead><tr><th class="py-2">Barcode</th><th>{{ variant.size_label || 'Size' }}</th><th>Initial qty</th><th>Available qty</th></tr></thead>
              <tbody>
                <tr v-for="item in variant.items" :key="item.id" class="border-t border-gray-100 dark:border-gray-800">
                  <td class="py-2 pr-2">{{ item.barcode || '—' }}</td>
                  <td class="pr-2">{{ item.size || '—' }}</td>
                  <td class="pr-2">{{ item.initial_qty ?? 0 }}</td>
                  <td>{{ item.qty ?? 0 }} {{ variant.unit }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div v-else class="mt-3 space-y-3 text-sm">
          <p>{{ [order(record).supplierName, order(record).bill_no, order(record).payment_type, order(record).due_cleared ? 'Due cleared' : ''].filter(Boolean).join(' · ') }}</p>
          <div class="overflow-auto">
            <table class="w-full text-left text-xs">
              <thead><tr><th class="py-2">Item</th><th>Qty</th><th>Rate</th><th>Total</th></tr></thead>
              <tbody>
                <tr v-for="line in order(record).lines" :key="line.id" class="border-t border-gray-100 dark:border-gray-800">
                  <td class="py-2 pr-2">
                    {{ line.product }}
                    <div class="text-gray-500">{{ [line.variant, line.size, line.barcode].filter(Boolean).join(' · ') }}</div>
                  </td>
                  <td class="pr-2">{{ line.qty }} {{ line.unit }}</td>
                  <td class="pr-2">{{ currency.format(line.rate) }}</td>
                  <td>{{ currency.format(line.qty * line.rate) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <dl class="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <div class="flex gap-1">
              <dt>Discount</dt>
              <dd>{{ (order(record).discount ?? 0) < 0 ? currency.format(-(order(record).discount ?? 0)) : `${order(record).discount ?? 0}%` }}</dd>
            </div>
            <div class="flex gap-1"><dt>Tax</dt><dd>{{ order(record).tax ?? 0 }}%</dd></div>
            <div class="flex gap-1"><dt>Adjustment</dt><dd>{{ currency.format(order(record).adjustment ?? 0) }}</dd></div>
          </dl>
          <div v-if="order(record).payments.length">
            <h3 class="font-medium">Payments</h3>
            <p v-for="payment in order(record).payments" :key="payment.id" class="text-xs">
              {{ date(payment.date) }} · {{ payment.method || 'Payment' }} · {{ currency.format(payment.amount) }}
              <span v-if="payment.remarks"> · {{ payment.remarks }}</span>
            </p>
          </div>
        </div>
      </details>
    </div>
    <UPagination v-if="!loading && !errorMessage && total > pageSize" v-model="page" :page-count="pageSize" :total="total" class="mt-4" />
  </div>
</template>
