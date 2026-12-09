<script setup lang="ts">
import { distributorPurchaseTransactions } from '~/apps/erp/features/distributor/shared/utils/distributor-purchase-transactions';
const companyScope = useCompanyScope('table');
const $fetch = companyScope.fetch;

import { useFindManyDistributorCompany, useDeleteDistributorCompany } from '~/lib/company-hooks/distributor-company';
import { useCreateDistributorCredit, useUpdateDistributorCredit, useDeleteDistributorCredit } from '~/lib/company-hooks/distributor-credit';
import type { Prisma } from '@prisma/client';
import QrcodeVue from 'qrcode.vue'
const toast = useToast();
const emit = defineEmits(['modal-open','edit']);
const CreateDistributorCredit = useCreateDistributorCredit();
const UpdateDistributorCredit = useUpdateDistributorCredit();
const DeleteDistributorCredit = useDeleteDistributorCredit();

const DeleteDistributorCompany = useDeleteDistributorCompany()
const useAuth = () => companyScope.auth;
const { forOwner } = useOrganizationActions();
const isSaving = ref(false)
const router = useRouter();
const sort = useLocalStorage('dist:credit-page:sort', { column: 'distributor.name', direction: 'asc' as const });
const page = useLocalStorage('dist:credit-page:page', 1);
const pageCount = useLocalStorage('dist:credit-page:pageCount', '10');
const isOpenPay = ref(false)
const isOpenCredit = ref(false)
const distributorId = ref<string | null>(null)
const companyId = ref<string | null>(null)
const expand = ref({ openedRows: [], row: null });

const form = ref({
  amount: 0,
  remarks: '',
  paymentType:'',
  billNo:'',
  type:'',
  date: new Date().toISOString().split('T')[0], // yyyy-mm-dd

})

const columns = [
  { key: 'distributor.name', label: 'Distributor', sortable: true },
  { key: 'purchaseorders.length', label: 'Orders', sortable: true },
  { key: 'totalAmount', label: 'Total', sortable: true },
  { key: 'paidAmount', label: 'Paid', sortable: true },
  { key: 'totalDue', label: 'Due', sortable: true },
  {
        key: 'actions',
        label: 'Actions',
    },

];

const PaymentColumns = [
   
    { key: 'createdAt', label: 'Date' },
    { key: 'type', label: 'Type' },
    { key: 'amount', label: 'Amount' },
    { key: 'remarks', label: 'Remarks' },
    { key: 'paymentType', label: 'PayType/BillNO' },
    {
        key: 'actions',
        label: 'Actions',
    },
];


const action = (row:any) => [

    [
    {
            label: 'Pay',
            icon: 'i-heroicons-banknotes-20-solid',
            click: () => handleOpenPayForm(row),
        },
    {
            label: 'Add Credit',
            icon: 'i-heroicons-banknotes-20-solid',
            click: () => handleOpenCreditForm(row),
        },
    ] , 
    [
        {
            label: 'Edit',
            icon: 'i-heroicons-pencil-square-20-solid',
            click: () => emit('edit', { ...row.distributor, companyId: row.companyId }),
        },
    
        {
            label: 'Delete',
            icon: 'i-heroicons-trash-20-solid',
            click: () => deleteDistributor(row.distributor.id),
        },
    ],
    
];

const subaction = (row:any) => row.type === 'PURCHASE'
  ? [[{ label: 'Edit purchase', icon: 'i-heroicons-pencil-square-20-solid', click: () => router.push(`/products/purchase?poId=${row.purchaseOrderId}&isEdit=true`) }]]
  : [

    [
        {
            label: 'Edit',
            icon: 'i-heroicons-pencil-square-20-solid',
            click: () => formEdit(row),
        },
    
        {
            label: 'Delete',
            icon: 'i-heroicons-trash-20-solid',
            click: () => formDelete(row),
        },
    ],
    
];


const deleteDistributor = async(id:string) => {
   const res = await DeleteDistributorCompany.mutateAsync({
          where:{
            distributorId_companyId: {
              distributorId:id,
              companyId:useAuth().session.value?.companyId as string,
            },
          },
        }
)};

const formEdit = async(row:any) => {
  await companyScope.beginForm({ model: row.type === 'CREDIT' ? 'DistributorCredit' : 'DistributorPayment', id: row.id, companyId: row.companyId || companyId.value || companyScope.companyId.value });
  form.value = {...row, date: new Date(row.createdAt).toISOString().split('T')[0]} as any;
  if(form.value.type === 'CREDIT'){
    if(form.value.purchaseOrderId){
      router.push(`/products/purchase?poId=${form.value.purchaseOrderId}&isEdit=true`)
    }else{
        isOpenCredit.value = true
    }

    
  }else{
    isOpenPay.value = true
  }
 
}

