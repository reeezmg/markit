<script setup lang="ts">
const api=useAccountantApi();
const selectedAccountSession = useSelectedAccounts();
const toast=useToast();
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const options=ref<any>({accounts:[],people:[],currency:'INR'});
const editing=ref<any>(null);
const defaults=ref<Record<string,Record<string,string>>>({});
function applyDefaults(){if(editing.value)return;const saved=defaults.value[form.direction==='RECEIVE'?'receive':'pay']||{};form.moneyAccountId=moneyAccounts.value.some((a:any)=>a.value===saved.moneyAccountId)?saved.moneyAccountId:options.value.accounts.find((a:any)=>a.isPrimary&&a.accountType==='BANK')?.id||moneyAccounts.value[0]?.value||'';}
const rows=ref<any[]>([]), total=ref(0), page=ref(1), search=ref('');
const loading=ref(false), saving=ref(false), loadError=ref('');
const form=reactive({direction:'RECEIVE',date:today(),moneyAccountId:'',amount:'',reference:'',note:'',person:''});
let requestId='';let submitted='';
const moneyAccounts=computed(()=>options.value.accounts.filter((a:any)=>['CASH','BANK'].includes(a.accountType)).map((a:any)=>({label:a.name,value:a.id})));
const people=computed(()=>options.value.people.map((p:any)=>({label:`${p.name} (${({client:'Client',user:'User',distributor:'Distributor',contact:'Other contact'} as any)[p.kind]})`,value:`${p.kind}:${p.id}`})));
const columns=[{key:'date',label:'Date'},{key:'entryNumber',label:'Number'},{key:'direction',label:'Type'},{key:'details',label:'Account / person'},{key:'amount',label:'Amount'},{key:'status',label:'Status'},{key:'actions',label:'Actions'}];
const amount=(n:any,currency=options.value.currency)=>new Intl.NumberFormat('en-IN',{style:'currency',currency}).format(Number(n));
async function loadRows(){loading.value=true;loadError.value='';try{const r=await api.get('/money',{query:{page:page.value,search:search.value}});rows.value=r.data;total.value=r.total;}catch(e:any){loadError.value=e.message;}finally{loading.value=false;}}
async function load(){try{const [o,s]=await Promise.all([api.get('/money/options'),selectedAccountSession.get(api.companyId.value)]);options.value=o;defaults.value=s.defaults;applyDefaults();await loadRows();}catch(e:any){loadError.value=e.message;}}
watch(()=>form.direction,applyDefaults);
onMounted(load);
async function save(){
  if(saving.value)return;
  const [kind,id]=form.person.split(':');
  const data={direction:form.direction,date:form.date,moneyAccountId:form.moneyAccountId,amount:Number(form.amount),reference:form.reference,note:form.note,party:id?{kind,id}:null,...(editing.value?{purposeAccountId:editing.value.purposeAccountId}:{})};
  if(!data.moneyAccountId || !data.party || !(data.amount>0)){toast.add({title:'Choose a Cash or Bank account, link a person and enter a positive amount',color:'red'});return;}
  const fingerprint=JSON.stringify(data);
  if(fingerprint!==submitted || !requestId){requestId=crypto.randomUUID();submitted=fingerprint;}
  saving.value=true;
  try{const row=editing.value?await api.patch(`/money/${editing.value.id}`,{...data,requestId}):await api.post('/money',{...data,requestId});toast.add({title:`${row.entryNumber} ${editing.value?'updated':'recorded'}`,color:'green'});cancelEdit();if(page.value!==1)page.value=1;else await loadRows();}catch{}finally{saving.value=false;}
}
function edit(row:any){if(saving.value || row.imported || row.reversals.length)return;editing.value=row;Object.assign(form,{direction:row.direction,date:row.transactionDate.slice(0,10),moneyAccountId:row.moneyAccountId,amount:String(row.amount),reference:row.referenceNumber||'',note:row.note||'',person:row.partyId?`${row.partyKind}:${row.partyId}`:''});requestId='';submitted='';}
function cancelEdit(){editing.value=null;form.amount='';form.reference='';form.note='';form.person='';requestId='';submitted='';applyDefaults();}
const deleting=ref<any>(null),deleteBusy=ref(false);
async function remove(){if(!deleting.value || deleteBusy.value)return;deleteBusy.value=true;try{const id=deleting.value.id;await api.delete(`/money/${id}`);deleting.value=null;if(editing.value?.id===id)cancelEdit();await loadRows();toast.add({title:'Entry deleted',color:'green'});}catch{}finally{deleteBusy.value=false;}}
const reversing=ref<any>(null),reverseDate=ref(today()),reverseBusy=ref(false);
function askReverse(row:any){reversing.value=row;reverseDate.value=today();}
async function reverse(){if(!reversing.value || reverseBusy.value)return;reverseBusy.value=true;try{await api.post(`/money/${reversing.value.id}/reverse`,{date:reverseDate.value});reversing.value=null;await loadRows();toast.add({title:'Entry reversed',color:'green'});}catch{}finally{reverseBusy.value=false;}}
function findSearch(){page.value=1;loadRows();}
watch(page,loadRows);
</script>
<template>
 <div class="space-y-5">
  <div><h2 class="text-lg font-semibold">Receive / Pay money</h2><p class="text-sm text-gray-500">Record money received or paid. The matching accounting entry is created automatically.</p></div>
  <UCard>
   <form class="space-y-4" @submit.prevent="save">
    <p v-if="editing" class="text-sm font-medium">Editing {{ editing.entryNumber }}</p>
    <div class="flex gap-2"><UButton type="button" :disabled="saving" :variant="form.direction==='RECEIVE'?'solid':'outline'" color="green" @click="form.direction='RECEIVE'">Receive money</UButton><UButton type="button" :disabled="saving" :variant="form.direction==='PAY'?'solid':'outline'" @click="form.direction='PAY'">Pay money</UButton></div>
    <fieldset :disabled="saving" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
     <UFormGroup label="Date" required><UInput v-model="form.date" type="date" required /></UFormGroup>
     <UFormGroup :label="form.direction==='RECEIVE'?'Receive into':'Pay from'" required><USelect v-model="form.moneyAccountId" :options="moneyAccounts" placeholder="Cash or bank account" required /></UFormGroup>
     <UFormGroup :label="`Amount (${options.currency})`" required><UInput v-model="form.amount" type="number" min="0.01" step="0.01" placeholder="0.00" required /></UFormGroup>
     <UFormGroup :label="form.direction==='RECEIVE'?'Received from':'Paid to'" required><USelectMenu v-model="form.person" :options="people" value-attribute="value" option-attribute="label" searchable placeholder="Select linked person" /></UFormGroup>
     <UFormGroup label="Reference"><UInput v-model="form.reference" maxlength="100" placeholder="Receipt or payment reference" /></UFormGroup>
     <UFormGroup label="Note" class="sm:col-span-2 lg:col-span-3"><UInput v-model="form.note" maxlength="1000" placeholder="What is this payment for?" /></UFormGroup>
    </fieldset>
    <div class="flex flex-wrap gap-3 items-center justify-between"><p class="text-xs text-gray-500">This records a separate payment in the new accounts. For a bill or expense already paid, use its original page. For cash-to-bank movements, use Transfers.</p><div class="flex gap-2"><UButton v-if="editing" type="button" variant="ghost" :disabled="saving" @click="cancelEdit">Cancel edit</UButton><UButton type="submit" :loading="saving" :disabled="loading || !options.accounts.length">{{ editing?'Save changes':form.direction==='RECEIVE'?'Record receipt':'Record payment' }}</UButton></div></div>
   </form>
  </UCard>
  <UCard :ui="{body:{padding:'p-0 sm:p-0'}}">
   <form class="p-3 flex gap-2 border-b" @submit.prevent="findSearch"><UInput v-model="search" placeholder="Number, reference or note" icon="i-heroicons-magnifying-glass" /><UButton type="submit" variant="outline">Search</UButton><UButton variant="ghost" :loading="loading" @click="load">Refresh</UButton></form>
   <p v-if="loadError" class="p-3 text-red-500">{{ loadError }}</p>
   <UTable :rows="rows" :columns="columns" :loading="loading">
    <template #date-data="{row}">{{ row.transactionDate.slice(0,10) }}</template>
    <template #direction-data="{row}"><UBadge :color="row.direction==='RECEIVE'?'green':'orange'" variant="subtle">{{ row.direction==='RECEIVE'?'Received':'Paid' }}</UBadge></template>
    <template #details-data="{row}"><div>{{ row.moneyAccountName }}</div><div class="text-xs text-gray-500">{{ row.partyName }}</div><div class="text-xs text-gray-500">{{ row.referenceNumber }} {{ row.note }}</div></template>
    <template #amount-data="{row}">{{ amount(row.amount,row.currency) }}</template>
    <template #status-data="{row}">{{ row.reversals.length?'Reversed':row.status==='PUBLISHED'?'Posted':'Draft' }}</template>
    <template #actions-data="{row}"><div v-if="!row.reversals.length" class="flex gap-1"><UButton v-if="!row.imported" size="xs" variant="ghost" :disabled="saving" @click="edit(row)">Edit</UButton><UButton v-if="!row.imported" size="xs" color="red" variant="ghost" :disabled="saving" @click="deleting=row">Delete</UButton><UButton size="xs" variant="ghost" @click="askReverse(row)">Reverse</UButton></div></template>
   </UTable>
   <div class="p-3 border-t flex justify-between items-center text-xs text-gray-500"><span>{{ total }} entries</span><UPagination v-model="page" :page-count="20" :total="total" /></div>
  </UCard>
  <UModal :model-value="!!reversing" @update:model-value="value=>{if(!value && !reverseBusy)reversing=null}"><UCard><template #header>Reverse {{ reversing?.entryNumber }}</template><p class="text-sm mb-4">This creates an opposite entry and keeps the original in the audit history.</p><UFormGroup label="Reversal date"><UInput v-model="reverseDate" type="date" /></UFormGroup><template #footer><div class="flex justify-end gap-2"><UButton variant="ghost" :disabled="reverseBusy" @click="reversing=null">Cancel</UButton><UButton color="red" :loading="reverseBusy" @click="reverse">Reverse entry</UButton></div></template></UCard></UModal>
  <UModal :model-value="!!deleting" @update:model-value="value=>{if(!value && !deleteBusy)deleting=null}"><UCard><template #header>Delete {{ deleting?.entryNumber }}</template><p>This withdraws the payment and its accounting entry. The audit history is retained.</p><template #footer><div class="flex justify-end gap-2"><UButton variant="ghost" :disabled="deleteBusy" @click="deleting=null">Cancel</UButton><UButton color="red" :loading="deleteBusy" @click="remove">Delete entry</UButton></div></template></UCard></UModal>
 </div>
</template>
