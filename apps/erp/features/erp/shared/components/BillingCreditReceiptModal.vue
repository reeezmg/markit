<script setup lang="ts">
import { receiptStatus } from '~/apps/erp/features/erp/billing/shared/utils/bill-credit'
import { billingErrorMessage } from '~/apps/erp/features/erp/billing/shared/utils/billing-error'

type ReceiptAction = 'send' | 'print' | 'download'

const props = withDefaults(defineProps<{
  modelValue: boolean
  bill: any
  mode?: 'collect' | 'reverse'
  offerReceiptActions?: boolean
  canSend?: boolean
}>(), {mode:'collect'})
const emit = defineEmits(['update:modelValue','saved'])
const open = computed({get:()=>props.modelValue,set:(v)=>emit('update:modelValue',v)})
const state = ref<any>(null), error = ref(''), loading = ref(false), saving = ref(false)
const collectionSaved = ref(false)
const receiptAction = ref<ReceiptAction | null>(null)
const receiptError = ref('')
const toast = useToast()
const { printBill } = usePrint()
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const amount = ref<number|string>(0), date = ref(today()), method = ref('Cash'), accountId = ref(''), reference = ref('')
const reversal = ref<any>(null), reversalId = ref('')
const reversalDate = ref(''), reversalError = ref('')
const key = () => `bill-credit-receipt:${props.bill?.companyId}:${props.bill?.id}`
const accounts = computed(()=> (state.value?.accounts || []).filter((a:any)=>a.type === (method.value === 'Cash' ? 'CASH' : 'BANK')).map((a:any)=>({label:a.name,value:a.id})))
watch(method,()=>{if (!accounts.value.some((a:any)=>a.value===accountId.value)) accountId.value=accounts.value[0]?.value || ''})
let version = 0
async function load() {
  const request = ++version
  state.value=null;error.value='';loading.value=true
  try {
    const response = await $fetch<any>('/api/billSale/receipts',{headers:{'x-company-id':props.bill.companyId},query:{billId:props.bill.id}})
    if(request===version) state.value=response
  } catch(e:any) {if(request===version) error.value=e.data?.statusMessage || e.message}
  finally {if(request===version) loading.value=false}
}
watch(()=>[props.modelValue,props.bill?.id,props.bill?.companyId],async()=>{
  if(!props.modelValue || !props.bill?.id) {++version;return}
  collectionSaved.value=false
  receiptError.value=''
  reversal.value=null;date.value=today();method.value='Cash';reference.value='';accountId.value=''
  await load()
  amount.value=state.value?.outstanding || 0
  accountId.value=accounts.value[0]?.value || ''
  try {
    const draft=JSON.parse(localStorage.getItem(key()) || 'null')
    if(draft) {amount.value=draft.amount;date.value=draft.paymentDate;method.value=draft.paymentMethod;accountId.value=draft.accountId;reference.value=draft.reference}
  } catch { /* The current outstanding remains available if the local draft is invalid. */ }
},{immediate:true})
async function save() {
  if(saving.value || collectionSaved.value)return
  saving.value=true;error.value=''
  try {
    const payload={billId:props.bill.id,companyId:props.bill.companyId,amount:amount.value,paymentDate:date.value,paymentMethod:method.value,accountId:accountId.value,reference:reference.value}
    const previous=JSON.parse(localStorage.getItem(key()) || 'null')
    const fingerprint=JSON.stringify(payload)
    const requestId=previous?.fingerprint===fingerprint ? previous.requestId : crypto.randomUUID()
    localStorage.setItem(key(),JSON.stringify({...payload,fingerprint,requestId}))
    await $fetch('/api/billSale/receipts',{method:'POST',headers:{'x-company-id':props.bill.companyId},body:{...payload,requestId}})
    collectionSaved.value=!!props.offerReceiptActions
    localStorage.removeItem(key())
    emit('saved')
    if (!collectionSaved.value) {
      await load()
      amount.value = state.value?.outstanding || 0
    }
  }catch(e:any){error.value=e.data?.statusMessage || e.message}
  finally{saving.value=false}
}

async function useCollectedBill(action: ReceiptAction) {
  if (receiptAction.value || !collectionSaved.value || (action === 'send' && !props.canSend)) return
  const { id, companyId } = props.bill
  receiptAction.value = action
  receiptError.value = ''
  try {
    const receipt = await $fetch<any>('/api/billSale/receipt', {
      query: { id },
      headers: { 'x-company-id': companyId, 'x-company-filter': companyId },
    })
    if (action === 'print') {
      await printBill(receipt)
    } else if (action === 'download') {
      const { generateThermalReceiptPDF } = await import('~/utils/thermal-receipt.client')
      await generateThermalReceiptPDF(receipt, `${receipt.invoiceCode || 'Receipt-' + receipt.invoiceNumber}.pdf`)
    } else {
      if (!receipt.canShareReceipt) throw new Error('Your ERP access does not allow sending this bill.')
      const { sendReceiptPDF } = await import('~/utils/share-receipt.client')
      const result = await sendReceiptPDF(receipt, id, receipt.clientPhone ? undefined : receipt.accountContact)
      toast.add({
        title: result.trackingWarning ? 'Bill sent. Sending history could not be updated.' : 'Bill sent',
        color: result.trackingWarning ? 'orange' : 'green',
      })
    }
    open.value = false
  } catch (error) {
    receiptError.value = billingErrorMessage(error)
  } finally {
    receiptAction.value = null
  }
}

