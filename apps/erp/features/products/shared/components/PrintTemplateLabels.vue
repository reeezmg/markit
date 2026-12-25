<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { labelSheetPages, sheetCell, sheetLayout, validSheetSkips, type LabelSheet, type LabelSheetSkips } from '~/utils/label-sheet';
import { loadPrintTemplate } from '~/utils/load-print-template.client';
import { normalLabelSheet } from '~/utils/print-normal-printer.client';
import { printLabelSheetPages, renderLabelImages } from '~/utils/print-sheet-labels.client';
import { getSystemPrinters } from '~/utils/system-printer';

const props = defineProps<{ items: any[]; size: string; useCopyCounts?: boolean }>();
const emit = defineEmits<{ original: [] }>();
const images = ref<string[]>([]);
const width = ref(50);
const error = ref('');
const loading = ref(true);
const sheet = ref<{ settings: LabelSheet; layout: ReturnType<typeof sheetLayout>; storageKey: string }>();
const skips = ref<LabelSheetSkips>({});
const pageIndex = ref(0);
const startPosition = ref(1);
const skipCount = ref(1);
const skipError = ref('');
let generation = 0;

const pages = computed(() => {
  const current = sheet.value;
  return current ? labelSheetPages(images.value, current.layout.capacity, current.settings.fill, skips.value) : [];
});
const pageSkips = computed(() => validSheetSkips(skips.value[pageIndex.value], sheet.value?.layout.capacity ?? 0));
const cells = computed(() => {
  const current = sheet.value;
  if (!current) return [];
  const { settings, layout } = current;
  const placed = new Map(pages.value[pageIndex.value]?.map(cell => [cell.position, cell.image]));
  const skipped = new Set(pageSkips.value);
  return Array.from({ length: layout.capacity }, (_, position) => {
    const { x, y } = sheetCell(settings, layout, position);
    return {
      image: placed.get(position),
      skipped: skipped.has(position),
      style: {
        left: `${x / layout.width * 100}%`,
        top: `${y / layout.height * 100}%`,
        width: `${layout.label.width / layout.width * 100}%`,
        height: `${layout.label.height / layout.height * 100}%`,
      },
    };
  });
});
const canPrint = computed(() => !loading.value && !error.value && images.value.length > 0);

function readSkips(key: string): LabelSheetSkips {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }
  catch { return {}; }
}

function resetRange() {
  const used = new Set(pageSkips.value);
  let position = 0;
  while (used.has(position)) position++;
  startPosition.value = position + 1;
  skipCount.value = 1;
  skipError.value = '';
}

function updateSkips(positions: number[]) {
  const current = sheet.value;
  if (!current) return;
  if (positions.length >= current.layout.capacity) {
    skipError.value = 'Leave at least one position available on this sheet.';
    return;
  }

  const updated = { ...skips.value };
  if (positions.length) updated[pageIndex.value] = positions;
  else delete updated[pageIndex.value];
  skips.value = updated;
  try { if (current.storageKey) localStorage.setItem(current.storageKey, JSON.stringify(updated)); }
  catch { /* The edits remain available in this preview. */ }

  pageIndex.value = Math.max(0, Math.min(pageIndex.value, pages.value.length - 1));
  resetRange();
}

function addSkips() {
  const start = Number(startPosition.value);
  const count = Number(skipCount.value);
  const capacity = sheet.value?.layout.capacity ?? 0;
  if (!Number.isInteger(start) || !Number.isInteger(count) || start < 1 || count < 1 || start + count - 1 > capacity) {
    skipError.value = `Enter a start and count within positions 1–${capacity}.`;
    return;
  }
  const positions = new Set(pageSkips.value);
  for (let position = start - 1; position < start + count - 1; position++) positions.add(position);
  updateSkips([...positions]);
}

function toggleSkip(position: number) {
  const existing = pageSkips.value;
  updateSkips(existing.includes(position) ? existing.filter(value => value !== position) : [...existing, position]);
}

async function render() {
  const run = ++generation;
  loading.value = true;
  images.value = [];
  error.value = '';
  sheet.value = undefined;
  skips.value = {};
  pageIndex.value = 0;
  try {
    if (!props.items.length) return;
    const company = props.items[0]?.companyId;
    const selected = await loadPrintTemplate('label', company);
    if (run !== generation) return;
    const template = !selected?.labelSheet && getSystemPrinters().barcode ? normalLabelSheet(props.size, selected) : selected;
    if (!template) {
      emit('original');
      return;
    }
    width.value = template.width;
    const settings = template.labelSheet && (props.useCopyCounts ? { ...template.labelSheet, fill: false } : template.labelSheet);
    if (settings) {
      const layout = sheetLayout(settings, template);
      if (!layout.capacity) throw new Error('No label fits on the sheet.');
      const { width, height, columns, rows, label } = layout;
      const { left, top, gapX, gapY } = settings;
      const storageKey = company
        ? `markit-label-sheet-skips:${JSON.stringify([company, template.id, width, height, label.width, label.height, columns, rows, left, top, gapX, gapY])}`
        : '';
      sheet.value = { settings, layout, storageKey };
      skips.value = storageKey ? readSkips(storageKey) : {};
      resetRange();
    }
    const results = await renderLabelImages(props.items, template, settings?.fill);
    if (run === generation) images.value = results;
  } catch (err: any) {
    if (run === generation) error.value = err?.data?.statusMessage || err.message;
  } finally {
    if (run === generation) loading.value = false;
  }
}