const formDelete = async(row:any) => {
  if(row.type === 'CREDIT'){
  const res = await DeleteDistributorCredit.mutateAsync({
          where:{
            id:row.id
          },
        })
      }else{
        await $fetch(`/api/distributor/payments/${row.id}`, { method: 'DELETE' })
      }
}

const queryArgs = computed<Prisma.DistributorCompanyFindManyArgs>(() => {
  return {
    where: {
      companyId: useAuth().session.value?.companyId,
    },
    select: {
      distributorId: true,
      companyId: true,
      distributor: {
        select: {
          id: true,
          name: true,
          accHolderName:true,
          ifsc:true,
          accountNo:true,
          bankName:true,
          upiId:true,
          gstin:true,
          address:{
            select:{
              street:true,
              locality:true,
              city:true,
              state:true,
              pincode:true
            }
          }
        }
      },
      distributorCredits: {
      select: {
        createdAt:true,
        id:true,
        amount:true,
        remarks:true,
        billNo:true,
        purchaseOrderId:true
      }
    },
      purchaseOrders: { select: { id:true,createdAt:true,totalAmount:true,purchaseOrderNo:true,billNo:true } },

      distributorPayments:{
        select:{
          createdAt:true,
            id:true,
            amount:true,
            remarks:true,
            paymentType:true,
            purchaseOrderId:true
        }
      }
    },
    orderBy: 
      sort.value.column === 'distributor.name'
        ? { distributor: { name: sort.value.direction } }
        : { [sort.value.column]: sort.value.direction },

    skip: (page.value - 1) * parseInt(pageCount.value),
    take: parseInt(pageCount.value),
  };
});


const { data, isLoading, error, refetch } = useFindManyDistributorCompany(queryArgs);

onMounted(() => {
  refetch();
});

const distributors = computed(() => {
  return data.value?.map(distributor => {
    const credits = (distributor.distributorCredits || []).filter(c => !c.purchaseOrderId).map(c => ({
      ...c,
      createdAt: new Date(c.createdAt),
      type: 'CREDIT',
      paymentType:c.billNo,
      class: 'bg-red-500/50 dark:bg-red-400/50'

    }));

    const payments = (distributor.distributorPayments || []).map(p => ({
      ...p,
      createdAt: new Date(p.createdAt),
      type: 'PAYMENT',
      paymentType:p.paymentType,
       class: 'bg-green-500/50 dark:bg-green-400/50'
    }));

    const purchases = distributorPurchaseTransactions(distributor.purchaseOrders || []);
    const transactions = [...purchases, ...credits, ...payments].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
    );

    const totalAmount = [...purchases, ...credits].reduce((sum, c) => sum + (c.amount || 0), 0);
    const paidAmount = payments.reduce((sum, p) => sum + (p.amount || 0), 0);

    return {
      ...distributor,
      totalAmount,
      paidAmount,
      transactions
    };
  });
});


watch(distributors, (newVal) => {
  if (newVal) {
    console.log(newVal)
  }
});

 
const  pageTotal = computed(() => distributors.value?.length) ;
const pageFrom = computed(() => (page.value - 1) * parseInt(pageCount.value) + 1);
const pageTo = computed(() =>
    Math.min(page.value * parseInt(pageCount.value), pageTotal.value || 0),
);

const resetForm = () => {
  form.value = {
    amount: 0,
    remarks: '',
    paymentType: '',
    billNo: '',
    date: new Date().toISOString().split('T')[0],
  };
};

const showToast = (title: string, color: string, description?: string) => {
  toast.add({
    title,
    color,
    description,
  });
};

const handlePay = async () => {
  isSaving.value = true;

  try {
    if (!form.value.amount) {
      showToast('Please enter Amount', 'red');
      return;
    }

       const createdAtDate = form.value.date
      ? new Date(form.value.date)
      : new Date()

  
    if (form.value.id) {
      /* ---------------- UPDATE ---------------- */

      await $fetch(`/api/distributor/payments/${form.value.id}`, {
        method: 'PUT',
        body: {
          amount: form.value.amount,
          remarks: form.value.remarks,
          paymentType: form.value.paymentType,
          createdAt: form.value.date ? new Date(form.value.date) : new Date(),
        },
      });

      showToast('Payment edited successfully', 'green');
    } else {
      /* ---------------- CREATE ---------------- */

      // Atomically get next payment number
      const { number: paymentNo } = await $fetch('/api/counter/increment', {
        method: 'POST',
        body: { entity: 'distributorPayment' },
      });

      await $fetch('/api/distributor/payments', {
        method: 'POST',
        body: {
          paymentNo,
          amount: form.value.amount,
          remarks: form.value.remarks,
          paymentType: form.value.paymentType,
          createdAt: form.value.date ? new Date(form.value.date) : new Date(),
          distributorId: distributorId.value,
        },
      });

      showToast('Payment added successfully', 'green');
    }

    isOpenPay.value = false;
    resetForm();
  } catch (err: any) {
    showToast('Error', 'red', err.message);
  } finally {
    isSaving.value = false;
  }
};



