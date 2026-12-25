<script setup lang="ts">
import { Capacitor } from '@capacitor/core';
import { computed, onMounted, ref } from 'vue';
import { useWebUsbPrinter, type LabelPrinterLanguage } from '~/composables/useWebUsbPrinter';
import { labelSampleData } from '~/apps/erp/features/print-design/shared/utils/label-variables';
import { DEFAULT_RECEIPT_FINISHING, getReceiptFinishing, saveReceiptFinishing } from '~/utils/receipt-finishing';
import { getSystemPrinters, saveSystemPrinters } from '~/utils/system-printer';
import { usePrint } from '~/composables/usePrintBill';
const printer = usePrint();
const route = useRoute();
const activeRole = ref<'receipt' | 'barcode'>(route.query.printerKind === 'label' ? 'barcode' : 'receipt');
const isReceipt = computed(() => activeRole.value === 'receipt');
const connectionsLink = computed(() => ({
  path: '/settings/printer',
  query: { entryCompany: route.query.entryCompany, printerKind: isReceipt.value ? 'receipt' : 'label' },
}));
const systemPrinters = ref({ receipt: false, barcode: false });
const settingsCompany = await useSettingsCompany();
const useAuth = () => settingsCompany.auth;
const toast = useToast();
const nativePlatform = ref(false);
onMounted(() => { nativePlatform.value = Capacitor.isNativePlatform(); });
const receiptFinishing = ref({ ...DEFAULT_RECEIPT_FINISHING });
const labelLanguage = ref<LabelPrinterLanguage>('tspl');
const labelPrinter = computed({
  get: () => systemPrinters.value.barcode ? 'normal' : labelLanguage.value,
  set: (value: 'normal' | LabelPrinterLanguage) => {
    systemPrinters.value.barcode = value === 'normal';
    if (value !== 'normal') labelLanguage.value = value;
  },
});
const deviceSettingsValue = computed(() => ({
  receipt: JSON.stringify([systemPrinters.value.receipt, systemPrinters.value.receipt ? null : receiptFinishing.value]),
  barcode: JSON.stringify([labelLanguage.value, systemPrinters.value.barcode]),
}));
const deviceSettingsSnapshot = ref({ ...deviceSettingsValue.value });
const deviceSettingsDirty = computed(() => deviceSettingsSnapshot.value[activeRole.value] !== deviceSettingsValue.value[activeRole.value]);
const finishingError = ref('');
const finishingSaved = ref(false);
function selectSection(role: typeof activeRole.value) {
  activeRole.value = role;
  finishingError.value = '';
  finishingSaved.value = false;
}
function saveDeviceSettings() {
  finishingError.value = ''; finishingSaved.value = false;
  const role = activeRole.value;
  try {
    if (role === 'barcode') setLabelPrinterLanguage(labelLanguage.value);
    else if (!systemPrinters.value.receipt) saveReceiptFinishing(receiptFinishing.value);
    saveSystemPrinters({ ...getSystemPrinters(), [role]: systemPrinters.value[role] });
    deviceSettingsSnapshot.value[role] = deviceSettingsValue.value[role];
    finishingSaved.value = true;
  } catch (error: any) { finishingError.value = error.message || 'Could not save device settings.'; }
}
const {
  getLabelPrinterLanguage,
  setLabelPrinterLanguage,
  isWebUsbSupported,
  getSavedWebUsbPrinters,
  getWebUsbPrinterRoles,
  assignWebUsbPrinterRole,
  clearWebUsbPrinterRole,
  printBillViaUsb,
  printLabelViaUsb,
} = useWebUsbPrinter();

const webUsbPrinters = ref<any[]>([]);
const webUsbRoles = ref<{ receipt: string | null; barcode: string | null }>({
  receipt: null,
  barcode: null,
});
const webUsbStatus = ref('');
const webUsbSupported = ref(false);


