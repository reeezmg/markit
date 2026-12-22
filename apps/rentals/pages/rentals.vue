<script setup lang="ts">
import { useErpAccess } from '~/apps/erp/features/erp/shared/composables/useErpAccess'
import { rentalDressesAccess, rentalPagePermissions, rentalReceiptAccess } from '../utils/rental-permissions'
// This shell uses the host's selected branch scope and remounts its workspace on change.
definePageMeta({ auth: true })
const scope = useCompanyScope('form')
const route = useRoute()
if (typeof route.query.entryCompany === 'string') await scope.selectOwner(route.query.entryCompany)
const can = await useErpAccess(scope)
const allowed = computed(() => {
  const path = route.path.replace(/\/+$/, '')
  if (path === '/rentals' || path === '/rentals/sales' || path.startsWith('/rentals/receipt/')) return rentalReceiptAccess(can)
  if (path === '/rentals/dresses') return rentalDressesAccess(can)
  if ((path === '/rentals/dresses/add' || path.startsWith('/rentals/dresses/edit/')) &&
      (!can('viewProducts') || !can('editProducts'))) return false
  return rentalPagePermissions(path)?.every(action => can(action)) === true
})
</script>

<template>
  <UDashboardPage>
    <UDashboardPanel grow>
      <ErpPageNavbar title="Rentals" />
      <template v-if="scope.companyId.value">
        <CompanyFormField toolbar />
        <RentalsWorkspace v-if="allowed" :key="scope.companyId.value" :company-id="scope.companyId.value" />
        <p v-else class="p-6">You don’t have access to this Rentals page in the selected branch.</p>
      </template>
    </UDashboardPanel>
  </UDashboardPage>
</template>