const handleAddCredit = async () => {
  isSaving.value = true;

  try {
    if (!form.value.amount) {
      showToast('Please enter Amount', 'red');
      return;
    }

    if (form.value.id) {
      await UpdateDistributorCredit.mutateAsync({
        where: { id: form.value.id },
        data: {
          createdAt: form.value.date ? new Date(form.value.date) : new Date(),
          amount: form.value.amount,
          remarks: form.value.remarks,
          billNo: form.value.billNo,
        },
        select: { id: true }
      });

      showToast('Credit edited successfully', 'green');
    } else {
      // Atomically get next credit number
      const { number: creditNo } = await $fetch('/api/counter/increment', {
        method: 'POST',
        body: { entity: 'distributorCredit' },
      });

      await CreateDistributorCredit.mutateAsync({
        data: {
          creditNo,
          createdAt: form.value.date ? new Date(form.value.date) : new Date(),
          amount: form.value.amount,
          remarks: form.value.remarks,
          billNo: form.value.billNo,
          distributorCompany: {
            connect: {
              distributorId_companyId: {
                distributorId: distributorId.value,
                companyId: companyScope.companyId.value,
              }
            }
          }
        },
        select: { id: true }
      });

      showToast('Credit added successfully', 'green');
    }

    isOpenCredit.value = false;
    resetForm();
  } catch (err) {
    showToast('Error', 'red', err.message);
  } finally {
    isSaving.value = false;
  }
};


const upiLink = computed(() => {
  const distributor = distributors.value?.find(d => d.distributorId === distributorId.value);
  if (!distributor|| !distributor.distributor.upiId || !form.value.amount || form.value.paymentType !== 'UPI') return '';

  const upiId = distributor.distributor.upiId;
  const name = encodeURIComponent(distributor.distributor.name || '');
  const amount = form.value.amount.toFixed(2);
  const remarks = encodeURIComponent(form.value.remarks || 'Payment');

  return `upi://pay?pa=${upiId}&pn=${name}&am=${amount}&cu=INR&tn=${remarks}`;
});

const selectedDistributor = computed(() => {
  return distributors.value?.find(d => d.distributorId === distributorId.value);
});


const handleOpenPayForm = async (row: any) => {
  resetForm();
  await companyScope.beginForm();
  isOpenPay.value = true;
  distributorId.value = row.distributorId;
  companyId.value = row.companyId;
};
const handleOpenCreditForm = async (row: any) => {
  resetForm();
  await companyScope.beginForm();
  isOpenCredit.value = true;
  distributorId.value = row.distributorId;
  companyId.value = row.companyId;
};




watch(companyScope.readIds, () => { page.value = 1; });
</script>

