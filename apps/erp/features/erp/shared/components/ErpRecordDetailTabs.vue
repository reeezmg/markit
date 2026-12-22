<script setup lang="ts" generic="Tab extends 'detail' | 'history' | 'stock-history'">
const props = defineProps<{ detailLabel: string; showStockHistory?: boolean }>()
const tab = defineModel<Tab>({ required: true })
const id = useId()
const keys = computed(() => (props.showStockHistory ? ['detail', 'history', 'stock-history'] : ['detail', 'history']) as Tab[])
const tabList = ref<HTMLElement>()

watch(keys, tabs => {
  if (!tabs.includes(tab.value)) tab.value = tabs[0]!
})

function moveTab(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const tabs = keys.value
  const current = tabs.indexOf(tab.value)
  const offset = event.key === 'ArrowLeft' ? -1 : 1
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
    : (current + offset + tabs.length) % tabs.length
  tab.value = tabs[index]!
  tabList.value?.querySelector<HTMLButtonElement>(`[data-tab="${tab.value}"]`)?.focus()
}
</script>

<template>
  <div>
    <div ref="tabList" role="tablist" :aria-label="`${detailLabel} details`"
      class="flex gap-4 border-b border-gray-200 px-4 dark:border-gray-800" @keydown="moveTab">
      <button v-for="key in keys" :id="`${id}-tab-${key}`" :key="key" :data-tab="key"
        type="button" role="tab" :aria-selected="tab === key" :tabindex="tab === key ? 0 : -1"
        :aria-controls="`${id}-panel-${key}`" class="border-b-2 px-3 py-3 text-sm font-medium"
        :class="tab === key ? 'border-primary-500 text-primary-600' : 'border-transparent text-gray-500'"
        @click="tab = key">
        {{ key === 'detail' ? detailLabel : key === 'history' ? 'History' : 'Stock history' }}
      </button>
    </div>
    <div :id="`${id}-panel-detail`" v-show="tab === 'detail'" role="tabpanel" :aria-labelledby="`${id}-tab-detail`" tabindex="0">
      <slot />
    </div>
    <div :id="`${id}-panel-history`" v-show="tab === 'history'" role="tabpanel" :aria-labelledby="`${id}-tab-history`" tabindex="0">
      <slot v-if="tab === 'history'" name="history" />
    </div>
    <div v-if="showStockHistory" :id="`${id}-panel-stock-history`" v-show="tab === 'stock-history'"
      role="tabpanel" :aria-labelledby="`${id}-tab-stock-history`" tabindex="0">
      <slot v-if="tab === 'stock-history'" name="stock-history" />
    </div>
  </div>
</template>
