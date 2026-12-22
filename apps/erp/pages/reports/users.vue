<script setup lang="ts">
const companyScope = useCompanyScope();
const $fetch = companyScope.fetch;
const useAuth = () => companyScope.auth;
const companyName = computed(() => useAuth().session.value?.companyName);
const entries = ref<any>(null)
const loading = ref(false)
const reportError = ref('')

// ✅ Define selectedDate for v-model binding
const selectedDate = ref({
  start: new Date(new Date().setHours(0, 0, 0, 0)),
  end: new Date(new Date().setHours(23, 59, 59, 999)),
})

const fetchEntries = async (start?: Date, end?: Date) => {
  const todayStart = new Date(new Date().setHours(0, 0, 0, 0))
  const todayEnd = new Date(new Date().setHours(23, 59, 59, 999))

  const finalStart = start ?? todayStart
  const finalEnd = end ?? todayEnd
  loading.value = true
  entries.value=null
  reportError.value = ''
  try {
    entries.value = await $fetch('/api/user/report', {
      query: {
        startDate: finalStart.toISOString(),
        endDate: finalEnd.toISOString(),
      },
    })
  } catch (error: any) {
    reportError.value = error.data?.statusMessage || 'Could not load staff activity.'
  } finally {
    loading.value = false
  }
}

// ✅ Wait until session is ready before fetching
watch(
  () => useAuth().session.value,
  (session) => {
    if (session?.companyId || session?.companyName) {
      fetchEntries(selectedDate.value.start, selectedDate.value.end)
    }
  },
  { immediate: true }
)

// 🔁 Refetch when selectedDate or companyName changes
watch([selectedDate, companyName], ([newVal, newCompany]) => {
  if (newCompany) {
    fetchEntries(newVal.start, newVal.end)
  }
})
</script>



<template>
  <UDashboardPanelContent class="pb-24">
    <ReportsBasis kind="source" detail="Staff sales, attendance, payroll earned and payments use source records. Accounting salary entries cover connected activity only." />
    <div v-if="loading" class="w-full flex justify-center items-center py-20">
        <UIcon name="i-heroicons-arrow-path-20-solid" class="animate-spin w-5 h-5 text-gray-500 mr-2" />
        <span>Loading data...</span>
    </div>

    <template v-else>
      <div>
        <UsersReportTable
          v-if="entries"
          :users="entries"
          v-model:selectedDate="selectedDate"
        />
      </div>
      <div class="px-4">
        <UAlert v-if="reportError" color="red" :description="reportError" />
        <UsersReportChart v-if="entries" :entries="entries" />
      </div>
    </template>
  </UDashboardPanelContent>
</template>
