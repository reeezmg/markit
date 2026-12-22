<script setup lang="ts">
import { financePageActions } from "../utils/finance-permissions";
import { useErpAccess } from "~/apps/erp/features/erp/shared/composables/useErpAccess";
import { investmentPages } from '~/apps/finance/utils/investments';
definePageMeta({ auth: true });
const scope = useCompanyScope('form');
const route = useRoute();
if (typeof route.query.entryCompany === 'string')
    await scope.selectOwner(route.query.entryCompany);
const access = await useErpAccess(scope);
const allowed = computed(() => access.configured('finance')
    ? (financePageActions(route.path)?.every(action => access(action)) ?? false)
    : ['admin', 'manager', 'accountant'].includes(scope.auth.session.value?.role || ''));
const title = computed(
    () =>
        investmentPages.find(
            ([path]) => route.path === `/investments/${path}`
        )?.[1] || 'Investor account'
);
</script>
<template>
    <UDashboardPage
        ><UDashboardPanel grow>
            <ErpPageNavbar :title="`Investments · ${title}`" />
            <template v-if="allowed">
                <CompanyFormField toolbar />
                <main class="flex-1 overflow-auto p-4 sm:p-6"
                    ><NuxtPage
                        :key="`${scope.companyId.value}:${route.fullPath}`"
                /></main>
            </template>
            <p v-else class="p-6"
                >Finance access is required to open this page.</p
            >
        </UDashboardPanel></UDashboardPage
    >
</template>
