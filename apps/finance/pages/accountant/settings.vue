<script setup lang="ts">
import FinanceAccountSettings from '~/apps/finance/features/accountant/settings/components/FinanceAccountSettings.vue'
import AppSettingsPanel from '~/features/settings/shared/components/AppSettingsPanel.vue'
import CompanyStoreSettings from '~/features/settings/shared/components/CompanyStoreSettings.vue'
definePageMeta({ auth: true })
const sections = [
  { key: 'accounts', label: 'Account mappings' },
  { key: 'banking', label: 'Banking' },
]
</script>
<template>
  <AppSettingsPanel title="Finance settings" :sections="sections" v-slot="{ section }">
      <FinanceAccountSettings v-if="section === 'accounts'" />
      <CompanyStoreSettings v-else area="finance" />
    </AppSettingsPanel>
</template>