const refreshWebUsbState = () => {
  webUsbPrinters.value = getSavedWebUsbPrinters();
  webUsbRoles.value = getWebUsbPrinterRoles();
};

const buildSampleReceipt = () => ({
  companyId: useAuth().session.value?.companyId,
  isTaxIncluded: useAuth().session.value?.isTaxIncluded ?? true,
  invoiceNumber: 'TEST-001',
  phone: useAuth().session.value?.companyPhone || '9999999999',
  thankYouNote: 'Printer test',
  refundPolicy: 'No refund on test print',
  returnPolicy: 'Exchange within 7 days',
  date: new Date().toISOString(),
  entries: [
    {
      description: 'USB printer sample',
      hsn: '0000',
      qty: 1,
      mrp: 99,
      discount: 0,
      tax: 0,
      value: 99,
      tvalue: 99,
    },
  ],
  subtotal: 99,
  discount: '10',
  grandTotal: 99,
  paymentMethod: 'Cash',
  companyName: useAuth().session.value?.companyName || 'Store',
  companyAddress: useAuth().session.value?.address || {},
  gstin: useAuth().session.value?.gstin || '',
  clientName: 'Printer Test',
  clientPhone: '9999999999',
  tqty: 1,
  tvalue: 99,
  ttvalue: 99,
  tdiscount: 0,
  upiId: useAuth().session.value?.upiId || '',
});

const buildSampleLabel = () => [
  {
    companyId: useAuth().session.value?.companyId,
    barcode: '313063057461',
    code: 'TEST-Printer',
    shopname: useAuth().session.value?.companyName || 'Store',
    productName: 'USB Label Test',
    brand: 'Printer',
    name: 'Sample',
    sprice: 1440,
    dprice: 1299,
    size: 'M',
  },
];

const testReceiptPrinter = async () => {
  webUsbStatus.value = 'testing-receipt';
  try {
    if (systemPrinters.value.receipt) await printer.printBill(buildSampleReceipt());
    else await printBillViaUsb(buildSampleReceipt());
    toast.add({ title: systemPrinters.value.receipt ? 'Receipt print dialog opened' : 'Receipt printer test sent', color: 'green' });
  } catch (error: any) {
    toast.add({
      title: 'Receipt printer test failed',
      description: error?.message || 'Unknown error',
      color: 'red',
    });
  } finally {
    webUsbStatus.value = '';
  }
};

const testLabelPrinter = async () => {
  webUsbStatus.value = 'testing-barcode';
  try {
    const labels = buildSampleLabel().map(item => labelSampleData(item));
    const size = useAuth().session.value?.printerLabelSize || '50x38mm';
    if (systemPrinters.value.barcode) await printer.printLabel(labels, size);
    else await printLabelViaUsb(labels, size);
    toast.add({ title: systemPrinters.value.barcode ? 'Label print dialog opened' : 'Barcode printer test sent', color: 'green' });
  } catch (error: any) {
    toast.add({
      title: 'Barcode printer test failed',
      description: error?.message || 'Unknown error',
      color: 'red',
    });
  } finally {
    webUsbStatus.value = '';
  }
};

function assignDevice(role: 'receipt' | 'barcode', id: string) {
  try {
    if (id) assignWebUsbPrinterRole(id, role); else clearWebUsbPrinterRole(role);
    refreshWebUsbState();
  } catch (error: any) { toast.add({ title: 'Could not save assignment', description: error.message, color: 'red' }); }
}
onMounted(async () => {
  webUsbSupported.value = isWebUsbSupported();
  refreshWebUsbState();
  receiptFinishing.value = getReceiptFinishing();
  systemPrinters.value = getSystemPrinters();
  labelLanguage.value = getLabelPrinterLanguage();
  deviceSettingsSnapshot.value = deviceSettingsValue.value;
});
</script>

