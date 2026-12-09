<script setup lang="ts">
import { Capacitor } from '@capacitor/core';
import { computed, onMounted, ref } from 'vue';
import BluetoothPrinterSettings from '~/components/BluetoothPrinterSettings.vue';
import { useWebUsbPrinter } from '~/composables/useWebUsbPrinter';
import { labelSampleData } from '~/apps/erp/features/print-design/shared/utils/label-variables';
import { printDesignerSamples } from '~/apps/erp/features/print-design/[kind]/[id]/utils/print-designer-samples';

const scope = useCompanyScope('form');
const route = useRoute();
const samples = computed(() => printDesignerSamples(scope.auth.session.value || {}));
const erpPrinterLink = computed(() => ({
  path: '/erp/settings',
  query: { section: 'printer', entryCompany: route.query.entryCompany, printerKind: route.query.printerKind },
}));

const { isWebUsbSupported, getSavedWebUsbPrinters, connectUsbPrinter, removeSavedWebUsbPrinter } = useWebUsbPrinter();
const devices = ref<ReturnType<typeof getSavedWebUsbPrinters>>([]);
const nativePlatform = ref(false);
const webUsbSupported = ref(false);
const ready = ref(false);
const connecting = ref(false);
const notice = ref('');
const error = ref('');

onMounted(() => {
  webUsbSupported.value = isWebUsbSupported();
  nativePlatform.value = Capacitor.isNativePlatform();
  devices.value = getSavedWebUsbPrinters();
  ready.value = true;
});

async function connect() {
  if (connecting.value) return;
  connecting.value = true;
  notice.value = '';
  error.value = '';
  try {
    const device = await connectUsbPrinter();
    devices.value = getSavedWebUsbPrinters();
    notice.value = (device.productName || 'USB printer') + ' connected.';
  } catch (cause: any) {
    if (cause?.name !== 'NotFoundError') error.value = cause?.message || 'Could not connect the USB printer.';
  } finally {
    connecting.value = false;
  }
}

function forget(id: string) {
  notice.value = '';
  error.value = '';
  try {
    removeSavedWebUsbPrinter(id);
    devices.value = getSavedWebUsbPrinters();
    notice.value = 'Printer removed from this browser.';
  } catch (cause: any) {
    error.value = cause?.message || 'Could not remove the USB printer.';
  }
}
</script>

<template>
  <UDashboardPanelContent class="pb-24">
    <div class="mx-auto w-full max-w-4xl space-y-4">
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold">Printer connections</h1>
          <p class="mt-1 text-sm text-gray-500">Printers are saved on this device.</p>
        </div>
        <UButton :to="erpPrinterLink" label="Receipt and label settings" variant="ghost" icon="i-heroicons-arrow-top-right-on-square" />
      </header>

      <BluetoothPrinterSettings v-if="ready && nativePlatform" :receipt-data="samples.receipt" :label-data="labelSampleData(samples.label)" :settings-dirty="false" />
      <section v-else class="rounded-xl border border-gray-200 p-4 sm:p-6 dark:border-gray-700" aria-labelledby="usb-heading" :aria-busy="!ready || connecting">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 id="usb-heading" class="text-lg font-semibold">USB printers</h2>
          <UButton label="Connect USB printer" icon="i-heroicons-plus" variant="outline" :disabled="!webUsbSupported || connecting" :loading="connecting" @click="connect" />
        </div>
        <p v-if="ready && !webUsbSupported" class="mt-3 text-sm text-gray-500">Open this page in Chrome or Edge to connect a WebUSB printer.</p>
        <p v-else-if="ready && !devices.length" class="mt-3 text-sm text-gray-500">Connect a printer here, then assign it to receipts or product labels in ERP settings.</p>
        <ul v-if="devices.length" class="mt-3 divide-y divide-gray-200 dark:divide-gray-700">
          <li v-for="device in devices" :key="device.id" class="flex flex-wrap items-center justify-between gap-3 py-3">
            <span>{{ device.productName }} <small class="text-gray-500">{{ device.serialNumber }}</small></span>
            <UButton label="Forget device" variant="ghost" color="red" :disabled="connecting" @click="forget(device.id)" />
          </li>
        </ul>
        <p v-if="error" role="alert" class="mt-3 text-sm text-red-600">{{ error }}</p>
        <p v-if="notice" role="status" class="mt-3 text-sm text-green-700 dark:text-green-400">{{ notice }}</p>
      </section>
    </div>
  </UDashboardPanelContent>
</template>
