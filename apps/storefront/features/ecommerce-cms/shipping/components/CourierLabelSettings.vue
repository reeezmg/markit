<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

const { fetch } = await useSettingsCompany();
const endpoint = '/api/ecommerce-cms/shipping/label-size';
const options = [
  { label: 'A4 sheet', value: 'A4' },
  { label: '4 x 6 in', value: '4R' },
] as const;

type LabelSize = typeof options[number]['value'];
const size = ref<LabelSize>('A4');
const savedSize = ref<LabelSize | null>(null);
const loading = ref(true);
const saving = ref(false);
const error = ref('');
const saved = ref(false);
const dirty = computed(() => savedSize.value !== null && size.value !== savedSize.value);

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const response = await fetch<{ size: LabelSize }>(endpoint);
    size.value = response?.size === '4R' ? '4R' : 'A4';
    savedSize.value = size.value;
  } catch (cause: any) {
    error.value = cause?.data?.statusMessage || cause?.message || 'Could not load the courier paper size.';
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (!dirty.value || saving.value) return;
  const submittedSize = size.value;
  saving.value = true;
  error.value = '';
  saved.value = false;
  try {
    await fetch(endpoint, { method: 'POST', body: { size: submittedSize } });
    savedSize.value = submittedSize;
    saved.value = true;
  } catch (cause: any) {
    error.value = cause?.data?.statusMessage || cause?.message || 'Could not save the courier paper size.';
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="mb-6 rounded-xl border border-gray-200 p-4 dark:border-gray-700" aria-labelledby="courier-label-heading" :aria-busy="loading || saving">
    <h2 id="courier-label-heading" class="font-semibold">Courier shipping labels</h2>
    <p v-if="loading" role="status" class="mt-2 text-sm text-gray-500">Loading paper size&hellip;</p>
    <fieldset v-else-if="savedSize !== null" class="mt-3" :disabled="saving">
      <legend class="text-sm font-medium">PDF paper size</legend>
      <div class="mt-2 flex flex-wrap gap-2">
        <label v-for="option in options" :key="option.value" class="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
          :class="size === option.value ? 'border-primary-500 bg-primary-50 dark:bg-primary-950' : 'border-gray-300 dark:border-gray-700'">
          <input v-model="size" type="radio" name="shipping-paper-size" :value="option.value" class="accent-primary-600" @change="saved = false" />
          {{ option.label }}
        </label>
      </div>
    </fieldset>
    <p v-if="error" role="alert" class="mt-3 text-sm text-red-600">{{ error }}</p>
    <p v-else-if="saved" role="status" class="mt-3 text-sm text-green-700 dark:text-green-400">Shipping paper size saved.</p>
    <UButton v-if="dirty" class="mt-3" label="Save shipping size" :loading="saving" @click="save" />
    <UButton v-else-if="error && savedSize === null" class="mt-3" label="Retry" variant="soft" @click="load" />
  </section>
</template>