<template>
  <UDashboardPanelContent class="printer-settings pb-24">
    <div class="printer-layout">
      <header class="printer-heading">
        <h1 class="text-2xl font-semibold">Printer settings</h1>
        <UButton :to="connectionsLink" label="Printer connections" variant="outline" icon="i-heroicons-link" />
      </header>

      <nav class="printer-tabs" aria-label="Printer settings sections">
        <button type="button" :aria-current="isReceipt ? 'true' : undefined" @click="selectSection('receipt')">
          <UIcon name="i-heroicons-receipt-percent" class="h-4 w-4" aria-hidden="true" />Receipts
        </button>
        <button type="button" :aria-current="!isReceipt ? 'true' : undefined" @click="selectSection('barcode')">
          <UIcon name="i-heroicons-tag" class="h-4 w-4" aria-hidden="true" />Product labels
        </button>
      </nav>

      <div class="printer-content">
        <div class="printer-setup">
          <section class="printer-section" aria-labelledby="device-heading">
            <h2 id="device-heading">Device setup</h2>
            <fieldset class="printer-field">
              <legend>Printer type</legend>
              <div v-if="isReceipt" class="printer-choices" role="group" aria-label="Receipt printer type" @change="finishingSaved = false">
                <label><input v-model="systemPrinters.receipt" type="radio" name="receipt-printer-type" :value="false" /> ESC/POS</label>
                <label><input v-model="systemPrinters.receipt" type="radio" name="receipt-printer-type" :value="true" /> Normal printer</label>
              </div>
              <div v-else class="printer-choices" role="group" aria-label="Product label printer type" @change="finishingSaved = false">
                <label v-for="type in ['tspl', 'cpcl', 'zpl', 'normal']" :key="type">
                  <input v-model="labelPrinter" type="radio" name="label-printer-type" :value="type" />
                  {{ type === 'normal' ? 'Normal printer' : type.toUpperCase() }}
                </label>
              </div>
            </fieldset>

            <p v-if="systemPrinters[activeRole]" class="printer-hint">Opens the print dialog at the saved sheet size. Roll designs print on A4.</p>
            <template v-else-if="!nativePlatform">
              <label v-if="webUsbSupported && webUsbPrinters.length" class="printer-field">USB device
                <select :value="webUsbRoles[activeRole] || ''" :disabled="!!webUsbStatus" @change="assignDevice(activeRole, ($event.target as HTMLSelectElement).value)">
                  <option value="">No device assigned</option>
                  <option v-for="device in webUsbPrinters" :key="device.id" :value="device.id">{{ device.productName }}{{ device.serialNumber ? ' / ' + device.serialNumber : '' }}</option>
                </select>
              </label>
              <p v-else class="printer-hint">{{ webUsbSupported ? 'Add a USB device in Printer connections to print with this type.' : 'Use Chrome or Edge for USB printing.' }}</p>
            </template>
            <p v-else class="printer-hint">Uses the Bluetooth printer selected in Printer connections.</p>

            <section v-if="isReceipt && !systemPrinters.receipt" class="receipt-finishing" aria-labelledby="finishing-heading" @change="finishingSaved = false">
              <h3 id="finishing-heading">Thermal receipt finishing</h3>
              <div class="finishing-fields">
                <label>Bottom blank lines
                  <input v-model.number="receiptFinishing.bottomLines" type="number" min="0" max="30" step="1" />
                </label>
                <label class="cut-setting">
                  <UToggle v-model="receiptFinishing.autoCut" aria-label="Automatically cut receipt" @update:model-value="finishingSaved = false" />
                  Cut after receipt
                </label>
              </div>
            </section>

            <footer class="printer-actions">
              <UButton v-if="!nativePlatform || systemPrinters[activeRole]" :label="isReceipt ? 'Test receipt' : 'Test label'" icon="i-heroicons-printer" variant="soft" :disabled="(!systemPrinters[activeRole] && (!webUsbSupported || !webUsbRoles[activeRole])) || !!webUsbStatus || deviceSettingsDirty" :loading="webUsbStatus === (isReceipt ? 'testing-receipt' : 'testing-barcode')" @click="isReceipt ? testReceiptPrinter() : testLabelPrinter()" />
              <UButton v-if="deviceSettingsDirty" label="Save device settings" :disabled="!!webUsbStatus" @click="saveDeviceSettings" />
            </footer>
            <p v-if="finishingError" role="alert" class="text-sm text-red-600 mt-3">{{ finishingError }}</p>
            <p v-else-if="finishingSaved" role="status" class="text-sm text-green-700 dark:text-green-400 mt-3">Saved on this device</p>
          </section>

        </div>

        <div class="printer-section">
          <PrinterTemplateDesigner hide-original-receipt :library-kind="isReceipt ? 'receipt' : 'label'" :receipt-data="buildSampleReceipt()" :label-data="buildSampleLabel()[0]" />
        </div>
      </div>
    </div>
  </UDashboardPanelContent>
