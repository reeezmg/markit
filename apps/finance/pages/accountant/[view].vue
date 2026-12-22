<script setup lang="ts">
import { accountantSections } from '~/apps/finance/utils/accountant-navigation';
import ManagementPage from '~/apps/finance/features/accountant/[view]/components/AccountantManagementPage.vue';
import YearEndPage from '~/apps/finance/features/accountant/[view]/components/AccountantYearEndPage.vue';
const route = useRoute();
const view = computed(() => String(route.params.view));
if (view.value === 'investors') await navigateTo({path:'/investments/investors',query:route.query}, {replace:true});
else if (!accountantSections.some(section => section.links.some(([path]) => path === view.value))) {
  throw createError({ statusCode: 404, statusMessage: 'Accountant page not found' });
}
</script>
<template>
  <AccountantChartOfAccountsPage v-if="view === 'chart-of-accounts'" />
  <AccountantManualJournalsPage v-else-if="view === 'manual-journals'" />
  <AccountantMoneyPage v-else-if="view === 'money'" />
  <AccountantEcommercePage v-else-if="view === 'ecommerce'" />
  <AccountantAccountTransfersPage v-else-if="view === 'account-transfers'" />
  <AccountantAccountTransactionsPage v-else-if="view === 'account-transactions'" />
  <AccountantDirectory v-else-if="['contacts', 'projects'].includes(view)" :kind="view" />
  <YearEndPage v-else-if="view === 'year-end-closing'" />
  <ManagementPage v-else />
</template>
