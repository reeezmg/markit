<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import BarcodeComponent from '../../shared/components/BarcodeComponent.vue';
import type { ProductLabelJob } from '../utils/product-label-jobs';
import { usePrint } from '~/composables/usePrintBill';
import { resolveSizeLabel } from '~/utils/size-labels';

interface PrintCompanySettings {
  companyName?: string;
  printerLabelSize?: string | null;
  variantInputs?: { sizeLabels?: unknown };
}

const props = defineProps<{ jobs: ProductLabelJob[] }>();
const open = defineModel<boolean>({ required: true });

const { fetch } = useCompanyScope();
const { printLabel } = usePrint();
const toast = useToast();
const companyId = ref(props.jobs[0]?.companyId ?? '');
const job = computed(() => props.jobs.find(job => job.companyId === companyId.value));
const companies = computed(() => props.jobs.map(job => ({ label: job.companyName, value: job.companyId })));
const preview = ref<InstanceType<typeof BarcodeComponent>>();
const quantities = ref<Record<string, number>>({});
const labelCount = computed(() => preview.value?.printItems.length ?? job.value?.labels.length ?? 0);
const isPrinting = ref(false);
const loading = ref(false);
const error = ref('');
const retry = ref(0);
const settings = ref<PrintCompanySettings>();
const labels = computed(() => {
  const current = settings.value;
  return current && job.value ? job.value.labels.map(label => ({
    ...label,
    shopname: current.companyName || label.shopname,
    sizeLabel: resolveSizeLabel(label.sizeLabel, current.variantInputs?.sizeLabels),
  })) : [];
});
const size = computed(() => settings.value?.printerLabelSize || '');

watch([companyId, retry], async ([id], _, onCleanup) => {
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  settings.value = undefined;
  error.value = '';
  loading.value = true;
  try {
    const result = await fetch<PrintCompanySettings>('/api/organization/context', {
      query: { companyId: id },
      signal: controller.signal,
    });
    if (!controller.signal.aborted) settings.value = result;
  } catch (err: any) {
    if (!controller.signal.aborted) error.value = err?.data?.statusMessage || 'Could not load printer settings.';
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}, { immediate: true });

async function print() {
  const current = preview.value;
  if (isPrinting.value || !settings.value || !current?.canPrint) return;
  const items = current.printItems;
  const labelSize = size.value;
  isPrinting.value = true;
  try {
    if (!(await current.printSheet())) await printLabel(items, labelSize);
    toast.add({ title: 'Print job sent', color: 'green' });
  } catch (err: any) {
    toast.add({ title: 'Printing failed', description: err?.data?.statusMessage || err.message, color: 'red' });
  } finally {
    isPrinting.value = false;
  }
}
</script>

<template>
  <UModal v-model="open" fullscreen :prevent-close="isPrinting">
    <UCard :ui="{ base: 'h-full flex flex-col overflow-y-auto', rounded: '', body: { base: 'grow' } }">
      <template #header>
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 class="text-xl font-semibold">Print product labels</h2>
            <p v-if="job" class="mt-1 text-sm text-gray-500">{{ labelCount }} {{ labelCount === 1 ? 'label' : 'labels' }}</p>
          </div>
          <UButton
            type="button" color="gray" variant="ghost" icon="i-heroicons-x-mark-20-solid"
            aria-label="Close print preview" :disabled="isPrinting" @click="open = false"
          />
        </div>
        <label v-if="companies.length > 1" class="mt-3 block max-w-xs text-sm">
          Store
          <USelect v-model="companyId" :options="companies" :disabled="isPrinting" class="mt-1" />
        </label>
      </template>
      <p v-if="loading" class="text-sm text-gray-500">Loading printer settings…</p>
      <div v-else-if="error" class="flex items-center gap-3">
        <p role="alert" class="text-sm text-red-600">{{ error }}</p>
        <UButton type="button" color="gray" variant="soft" @click="retry++">Retry</UButton>
      </div>
      <BarcodeComponent
        v-else-if="labels.length" :key="companyId" ref="preview" v-model:quantities="quantities"
        :barcodes="labels" :size="size" :disabled="isPrinting"
      />
      <template #footer>
        <div class="flex justify-end">
          <UButton type="button" icon="i-heroicons-printer" :disabled="!preview?.canPrint" :loading="isPrinting" @click="print">
            {{ companies.length > 1 ? 'Print this store' : 'Print' }}
          </UButton>
        </div>
      </template>
    </UCard>
  </UModal>
</template>