</template>

<style scoped>
.printer-layout { display: grid; gap: 18px; max-width: 1120px; width: 100%; margin-inline: auto; }
.printer-tabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid rgb(148 163 184 / .35); }
.printer-tabs button { display: inline-flex; align-items: center; gap: 8px; padding: 12px 14px; border-bottom: 2px solid transparent; font-size: .875rem; font-weight: 600; }
.printer-tabs button:hover { background: rgb(148 163 184 / .1); }
.printer-tabs button[aria-current] { color: rgb(var(--color-primary-600)); border-color: currentColor; }
:global(.dark) .printer-tabs button[aria-current] { color: rgb(var(--color-primary-400)); }
.printer-tabs button:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid rgb(var(--color-primary-500)); outline-offset: 2px; }
.printer-content { display: grid; grid-template-columns: minmax(260px, .8fr) minmax(0, 1.55fr); align-items: start; gap: 18px; }
.printer-setup { display: grid; min-width: 0; gap: 14px; }
.printer-section { min-width: 0; border: 1px solid rgb(148 163 184 / .28); border-radius: 12px; padding: clamp(14px, 2vw, 22px); }
.printer-section h2 { font-size: 1.125rem; font-weight: 600; }
.printer-heading, .printer-actions { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; }
.printer-field { display: block; min-width: 0; margin-top: 14px; }
.printer-field legend, label, .receipt-finishing h3 { font-size: .875rem; font-weight: 500; }
.printer-choices { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 7px; }
.printer-choices label { display: inline-flex; align-items: center; gap: 6px; padding: 7px 9px; border: 1px solid rgb(148 163 184 / .4); border-radius: 7px; cursor: pointer; font-size: .8125rem; }
.printer-choices label:has(:checked) { border-color: rgb(var(--color-primary-500, 37 99 235)); background: rgb(var(--color-primary-500, 37 99 235) / .08); }
.printer-choices input { accent-color: rgb(var(--color-primary-600, 37 99 235)); }
select, input[type=number] { display: block; margin-top: 6px; padding: 8px 10px; border: 1px solid rgb(148 163 184 / .55); border-radius: 8px; background: transparent; color: inherit; }
select { width: 100%; }
input[type=number] { width: 84px; }
select option { color: #0f172a; background: white; }
:global(.dark) select option { color: #f1f5f9; background: #0f172a; }
.printer-hint { display: block; font-size: .8125rem; margin-top: 8px; color: #64748b; }
:global(.dark) .printer-hint { color: #94a3b8; }
.printer-actions, .receipt-finishing { margin-top: 16px; border-top: 1px solid rgb(148 163 184 / .25); padding-top: 14px; }
.printer-actions { justify-content: flex-start; }
.printer-actions:empty { display: none; }
.finishing-fields { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 12px 20px; margin-top: 10px; }
.cut-setting { display: flex; align-items: center; gap: 8px; min-height: 38px; }
@media (max-width: 900px) {
  .printer-content { grid-template-columns: minmax(0, 1fr); gap: 14px; }
}
</style>
