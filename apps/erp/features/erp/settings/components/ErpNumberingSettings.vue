<script setup lang="ts">
const props = defineProps<{ canEditPrefixes: boolean; canEditCustomerProductNumbering: boolean }>()
const settingsCompany = await useSettingsCompany();
const $fetch = settingsCompany.fetch;
const afterSales = useAfterSalesFeature(settingsCompany.scope.companyId, $fetch);
const { updatePrefixes } = settingsCompany;
import { useUpdateCompany } from '~/lib/hooks/company';
import SettingsCustomerProductNumbering from '~/features/settings/shared/components/SettingsCustomerProductNumbering.vue';

const UpdateCompany = useUpdateCompany({ optimisticUpdate: true });
const useAuth = () => settingsCompany.auth;
const toast = useToast();

// ── Prefixes ──
const billPrefix = ref(useAuth().session.value?.billPrefix ?? '');
const expensePrefix = ref(useAuth().session.value?.expensePrefix ?? 'EXP');
const distributorPrefix = ref(useAuth().session.value?.distributorPrefix ?? 'DIST');
const distributorPaymentPrefix = ref(useAuth().session.value?.distributorPaymentPrefix ?? 'DP');
const distributorCreditPrefix = ref(useAuth().session.value?.distributorCreditPrefix ?? 'DC');
const clientPrefix = ref(useAuth().session.value?.clientPrefix ?? 'CL');
const userPrefix = ref(useAuth().session.value?.userPrefix ?? '');
const accountPrefix = ref(useAuth().session.value?.accountPrefix ?? 'ACC');
const isUpdatingPrefixes = ref(false);

const isPrefixChanged = computed(() =>
  billPrefix.value !== (useAuth().session.value?.billPrefix ?? '') ||
  expensePrefix.value !== (useAuth().session.value?.expensePrefix ?? 'EXP') ||
  distributorPrefix.value !== (useAuth().session.value?.distributorPrefix ?? 'DIST') ||
  distributorPaymentPrefix.value !== (useAuth().session.value?.distributorPaymentPrefix ?? 'DP') ||
  distributorCreditPrefix.value !== (useAuth().session.value?.distributorCreditPrefix ?? 'DC') ||
  clientPrefix.value !== (useAuth().session.value?.clientPrefix ?? 'CL') ||
  userPrefix.value !== (useAuth().session.value?.userPrefix ?? '') ||
  accountPrefix.value !== (useAuth().session.value?.accountPrefix ?? 'ACC')
);

const prefixItems = computed(() => [
  { key: 'bill', label: 'Bill', model: billPrefix, example: billPrefix.value ? `${billPrefix.value}-00001` : '1' },
  { key: 'expense', label: 'Expense', model: expensePrefix, example: expensePrefix.value ? `${expensePrefix.value}-00001` : '1' },
  { key: 'distributor', label: 'Distributor', model: distributorPrefix, example: distributorPrefix.value ? `${distributorPrefix.value}-00001` : '1' },
  { key: 'distributorPayment', label: 'Distributor Payment', model: distributorPaymentPrefix, example: distributorPaymentPrefix.value ? `${distributorPaymentPrefix.value}-00001` : '1' },
  { key: 'distributorCredit', label: 'Distributor Credit', model: distributorCreditPrefix, example: distributorCreditPrefix.value ? `${distributorCreditPrefix.value}-00001` : '1' },
  { key: 'client', label: 'Client', model: clientPrefix, example: clientPrefix.value ? `${clientPrefix.value}-00001` : '1' },
  { key: 'user', label: 'User', model: userPrefix, example: userPrefix.value ? `${userPrefix.value}-00001` : '1' },
  { key: 'account', label: 'Account', model: accountPrefix, example: accountPrefix.value ? `${accountPrefix.value}-00001` : '1' },
]);

const onPrefixSave = async () => {
  if (!props.canEditPrefixes || isUpdatingPrefixes.value) return;
  isUpdatingPrefixes.value = true;
  try {
    if (!navigator.onLine) {
      throw createError({ statusCode: 0, statusMessage: 'No internet connection' });
    }
    const companyId = useAuth().session.value?.companyId;
    const prefixData = {
      billPrefix: billPrefix.value,
      expensePrefix: expensePrefix.value,
      distributorPrefix: distributorPrefix.value,
      distributorPaymentPrefix: distributorPaymentPrefix.value,
      distributorCreditPrefix: distributorCreditPrefix.value,
      clientPrefix: clientPrefix.value,
      userPrefix: userPrefix.value,
      accountPrefix: accountPrefix.value,
    };

    await UpdateCompany.mutateAsync({
      where: { id: companyId },
      data: prefixData,
    });

    await updatePrefixes(prefixData);
    toast.add({ title: 'Prefixes updated', icon: 'i-heroicons-check-circle' });
  } catch (error) {
    toast.add({ title: 'Error updating prefixes', description: error.statusMessage, color: 'red', icon: 'i-heroicons-x-circle' });
  } finally {
    isUpdatingPrefixes.value = false;
  }
};
</script>

<template>
  <UDashboardPanelContent class="pb-24">

    <!-- ========== NUMBER PREFIXES ========== -->
    <div v-if="canEditPrefixes" class="mb-8 pb-8 border-b-2 border-gray-300 dark:border-gray-600">
      <h2 class="text-lg font-semibold text-gray-900 dark:text-white">Number Prefixes</h2>
      <p class="text-sm text-gray-500 dark:text-gray-400 mb-4">Set a prefix for each document type. Leave empty for plain numbers. The prefix will appear before the number (e.g. INV-000001).</p>

      <div class="space-y-4">
        <div
          v-for="item in prefixItems"
          :key="item.key"
          class="grid grid-cols-2 gap-4 items-center"
        >
          <UFormGroup
            :name="item.key + 'Prefix'"
            :label="item.label + ' Prefix'"
            :ui="{ container: '' }"
          >
            <UInput
              :model-value="item.model.value"
              @update:model-value="item.model.value = $event"
              type="text"
              size="md"
              :placeholder="`e.g. ${item.label.substring(0, 3).toUpperCase()}`"
            />
          </UFormGroup>
          <div class="text-sm text-gray-500 dark:text-gray-400 pt-5">
            Preview: <span class="font-mono font-medium text-gray-700 dark:text-gray-300">{{ item.example }}</span>
          </div>
        </div>
      </div>

      <div class="my-4 grid grid-cols-2 gap-2">
        <div></div>
        <div>
          <UButton
            label="Save Prefixes"
            size="md"
            :loading="isUpdatingPrefixes"
            :disabled="!isPrefixChanged"
            @click="onPrefixSave"
          />
        </div>
      </div>
    </div>

    <SettingsCustomerProductNumbering v-if="canEditCustomerProductNumbering && afterSales.enabled.value" />

    <UCard class="mb-8">
      <template #header><h2 class="text-lg font-semibold">Financial year closing</h2></template>
      <p class="mb-4 text-sm text-gray-500">Review the accounts, approve the statements and lock a financial year in Finance. Bill numbering continues without a reset; issued bill numbers are preserved.</p>
      <UButton :to="{ path: '/accountant/year-end-closing', query: { entryCompany: settingsCompany.scope.companyId.value } }" icon="i-heroicons-calendar-days">Open year-end closing</UButton>
    </UCard>

  </UDashboardPanelContent>
</template>