async function printSheet() {
  if (!sheet.value) return false;
  if (!canPrint.value) throw new Error('Wait for the sheet preview to finish.');
  await printLabelSheetPages(sheet.value.settings, sheet.value.layout, pages.value);
  return true;
}

defineExpose({ canPrint, printSheet });
onMounted(render);
onBeforeUnmount(() => { generation++; });
watch(() => [props.items, props.size, props.useCopyCounts], render, { deep: true });
watch(pageIndex, resetRange);
</script>

<template>
  <div v-if="error" class="flex items-center gap-3">
    <p role="alert" class="text-red-600">Could not render labels. {{ error }}</p>
    <UButton type="button" color="gray" variant="soft" @click="render">Retry</UButton>
  </div>
  <p v-else-if="loading" class="text-sm text-gray-500">Loading label designs…</p>
  <section v-else-if="sheet && pages.length" class="mx-auto max-w-4xl space-y-4" aria-label="Label sheet preview">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p class="font-semibold">
          {{ sheet.settings.output }} sheet · {{ sheet.layout.width }} × {{ sheet.layout.height }} mm
        </p>
        <p class="text-sm text-gray-500">{{ sheet.layout.columns }} columns × {{ sheet.layout.rows }} rows</p>
      </div>
      <div class="flex items-center gap-2">
        <UButton type="button" color="gray" variant="soft" :disabled="pageIndex === 0" @click="pageIndex--">Previous</UButton>
        <span class="whitespace-nowrap text-sm tabular-nums" aria-live="polite">Page {{ pageIndex + 1 }} of {{ pages.length }}</span>
        <UButton type="button" color="gray" variant="soft" :disabled="pageIndex + 1 >= pages.length" @click="pageIndex++">Next</UButton>
      </div>
    </div>

    <div class="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
      <div class="flex flex-wrap items-end gap-3">
        <label class="block w-28 text-sm">
          Start position
          <UInput v-model="startPosition" type="number" min="1" :max="sheet.layout.capacity" step="1" class="mt-1" />
        </label>
        <label class="block w-28 text-sm">
          Number to skip
          <UInput v-model="skipCount" type="number" min="1" :max="sheet.layout.capacity" step="1" class="mt-1" />
        </label>
        <UButton type="button" color="gray" variant="solid" @click="addSkips">Skip positions</UButton>
        <UButton v-if="pageSkips.length" type="button" color="gray" variant="ghost" @click="updateSkips([])">Clear page skips</UButton>
      </div>
      <p class="text-sm text-gray-500">Positions run left to right, top to bottom. Select a position to skip or restore it.</p>
      <p v-if="pageSkips.length" class="text-sm" aria-live="polite">Skipped positions {{ pageSkips.map(position => position + 1).join(', ') }}</p>
      <p v-if="skipError" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ skipError }}</p>
    </div>

    <div
      class="label-sheet mx-auto"
      :style="{ width: `${sheet.layout.width}mm`, aspectRatio: `${sheet.layout.width} / ${sheet.layout.height}` }"
    >
      <button
        v-for="(cell, index) in cells" :key="index"
        type="button"
        class="sheet-position"
        :class="{ 'sheet-position-skipped': cell.skipped }"
        :style="cell.style"
        :aria-label="`Position ${index + 1}`"
        :aria-pressed="cell.skipped"
        @click="toggleSkip(index)"
      >
        <img v-if="cell.image" :src="cell.image" alt="" draggable="false" />
        <span class="position-number">{{ index + 1 }}</span>
      </button>
    </div>
  </section>
  <div v-else class="flex flex-wrap justify-center gap-4">
    <img v-for="(image, index) in images" :key="index" :src="image" alt="Product label" class="shadow" :style="{ width: `${width}mm`, maxWidth: '100%' }" />
  </div>
</template>

<style scoped>
.label-sheet {
  position: relative;
  max-width: 100%;
  background: white;
  box-shadow: 0 2px 10px #0002;
}
.sheet-position {
  position: absolute;
  padding: 0;
  outline: 1px dashed #b8c3d0;
  overflow: hidden;
}
.sheet-position:hover, .sheet-position:focus-visible {
  outline: 2px solid #2563eb;
  z-index: 1;
}
.sheet-position-skipped {
  background: repeating-linear-gradient(135deg, #f1f5f9 0 6px, white 6px 12px);
  outline-color: #64748b;
}
.sheet-position img {
  display: block;
  width: 100%;
  height: 100%;
}
.position-number {
  position: absolute;
  top: 0;
  right: 0;
  border-bottom-left-radius: 3px;
  padding: 0 3px;
  background: #f1f5f9;
  color: #334155;
  font-size: 0.625rem;
  line-height: 1rem;
}
</style>
