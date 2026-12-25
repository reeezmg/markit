<template>
    <div v-if="barcodes.length" class="mx-auto mb-4 flex max-w-4xl justify-end">
      <UButton type="button" color="gray" variant="soft" :disabled="disabled" @click="openQuantityEditor">
        Edit label quantities
      </UButton>
    </div>
    <p v-if="!printItems.length" class="text-center text-sm text-gray-500">No labels selected to print.</p>
    <PrintTemplateLabels
      v-else-if="!originalLabels" ref="preview" :items="printItems" :size="size"
      :use-copy-counts="printItems.length < barcodes.length" @original="originalLabels = true"
    />
    <div v-else class="barcode-container">
      <div v-for="(item, index) in printItems" :key="index" class="barcode-item">
        <svg :ref="el => setBarcode(el, item.barcode)"></svg>
        <div class="barcode-details">
            <div class="barcode-name"><p>{{ item.productName }} </p><p class="barcode-dash" v-if="item.variantName || item.name"> - </p><p v-if="item.variantName || item.name">{{ item.variantName || item.name }}</p></div>
          <p class="barcode-info">
            <span v-if="item.color">Color: {{ item.color }}</span>
            <span v-if="item.size">{{ labelFor(item) }}: {{ item.size }}</span>
          </p>
          <p class="price">Price: ₹{{ item.sprice.toFixed(2) }}</p>
        </div>
      </div>
    </div>
    <UModal v-if="editingQuantities" v-model="editingQuantities" aria-label="Edit label quantities">
      <UCard>
        <template #header>
          <h3 class="text-lg font-semibold">Edit label quantities</h3>
          <p class="mt-1 text-sm text-gray-500">Enter zero to skip a variant or size.</p>
        </template>
        <form class="max-h-[50vh] space-y-3 overflow-y-auto p-1" @submit.prevent="applyQuantities">
          <label v-for="[key, group] in groups" :key="key" class="flex items-center justify-between gap-3">
            <span class="min-w-0 text-sm">
              <span class="block font-medium">{{ group.item.productName }}</span>
              <span v-if="group.item.variantName || group.item.name" class="block">{{ group.item.variantName || group.item.name }}</span>
              <span v-if="group.item.size" class="block">{{ labelFor(group.item) }}: {{ group.item.size }}</span>
            </span>
            <UInput v-model="draft[key]" type="number" min="0" :max="group.count" step="1" required class="w-24 shrink-0" />
          </label>
          <p v-if="quantityError" role="alert" class="text-sm text-red-600">{{ quantityError }}</p>
          <div class="flex justify-end gap-2">
            <UButton type="button" color="gray" variant="soft" @click="editingQuantities = false">Cancel</UButton>
            <UButton type="submit">Apply quantities</UButton>
          </div>
        </form>
      </UCard>
    </UModal>
  </template>
  
  <script setup lang="ts">
  import { computed, watch, ref } from "vue";
  import JsBarcode from "jsbarcode";
  import PrintTemplateLabels from "./PrintTemplateLabels.vue";
  
  // Define the TypeScript interface
  interface BarcodeItem {
    itemId?: string | null;
    companyId?: string | null;
    barcode: string;
    code?:string;
    productName: string;
    variantName?: string;
    name?: string;
    sprice: number;
    color?: string | null;
    size?: string | null;
    // What the size value is called for this variant ("Size" / "Shade" / …).
    // Falls back to the company default when the caller doesn't supply it.
    sizeLabel?: string | null;
  }

  // Define props
  const props = withDefaults(defineProps<{ barcodes: BarcodeItem[]; size?: string; disabled?: boolean }>(), { size: '' });
  const quantities = defineModel<Record<string, number>>('quantities', { default: () => ({}) });
  const editingQuantities = ref(false);
  const draft = ref<Record<string, string | number>>({});
  const quantityError = ref('');

  function labelKey(item: BarcodeItem) {
    return JSON.stringify(item.itemId
      ? [item.companyId, item.itemId]
      : [item.companyId, item.productName, item.variantName || item.name, item.code, item.size, item.barcode]);
  }

  const groups = computed(() => {
    const rows = new Map<string, { item: BarcodeItem; count: number }>();
    for (const item of props.barcodes) {
      const key = labelKey(item);
      const row = rows.get(key);
      if (row) row.count++;
      else rows.set(key, { item, count: 1 });
    }
    return rows;
  });

  const printItems = computed(() => {
    const remaining = new Map(Object.entries(quantities.value));
    if (!remaining.size) return props.barcodes;
    return props.barcodes.filter(item => {
      const key = labelKey(item);
      const count = remaining.get(key);
      if (count === undefined) return true;
      if (count === 0) return false;
      remaining.set(key, count - 1);
      return true;
    });
  });

  function openQuantityEditor() {
    draft.value = Object.fromEntries([...groups.value].map(([key, { count }]) => [key, quantities.value[key] ?? count]));
    quantityError.value = '';
    editingQuantities.value = true;
  }

  function applyQuantities() {
    const updated = { ...quantities.value };
    for (const [key, { count }] of groups.value) {
      const input = draft.value[key];
      const quantity = input === '' ? NaN : Number(input);
      if (!Number.isInteger(quantity) || quantity < 0 || quantity > count) {
        quantityError.value = 'Enter a whole number between zero and the original quantity for each item.';
        return;
      }
      if (quantity === count) delete updated[key];
      else updated[key] = quantity;
    }
    quantities.value = updated;
    editingQuantities.value = false;
  }

  const preview = ref<InstanceType<typeof PrintTemplateLabels>>();
  const originalLabels = ref(false);
  watch(() => [props.barcodes, props.size], () => { originalLabels.value = false; });
  const canPrint = computed(() => !editingQuantities.value && printItems.value.length > 0 && (originalLabels.value || !!preview.value?.canPrint));
  defineExpose({ canPrint, printItems, printSheet: () => preview.value?.printSheet() });

  const { labelFor } = useSizeLabel();
  
  // Function to generate barcode
  const setBarcode = (el: unknown, barcodeValue: string) => {
    if (el instanceof SVGElement && barcodeValue) {
      JsBarcode(el, barcodeValue, {
        format: "CODE128",
        lineColor: "#000",
        width: 2,
        height: 50,
        displayValue: true,
      });
    }
  };
  
  </script>
  
  <style scoped>
  .barcode-container {
    display: flex;
    flex-wrap: wrap;
    gap: 15px;
    justify-content: center;
  }
  
  .barcode-item {
    text-align: center;
    border: 1px solid #ccc;
    border-radius: 8px;
    background: #fff;
    padding: 10px;
    width: 180px;
    box-shadow: 2px 2px 10px rgba(0, 0, 0, 0.1);
  }
  
  svg {
    width: 100%;
    height: auto;
  }
  
  .barcode-details {
    padding-top: 5px;
  }
  
 
  
  .barcode-name {
    display:flex;
    justify-content: center;
    font-size: 13px;
    color: #000;
  }
  
  .barcode-info {
    font-size: 12px;
    color: #000;
  }
  
  .price {
    font-weight: bold;
    color: #000;
    font-size: 14px;
    margin-top: 5px;
  }
  .barcode-dash{
    margin:0 3px;
  }
  </style>
