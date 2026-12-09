<script setup lang="ts">
const props = defineProps<{ title: string; sections: { key: string; label: string }[] }>()
const { scope } = await useSettingsCompany()
const route = useRoute()
const router = useRouter()
const selected = computed(() => props.sections.find(item => item.key === route.query.section) || props.sections[0])
const links = computed(() => props.sections.map(item => ({
  label: item.label,
  active: selected.value.key === item.key,
  to: { path: route.path, query: { ...route.query, section: item.key } },
})))
function selectCompany(id: string) {
  if (scope.companies.value.some(company => company.id === id)) {
    return router.replace({ path: route.path, query: { ...route.query, entryCompany: id } })
  }
}
</script>

<template>
  <div class="flex flex-col flex-1 min-h-0 overflow-auto">
    <header class="px-4 pt-4 sm:px-6"><h1 class="text-xl font-semibold">{{ title }}</h1></header>
    <CompanyControlPlacement v-if="scope.enabled.value" toolbar>
      <USelect aria-label="Company / branch" :model-value="scope.companyId.value"
        :options="scope.companies.value.map(c => ({ label: c.name, value: c.id }))" @update:model-value="selectCompany" />
    </CompanyControlPlacement>
    <UHorizontalNavigation v-if="sections.length > 1" class="px-4" :links="links" />
    <div :key="String(route.query.entryCompany || scope.companyId.value) + selected.key" class="flex flex-col flex-1 overflow-auto">
      <slot :section="selected.key" />
    </div>
  </div>
</template>