function beginReversal(payment: any) {
  reversal.value = payment
  reversalId.value = crypto.randomUUID()
  reversalDate.value = today()
  reversalError.value = ''
}
async function reverse() {
  if (saving.value || !reversal.value || !reversalDate.value) return
  saving.value = true
  reversalError.value = ''
  try {
    await $fetch('/api/billSale/reverseReceipt',{method:'POST',headers:{'x-company-id':props.bill.companyId},body:{billId:props.bill.id,companyId:props.bill.companyId,receiptId:reversal.value.id,paymentDate:reversalDate.value,requestId:reversalId.value}})
    reversal.value=null;emit('saved');await load();amount.value=state.value?.outstanding || 0
  }catch(e:any){reversalError.value=e.data?.statusMessage || e.message}
  finally{saving.value=false}
}
</script>

<template>
  <UModal v-model="open" :prevent-close="saving || collectionSaved">
    <UCard>
      <template #header><div class="font-semibold">Invoice payments · {{ bill?.invoiceCode || state?.invoiceNumber || bill?.invoiceNumber }}</div></template>
      <div v-if="collectionSaved" class="space-y-3">
        <p role="status" class="font-semibold">Collection recorded</p>
        <p class="text-sm text-gray-500 dark:text-gray-400">Choose what to do with the updated bill.</p>
        <UAlert v-if="receiptError" color="red" :description="receiptError" title="Bill action failed" />
      </div>
      <div v-else class="space-y-4">
        <p v-if="loading">Loading payments…</p>
        <UAlert v-if="error" color="red" :description="error" title="Payment could not be completed" />
        <template v-if="state">
          <p class="font-semibold">Outstanding: {{ state.outstanding.toFixed(2) }}</p>
          <p class="text-sm text-gray-500">Payments use their own date. The original invoice and sales date stay unchanged.</p>
          <p v-if="mode === 'reverse' && !state.payments.some((p:any) => p.status === receiptStatus)" class="text-sm text-gray-500">No active collections to remove.</p>
          <fieldset v-if="mode === 'collect' && state.canCollect && state.outstanding > 0" :disabled="!!reversal" class="min-w-0 space-y-3">
            <UFormGroup label="Amount received"><UInput v-model="amount" type="number" min="0.01" step="0.01" :max="state.outstanding" :disabled="saving" /></UFormGroup>
            <UFormGroup label="Payment date"><UInput v-model="date" type="date" :max="today()" :disabled="saving" /></UFormGroup>
            <UFormGroup label="Payment method"><USelect v-model="method" :options="['Cash','UPI','Card','Bank','Cheque']" :disabled="saving" /></UFormGroup>
            <UFormGroup label="Receiving account"><USelect v-model="accountId" :options="accounts" :disabled="saving" /></UFormGroup>
            <UFormGroup label="Reference (optional)"><UInput v-model="reference" maxlength="100" :disabled="saving" /></UFormGroup>
            <UButton :loading="saving && !reversal" :disabled="loading || !accountId || !!reversal" label="Record payment" @click="save" />
          </fieldset>
          <div v-for="p in state.payments" :key="p.id" class="border-t pt-3 text-sm">
            <div class="flex items-center justify-between gap-3">
              <div>{{ new Date(p.payment_date).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}) }} · {{ p.payment_mode }} · {{ Number(p.amount).toFixed(2) }}<br><span class="text-gray-500">{{ p.payment_reference }} {{ p.status !== receiptStatus ? (p.journal_deleted_at ? ' · Removed' : ' · Reversed') : '' }}</span></div>
              <NuxtLink v-if="p.status === receiptStatus && p.payment_mode === 'Retainer'" :to="{path:'/erp/retainer-invoices',query:{entryCompany:bill.companyId}}" class="text-primary-600">Manage advance</NuxtLink>
              <UButton v-else-if="state.canReverse && p.status === receiptStatus && reversal?.id !== p.id" color="red" variant="ghost" label="Remove" :disabled="saving" @click="beginReversal(p)" />
            </div>
            <div v-if="reversal?.id === p.id" class="mt-3 space-y-3 rounded-md bg-red-50 p-3 dark:bg-red-950/40">
              <p>Remove this {{ Number(p.amount).toFixed(2) }} payment received by {{ p.payment_mode }}? This withdraws its original posting and reopens the amount due.</p>
              <UAlert v-if="reversalError" color="red" :description="reversalError" title="Payment could not be removed" />
              <UFormGroup label="Correction date">
                <UInput v-model="reversalDate" type="date" :max="today()" :disabled="saving" autofocus />
              </UFormGroup>
              <div class="flex flex-wrap gap-2">
                <UButton color="red" label="Confirm removal" :loading="saving" :disabled="!reversalDate" @click="reverse" />
                <UButton color="white" label="Cancel" :disabled="saving" @click="reversal=null" />
              </div>
            </div>
          </div>
        </template>
      </div>
      <template #footer>
        <div v-if="collectionSaved" class="flex flex-wrap gap-2">
          <UButton label="Send" icon="i-heroicons-paper-airplane" :loading="receiptAction === 'send'" :disabled="!canSend || !!receiptAction" @click="useCollectedBill('send')" />
          <UButton color="white" label="Print" icon="i-heroicons-printer" :loading="receiptAction === 'print'" :disabled="!!receiptAction" @click="useCollectedBill('print')" />
          <UButton color="white" label="Download" icon="i-heroicons-arrow-down-tray" :loading="receiptAction === 'download'" :disabled="!!receiptAction" @click="useCollectedBill('download')" />
          <UButton color="gray" variant="ghost" label="None" :disabled="!!receiptAction" @click="open=false" />
        </div>
        <UButton v-else color="white" label="Close" :disabled="saving" @click="open=false" />
      </template>
    </UCard>
  </UModal>
</template>
