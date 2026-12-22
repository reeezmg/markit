<script setup lang="ts">
const props = defineProps<{ label: string; types: string[]; disabled?: boolean }>()
const value = defineModel<string>({ required: true })
const { accounts } = useRentalsWorkspace()
const choices = computed(() => accounts(...props.types))
watch(choices, list => {
  if (!value.value && list.length === 1) value.value = list[0]!.value
}, { immediate: true })
</script>
<template>
  <UFormGroup :label="label" required>
    <USelect v-model="value" :options="choices" placeholder="Choose an account" required :disabled="disabled" />
    <template v-if="!choices.length" #help>Set up an active account of this type in Finance.</template>
  </UFormGroup>
</template>
