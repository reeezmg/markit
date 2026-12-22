<script setup lang="ts">
import { financePageActions } from "../utils/finance-permissions";
import { useErpAccess } from "~/apps/erp/features/erp/shared/composables/useErpAccess";
definePageMeta({ auth: true });
const scope = useCompanyScope('form');
const route = useRoute();
if (typeof route.query.entryCompany === 'string') await scope.selectOwner(route.query.entryCompany);
const access = await useErpAccess(scope);
const allowed = computed(() => access.configured('finance')
    ? (financePageActions(route.path)?.every(action => access(action)) ?? false)
    : ['admin', 'manager', 'accountant'].includes(scope.auth.session.value?.role || ''));
</script>
<template>
  <UDashboardPage>
    <UDashboardPanel grow>
      <ErpPageNavbar title="Account" />
      <div v-if="allowed" class="flex flex-col min-h-0 flex-1 overflow-auto">
        <CompanyFormField v-if="route.path !== '/accountant/settings'" toolbar />
        <main class="flex-1 min-w-0 p-4 sm:p-6 overflow-auto">
          <NuxtPage :key="`${scope.companyId.value}:${route.fullPath}`" />
        </main>
      </div>
      <p v-else class="p-6">Finance access is required to open this page.</p>
    </UDashboardPanel>
  </UDashboardPage>
</template>