<template>
  <div class="p-6 space-y-6">
    <UCard
            class="w-full"
            :ui="{
                base: '',

                divide: 'divide-y divide-gray-200 dark:divide-gray-700',
                header: { padding: 'px-4 py-5' },
                body: {
                    padding: '',
                    base: 'divide-y divide-gray-200 dark:divide-gray-700',
                },
                footer: { padding: 'p-4' },
            }"
        >
        <template #header>
                <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 w-full">
                    <div class="flex flex-row">
                  <CompanyTableFilter />
    
                    </div>
                    <UButton color="primary" @click=" emit('modal-open')" block class="w-full sm:w-40">
                        Add Distributor
                    </UButton>
                </div>
            </template>

            <template #default="{ row }">
                <UTable
                    v-model:expand="expand"
                    v-model:sort="sort"
                    :rows="distributors"
                    :columns="columns"
                    :loading="isLoading"
                    sort-mode="manual"
                    :multiple-expand="false"
                >

                    <template #actions-data="{ row }">
                    <UDropdown :items="forOwner(action(row), row.companyId)">
                        <UButton
                        color="gray"
                        variant="ghost"
                        icon="i-heroicons-ellipsis-horizontal-20-solid"
                        />
                    </UDropdown>
                    </template>

                    <template #totalDue-data="{ row }">
                    <span :class="(row.totalAmount - row.paidAmount) > 0 ? 'text-red-600' : (row.totalAmount - row.paidAmount) < 0 ? 'text-green-600' : ''">
                      {{ row.totalAmount - row.paidAmount }}
                    </span>
                    </template>

                    <template #expand="{ row }">
                      <UTable 
                        :rows="row.transactions"
                        :columns="PaymentColumns"
                      >
                        <template #createdAt-data="{ row }">
                          {{ new Date(row.createdAt).toLocaleString() }}
                        </template>

                        <template #actions-data="{ row }">
                    <UDropdown :items="forOwner(subaction(row), row.companyId || companyId)">
                        <UButton
                        color="gray"
                        variant="ghost"
                        icon="i-heroicons-ellipsis-horizontal-20-solid"
                        />
                    </UDropdown>
                    </template>
                      </UTable>
                    </template>


                </UTable>
                </template>


            <template #footer>
                <div class="flex flex-wrap justify-between items-center">
                    <div>
                        <span class="text-sm leading-5 hidden sm:block">
                            Showing
                            <span class="font-medium">{{ pageFrom }}</span>
                            to
                            <span class="font-medium">{{ pageTo }}</span>
                            of
                            <span class="font-medium">{{ pageTotal }}</span>
                            results
                        </span>
                    </div>

                    <UPagination
                        v-model="page"
                        :page-count="parseInt(pageCount)"
                        :total="pageTotal"
                        :ui="{
                            wrapper: 'flex items-center gap-1',
                            rounded:
                                '!rounded-full min-w-[32px] justify-center',
                            default: {
                                activeButton: {
                                    variant: 'outline',
                                },
                            },
                        }"
                    />
                </div>
            </template>
     
    </UCard>

    <div v-if="error" class="text-red-500">Failed to load data: {{ error.message }}</div>
  </div>
  <UModal v-model="isOpenPay">
  <UCard>
    <div class="p-4 space-y-4">
      
          <!-- PAYMENT DATE -->
          <CompanyFormField @transferred="isOpenPay = false" />
          <CompanySupplierField v-if="!form.id" v-model="distributorId" />
          <UFormGroup label="Payment Date">
            <UInput
              type="date"
              v-model="form.date"
            />
          </UFormGroup>

        <!-- Amount -->
        <UFormGroup label="Amount" name="amount" required>
          <UInput v-model.number="form.amount" type="number" placeholder="Enter amount" />
        </UFormGroup>

        <!-- Remarks -->
        <UFormGroup label="Payment Type" name="paymentType">
            <USelect
                v-model="form.paymentType"
                :options="[
                    { label: 'Cash', value: 'CASH' },
                    { label: 'Bank', value: 'BANK' },
                    { label: 'UPI', value: 'UPI' },
                    { label: 'Card', value: 'CARD' },
                    { label: 'Cheque', value: 'CHEQUE' },
                ]"
                option-attribute="label"
                value-attribute="value"
                placeholder="Payment Type"
                />
        </UFormGroup>

         <UFormGroup label="Remarks" name="remarks">
          <UInput v-model="form.remarks" placeholder="Optional remarks" />
        </UFormGroup>


        <!-- Submit -->
        <div class="pt-4">
          <UButton color="primary" :loading="isSaving" @click="handlePay" block>Submit</UButton>
        </div>
    </div>
  </UCard>
</UModal>


  <UModal v-model="isOpenCredit">
  <UCard>
    <div class="p-4 space-y-4">

          <CompanyFormField @transferred="isOpenCredit = false" />
          <CompanySupplierField v-if="!form.id" v-model="distributorId" />
          <UFormGroup label="Payment Date">
            <UInput
              type="date"
              v-model="form.date"
            />
          </UFormGroup>

      <UFormGroup label="BillNo" name="Billno">
          <UInput v-model="form.billNo" placeholder="BillNo" />
        </UFormGroup>
        <!-- Amount -->
        <UFormGroup label="Amount" name="amount" required>
          <UInput v-model.number="form.amount" type="number" placeholder="Enter amount" />
        </UFormGroup>

        <!-- Remarks -->
        <UFormGroup label="Remarks" name="remarks">
          <UInput v-model="form.remarks" placeholder="Optional remarks" />
        </UFormGroup>
  

        <!-- Submit -->
        <div class="pt-4">
          <UButton color="primary" :loading="isSaving" @click="handleAddCredit" block>Submit</UButton>
        </div>
    </div>
  </UCard>
</UModal>

</template>
