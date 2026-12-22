<script setup lang="ts" generic="T extends { key: string; label: string; detail: string }">
const props = defineProps<{
  id: string
  label: string
  placeholder: string
  emptyMessage: string
  disabled?: boolean
  lookup: (query: string) => Promise<T[]>
}>()
const emit = defineEmits<{ selected: [option: T] }>()
const query = defineModel<string>({ required: true })
const root = ref<HTMLElement>()
const focused = ref(false)
const loading = ref(false)
const error = ref('')
const matches = shallowRef<T[]>([])
const active = ref(-1)
const visible = computed(() => focused.value && !!query.value.trim() && !props.disabled)
const listId = computed(() => `${props.id}-results`)

watch([query, () => props.disabled], ([value, disabled], _, onCleanup) => {
  matches.value = []
  active.value = -1
  error.value = ''
  const q = value.trim()
  loading.value = !!q && !disabled
  if (!loading.value) return
  let current = true
  const timer = setTimeout(async () => {
    try {
      const results = await props.lookup(q)
      if (current) matches.value = results
    } catch (failure) {
      if (current) error.value = rentalErrorText(failure)
    } finally {
      if (current) loading.value = false
    }
  }, 250)
  onCleanup(() => {
    current = false
    clearTimeout(timer)
  })
}, { flush: 'sync' })

function select(option: T) {
  focused.value = false
  query.value = ''
  emit('selected', option)
}

function move(direction: number) {
  focused.value = true
  if (!matches.value.length) return
  active.value = Math.max(0, Math.min(active.value + direction, matches.value.length - 1))
  document.getElementById(`${listId.value}-${active.value}`)?.scrollIntoView({ block: 'nearest' })
}

function choose() {
  if (!visible.value) return
  const option = matches.value[active.value] ?? (matches.value.length === 1 ? matches.value[0] : undefined)
  if (option) select(option)
}

function closeOutside(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) focused.value = false
}
</script>

<template>
  <div ref="root" class="relative min-w-0" @focusin="focused = true" @focusout="closeOutside" @keydown.esc.stop="focused = false">
    <UInput :id="id" v-model="query" :aria-label="label" :placeholder="placeholder" :disabled="disabled"
      :loading="loading" icon="i-heroicons-magnifying-glass" maxlength="128" autocomplete="off"
      role="combobox" aria-autocomplete="list" :aria-expanded="visible" :aria-controls="visible ? listId : undefined"
      :aria-activedescendant="visible && active >= 0 ? `${listId}-${active}` : undefined"
      @update:model-value="focused = true"
      @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.prevent="choose" />
    <div v-if="visible"
      class="absolute inset-x-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-md border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-900">
      <div :id="listId" role="listbox" :aria-label="label">
        <button v-for="(option, index) in matches" :id="`${listId}-${index}`" :key="option.key"
          type="button" role="option" :aria-selected="index === active"
          class="block w-full rounded px-3 py-2 text-left text-sm hover:bg-gray-100 focus-visible:bg-gray-100 dark:hover:bg-gray-800 dark:focus-visible:bg-gray-800"
          :class="{ 'bg-gray-100 dark:bg-gray-800': index === active }"
          @mousedown.prevent @click="select(option)">
          <span class="block font-medium">{{ option.label }}</span>
          <span class="block text-xs text-gray-500 dark:text-gray-400">{{ option.detail }}</span>
        </button>
      </div>
      <p v-if="loading" role="status" class="px-3 py-2 text-xs text-gray-500">Searching…</p>
      <p v-else-if="error" role="alert" class="px-3 py-2 text-xs text-red-600">{{ error }}</p>
      <p v-else-if="!matches.length" role="status" class="px-3 py-2 text-xs text-gray-500">{{ emptyMessage }}</p>
    </div>
  </div>
</template>
