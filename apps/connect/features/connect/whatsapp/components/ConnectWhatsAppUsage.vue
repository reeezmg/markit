<script setup lang="ts">
import { onMounted, ref } from 'vue'
const props = defineProps<{ companyId: string }>()
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const from = ref(today.slice(0, 7) + '-01'), to = ref(today), source = ref(''), status = ref('')
const page = ref(1), data = ref<any>(null), loading = ref(false), error = ref('')
const sources: Record<string, string> = { receipt: 'Receipt', 'payment-reminder': 'Payment reminder', 'ecommerce-otp': 'Ecommerce login OTP', connect: 'Connect message', 'legacy-invoice': 'Older invoice log' }
const statuses = ['PENDING', 'ACCEPTED', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'UNKNOWN']
async function load(reset = false) {
  if (loading.value) return
  if (reset) page.value = 1
  loading.value = true; error.value = ''
  try {
    data.value = await $fetch('/api/whatsapp-usage', { headers: { 'x-company-id': props.companyId },
      query: { from: from.value, to: to.value, source: source.value, status: status.value, page: page.value }, retry: 0 })
  } catch (e: any) { data.value = null; error.value = e?.data?.statusMessage || 'Could not load WhatsApp usage.' }
  finally { loading.value = false }
}
async function move(delta: number) { page.value += delta; await load() }
const time = (value: string) => value ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '-'
function exportPage() {
  const fields = ['created_at', 'source', 'status', 'recipient', 'template', 'sender_phone_id', 'actor_id', 'source_id', 'message_id', 'error_code']
  const cell = (value: any) => '"' + String(value ?? '').replace(/^(?=[\s]*[=+@\-])/, "'").replaceAll('"', '""') + '"'
  const csv = [fields.join(','), ...data.value.rows.map((row: any) => fields.map(key => cell(row[key])).join(','))].join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a'); link.href = url; link.download = `whatsapp-usage-${from.value}-${to.value}-page-${page.value}.csv`; link.click(); URL.revokeObjectURL(url)
}
onMounted(() => load())
</script>
<template>
  <section class="space-y-5">
    <div><h2 class="text-lg font-semibold">WhatsApp usage</h2><p class="mt-1 text-sm text-gray-500">Company send attempts, including ecommerce login OTPs. Dates are in India time. Accepted means Meta returned a message ID; delivery requires a signed webhook update.</p></div>
    <form class="flex flex-wrap items-end gap-3" @submit.prevent="load(true)">
      <label class="text-sm">From<input v-model="from" type="date" required class="block rounded border p-2 dark:bg-gray-900" /></label>
      <label class="text-sm">To<input v-model="to" type="date" required class="block rounded border p-2 dark:bg-gray-900" /></label>
      <label class="text-sm">Source<select v-model="source" class="block rounded border p-2 dark:bg-gray-900"><option value="">All sources</option><option v-for="(label,key) in sources" :key="key" :value="key">{{ label }}</option></select></label>
      <label class="text-sm">Status<select v-model="status" class="block rounded border p-2 dark:bg-gray-900"><option value="">All statuses</option><option v-for="item in statuses" :key="item">{{ item }}</option></select></label>
      <button class="rounded border px-4 py-2 text-sm disabled:opacity-50" :disabled="loading">{{ loading ? 'Loading...' : 'Apply / refresh' }}</button>
    </form>
    <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
    <template v-if="data">
      <dl class="grid grid-cols-2 gap-3 md:grid-cols-4"><div v-for="(label,key) in {total:'Attempts',delivered:'Delivered / read',failed:'Failed',unconfirmed:'Pending / unconfirmed'}" :key="key" class="rounded-xl border p-4"><dt class="text-sm text-gray-500">{{ label }}</dt><dd class="mt-1 text-2xl font-semibold">{{ data.summary[key] }}</dd></div></dl>
      <p class="text-sm text-gray-500">Counts reflect recorded attempts, not Meta charges. Older unrecorded sends cannot be recovered. Pending or unknown sends need investigation before another send. OTP values and message contents are never included.</p>
      <div class="overflow-x-auto"><table class="w-full text-left text-sm"><thead><tr><th>Time (IST)</th><th>Source / actor</th><th>Recipient / sender ID</th><th>Template</th><th>Status</th><th>Trace</th></tr></thead>
        <tbody><tr v-for="row in data.rows" :key="row.id"><td class="whitespace-nowrap">{{ time(row.created_at) }}</td><td>{{ sources[row.source] || row.source }}<p class="text-xs text-gray-500">{{ row.actor_id || '-' }}</p></td><td>{{ row.recipient || 'Not recorded' }}<p class="text-xs text-gray-500">{{ row.sender_phone_id || '-' }}</p></td><td>{{ row.template || 'Free-form / not recorded' }}</td><td>{{ row.status }}<p v-if="row.error_code" class="text-red-700">Meta error {{ row.error_code }}</p></td><td><details><summary class="cursor-pointer">Details</summary><dl class="max-w-lg break-all text-xs"><dt>Usage ID</dt><dd>{{ row.id }}</dd><dt>Source record</dt><dd>{{ row.source_id }}</dd><dt>Meta message ID</dt><dd>{{ row.message_id || 'Not confirmed' }}</dd><dt>Last delivery update</dt><dd>{{ time(row.status_at) }}</dd><dt>Delivery events / reported pricing</dt><dd><pre class="whitespace-pre-wrap">{{ JSON.stringify(row.events || [], null, 2) }}</pre></dd></dl></details></td></tr></tbody>
      </table><p v-if="!data.rows.length" class="p-5 text-sm text-gray-500">No recorded sends match these filters.</p></div>
      <div class="flex flex-wrap items-center gap-3 text-sm"><button class="rounded border px-3 py-2" :disabled="loading||page<=1" @click="move(-1)">Previous</button><span>Page {{ page }} · {{ data.summary.total }} attempts</span><button class="rounded border px-3 py-2" :disabled="loading||page*50>=data.summary.total" @click="move(1)">Next</button><button class="rounded border px-3 py-2" :disabled="!data.rows.length" @click="exportPage">Export this page</button></div>
    </template>
  </section>
</template>
<style scoped>
td,th{padding:.75rem;border-bottom:1px solid #e5e7eb;vertical-align:top}
</style>
