
<script setup>
import { useErpAccess } from '~/apps/erp/features/erp/shared/composables/useErpAccess';
const companyScope = useCompanyScope('form', true);
const allows = await useErpAccess(companyScope);
await companyScope.ready;
const $fetch = companyScope.fetch;
const salePreferences = await $fetch('/api/settings/billing-preferences', { query: { document: 'sale' } }).catch(() => null);
const afterSales = useAfterSalesFeature(companyScope.companyId, $fetch);

import { v4 as uuidv4 } from 'uuid';
import { billingErrorMessage } from '~/apps/erp/features/erp/billing/shared/utils/billing-error';
import { billingBarcodeShortcut } from '~/apps/erp/features/erp/shared/utils/billing-barcode';
import { useBillReceiptActions } from '~/apps/erp/features/erp/shared/composables/useBillReceiptActions';
import { billSaveActionIcon } from '~/apps/erp/features/erp/shared/utils/bill-save-action-icon';
import '~/assets/css/billing-layout.css';
import { useQueryClient } from '@tanstack/vue-query';
import Quagga from '@ericblade/quagga2'
import {
  CapacitorBarcodeScanner,
  CapacitorBarcodeScannerTypeHint
} from '@capacitor/barcode-scanner'
import { Capacitor } from '@capacitor/core';
import { invoiceDetails } from '~/apps/erp/features/erp/billing/shared/utils/invoice-flow';
import { billTotal, billDiscountValue, billAdjustmentValue, splitBillDiscount } from '~/apps/erp/features/erp/billing/shared/utils/bill-adjustments';
import BillingDiscountAdjustment from '~/apps/erp/features/erp/shared/components/BillingDiscountAdjustment.vue';
import BillingInlineProductSearch from '~/apps/erp/features/erp/shared/components/BillingInlineProductSearch.vue';
import BillingPaymentTerms from '~/apps/erp/features/erp/shared/components/BillingPaymentTerms.vue';
import { receiptEntryAmounts, receiptEntryTotals } from '~/apps/erp/features/erp/shared/utils/receipt-entry-amounts';
const queryClient = useQueryClient();
const currentRequestIds = ref({});
const useAuth = () => companyScope.auth;
const { selectOwnerAndReload } = useOrganizationActions();
const route = useRoute();
const removedServiceUnitIds = ref([]), isServiceUnitsOpen = ref(false);
watch(afterSales.enabled, enabled => {
  if (!enabled) { removedServiceUnitIds.value = []; isServiceUnitsOpen.value = false; }
});
const toast = useToast();
const { printBill } = usePrint();
const router = useRouter();
const isTaxIncluded = useAuth().session.value?.isTaxIncluded;
const isUserTrackIncluded = ref(useAuth().session.value?.isUserTrackIncluded);
const showUnitColumn = computed(() => {
  const units = useAuth().session.value?.variantInputs?.unit
  return Array.isArray(units) && units.length > 1
})
const showCostColumn = computed(() =>
  useAuth().session.value?.role === 'admin' && useAuth().session.value?.isCostIncluded === true
)
const isSavingAcc = ref(false);
const issalesReturnModelOpen = ref(false);
const paymentOptions = ['Cash', 'UPI', 'Card', 'Bank', 'Cheque', 'Credit']
const date = ref(new Date().toISOString());
const invoiceDueDate=ref(''), invoiceTerms=ref(''), invoiceReference=ref('');
const customerNotes = ref(''), termsAndConditions = ref(''), isNotesOpen = ref(false);
const billMenuItems = [[{ label: 'Notes', icon: 'i-heroicons-document-text', click: () => { isNotesOpen.value = true } }]];
const parentUserCode = ref(null);
const parentUserId = ref(null);
const parentUserName = ref(null);
const discount = ref(0);
const adjustment = ref(0);
const couponValue = ref(0);
const clientFound = ref(false);
const couponFound = ref(false);
const couponLoaded = ref(false);
const selectedCouponId = ref("");
const selectedCouponOnbill = ref(null)
const printModel = ref(false);
const isClientLoading = ref(false)

const returnAmt = computed(() => {
  return items.value.reduce((sum, item) => {
    if (item.return) {
      const itemTotal = (item.qty || 1) * (item.rate || 0);
      return sum + itemTotal;
    }
    return sum;
  }, 0);
});


const subtotal = computed(() => {
  return items.value.reduce((sum, item) => {
    const itemTotal = (item.qty || 1) * (item.rate || 0);
    return item.return ? sum - itemTotal : sum + itemTotal;
  }, 0);
});


const grandTotal = computed(() => {
  const baseTotal = items.value.reduce((sum, item) => {
    const itemValue = item.value || 0;
    return item.return ? sum - itemValue : sum + itemValue;
  }, 0);

  return billTotal(baseTotal, discount.value, adjustment.value, redeemedAmt.value);
});





const loadingStates = ref([]);
const redeemedAmt = ref(0);
const isRedeemPoint = ref(false);
const skipPoints = ref(false);
const redeeming = ref(false);
const redeemedPoints = ref(0);
const isAlreadyRedeemPoint = ref(false);
const paymentMethod = ref(null);
const voucherNo = ref('');
const phoneNo = ref('');
const clientName = ref('');
const points = ref(0);
const baseDisplayPoints = ref(0);
const clientId = ref('');
const oldClientId = ref('');
const scannedBarcode = ref("");
const categoryStore = useCategoryStore()
const userStore = useUserStore()
let printData = {}
const isSaving = ref(false);
const showSplitModal = ref(false)
const tempSplits = ref({})
const isMobile = ref(false);
const splitPayments = ref([])
const barcodeInputs = ref([]);
const categoryInputs = ref([]);
const nameInputs = ref([]);
const qtyInputs = ref([]);
const rateInputs = ref([]);
const discountInputs = ref([]);
const taxInputs = ref([]);
const userInputs = ref([]);
const discountref = ref();
const saveref = ref();
const isOpen = ref(false);
const isClientAddModelOpen = ref(false);
const isProductSearchOpen = ref(false);
const showClientSuggestions = ref(false);
const account = ref({
    name: '',
    phone:'',
    street: '',
    locality: '',
    city: '',
    state: '',
    pincode: '',
});
const selected = ref(null);
const creditPartySelected = computed(() => Boolean(parseCreditParty(selected.value).id))
const pastBillPoints = ref(0);
const originalRedeemedPoints = ref(0);
const pointsValue = Number(useAuth().session.value?.pointsValue || 0);
const isDeleteModalOpen = ref(false)
const isBillDeleteModalOpen = ref(false)
const billDeleteConfirmRef = ref(null)
const billDeleteCancelRef = ref(null)
watch(isBillDeleteModalOpen, async (val) => {
  if (val) {
    await nextTick()
    // Focus the Delete (Yes) button by default when the modal opens
    billDeleteConfirmRef.value?.$el?.focus()
  }
})
const focusBillDeleteConfirm = () => billDeleteConfirmRef.value?.$el?.focus()
const focusBillDeleteCancel = () => billDeleteCancelRef.value?.$el?.focus()
const deletingRowIdentity = ref({})


const { selectedAction, actionItems, allowedReceiptActions, saveActionSuffix } = useBillReceiptActions(
  salePreferences ? salePreferences.preferences?.billPolicy?.receiptActions : ['none'],
  () => allows('shareSalesReceipts'),
)

const computeBillPoints = (total) =>
  pointsValue > 0 ? Math.round(Number(total || 0) / pointsValue) : 0

const resetRedeemState = () => {
  redeemedPoints.value = 0
  redeemedAmt.value = Number(couponValue.value || 0)
  isRedeemPoint.value = false
  skipPoints.value = false
  points.value = Math.max(0, baseDisplayPoints.value)
}

const setDisplayedPointsFromServer = (serverPoints) => {
  const rawPoints = Number(serverPoints || 0)
  if (clientId.value && clientId.value === oldClientId.value) {
    baseDisplayPoints.value = Math.max(0, rawPoints - pastBillPoints.value + Number(originalRedeemedPoints.value || 0))
  } else {
    baseDisplayPoints.value = Math.max(0, rawPoints)
  }
  points.value = Math.max(0, baseDisplayPoints.value - Number(redeemedPoints.value || 0))
}

const revertRedeemedPointsForCurrentClient = async () => {
  if (!clientId.value || redeemedPoints.value <= 0) return
  // Edit flow: do not mutate server points before save.
  // Just reset local redeemed state and keep baseline points intact.
  resetRedeemState()
}

const items = ref([
  { id:'', variantId:'',sn: 1, barcode: '',category:[], size:'', unit:'', item: '', qty: 1,rate: 0, discount: 0, tax: 0, value: 0, cost: 0,sizes:{}, totalQty:0,return:false, userCode:null, userId:null, user:null },
]);
const serialRegistration = useBillingSerialNumbers(items, clientId, afterSales.enabled, companyScope.companyId, $fetch);
const serviceCustomerRequired = serialRegistration.required;
const serviceUnits = serialRegistration.serviceUnits;
const returnedServiceUnitIds = serialRegistration.returnedUnitIds;


const result = ref('')
const showCamera = ref(false)
const videoRef = ref(null)

const requestCameraAccess = async () => {
  try {
    await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { exact: 'environment' },
      },
    })
    console.log('✅ Camera permission granted')
  } catch (err) {
    console.error('🚫 Error accessing camera:', err)
    toast.add({
      title: 'Camera Access Blocked',
      description:
        'Unable to access camera. Please allow permission from your browser settings.',
      color: 'red',
    })
  }
}

const askCameraPermission = async () => {
  if (!('permissions' in navigator)) return requestCameraAccess()

  try {
    const res = await navigator.permissions.query({ name: 'camera' })
    if (res.state === 'granted') {
      console.log('✅ Camera already granted')
    } else {
      requestCameraAccess()
    }
  } catch (e) {
    console.warn('❗Permissions API error:', e)
    requestCameraAccess()
  }
}

const startCamera = async () => {
  await askCameraPermission()

  result.value = ''
  showCamera.value = true

  try {
    await nextTick()

    Quagga.init(
      {
        inputStream: {
          type: 'LiveStream',
          target: videoRef.value,
          constraints: {
            facingMode: 'environment',
          },
        },
        locator: {
          patchSize: 'medium',
          halfSample: true,
        },
        decoder: {
          readers: ['code_128_reader', 'ean_reader', 'ean_8_reader'],
        },
        locate: true,
      },
      (err) => {
        if (err) {
          console.error('Quagga init error:', err)
          toast.add({
            title: 'Camera Error',
            description: 'Unable to start the camera. Check camera permissions and try again.',
            color: 'red',
          })
          return
        }
        Quagga.start()
        console.log('📷 Quagga started')
      }
    )

    Quagga.onDetected((data) => {
      const scanned = data?.codeResult?.code
      if (!scanned) return

      result.value = scanned
      console.log('📦 Scanned:', result.value)

      const lastIndex = items.value.length - 1
      if (lastIndex >= 0) {
        items.value[lastIndex].barcode = result.value
        fetchItemData(result.value, lastIndex)
         addNewRow(lastIndex,true)  
      }

      stopCamera()
    })
  } catch (err) {
    console.error('Camera access error:', err)

    if (err.name === 'NotAllowedError') {
      toast.add({
        title: 'Camera Permission Denied',
        description: 'Please allow camera access in your browser settings.',
        color: 'red',
        icon: 'i-heroicons-exclamation-triangle',
      })
    } else if (err.name === 'NotFoundError') {
      toast.add({
        title: 'No Camera Found',
        description: 'We could not detect a camera on this device.',
        color: 'orange',
        icon: 'i-heroicons-video-camera-slash',
      })
    } else {
      toast.add({
        title: 'Unexpected Error',
        description:
          'Unable to access the camera. Check camera permissions and try again.',
        color: 'gray',
        icon: 'i-heroicons-bug-ant',
      })
    }

    stopCamera()
  }
}

const stopCamera = () => {
  try {
    Quagga.stop()
    Quagga.offDetected()
    result.value = ''
  } catch (e) {
    console.warn('⚠️ Error while stopping Quagga:', e)
  }
  showCamera.value = false
}


const scannerResult = ref('')

const scanCode128 = async () => {
  try {
    const result =
      await CapacitorBarcodeScanner.scanBarcode({
        hint: CapacitorBarcodeScannerTypeHint.CODE_128, // ✅ Only Code 128
        scanInstructions: 'Align barcode within the frame',
      })

    if (result.ScanResult) {
        const pattern = /^\d+[A-Z]\d{6}$/ // required format

        if (!pattern.test(result.ScanResult)) {
            toast.add({
              title: 'Scanned Barcode Is Invalid!',
              color: 'red',
            });
          return
        }
      scannerResult.value = result.ScanResult

      // Example: update last item
      const lastIndex = items.value.length - 1
      if (lastIndex >= 0) {
        items.value[lastIndex].barcode = scannerResult.value
        fetchItemData(scannerResult.value, lastIndex)
        addNewRow(lastIndex, true)
      }
    }
  } catch (err) {
    console.error('🚫 Scan error:', err)
  }
}

const handleScan = () => {
  if (Capacitor.isNativePlatform()) {
    scanCode128()
  } else {
    startCamera()
  }
}




// The date field is bound to a plain string instead of a computed with a setter:
// a native date input emits '' on every keystroke until all three segments are
// filled, so committing on `input` either threw (invalid date) or wiped the bill
// date mid-typing. Here the input keeps its own value and only commits a
// complete, valid date on change/blur; anything else snaps back to the last
// good value. `toDateInputValue` works in local time so the day shown here
// matches the day shown in the sales list.
const dateInput = ref(toDateInputValue(date.value))

watch(date, (val) => {
  dateInput.value = toDateInputValue(val)
})

const commitDateInput = () => {
  const updated = applyDateInputValue(date.value, dateInput.value)
  if (updated) date.value = updated
  else dateInput.value = toDateInputValue(date.value)
}


const columns = computed(() => [
  { key: 'sn', label: 'S.N' },
  { key: 'barcode', label: 'BAR CODE' },
  { key: 'category', label: 'CATEGORY' },
  { key: 'name', label: 'NAME' },
  { key: 'rate', label: 'RATE' },
  { key: 'qty', label: 'QTY' },
  ...(showUnitColumn.value ? [{ key: 'unit', label: 'UNIT' }] : []),
  { key: 'discount', label: 'DISC %' },
  ...(isUserTrackIncluded.value ? [{ key: 'user', label: 'User' }] : []),
  { key: 'tax', label: 'TAX%' },
  ...(showCostColumn.value ? [{ key: 'cost', label: 'COST' }] : []),
  { key: 'value', label: 'VALUE' },
  { key: 'actions', label: '' },
]);


const resizableTable = ref(null); // Reference to the table element
const billingTableStyle = useBillingTableLayout(resizableTable);

let isResizing = false;
let startX = 0;
let startWidth = 0;
let columnIndex = 0;



watch(selected, (newSelected) => {
  if (String(newSelected || '').startsWith('__')) selected.value = null
})


watch(items, async () => {
  for (let index = 0; index < items.value.length; index++) {
    const item = items.value[index];
    const isServiceCharge = item._serviceCharge && !item.variantId && !item.id;
    
    // ---------- Step 1: Calculate discounted rate ----------
    let discountedRate = item.rate;

    const discount = !isNaN(Number(item.discount)) ? Number(item.discount) : 0;

    if (discount < 0) {
      discountedRate -= Math.abs(discount);
    } else {
      discountedRate -= (discountedRate * discount) / 100;
    }

    // ---------- Step 2: Update tax according to value/qty ----------

   

    if (item.category[0]?.id && !isServiceCharge) {
      const category = categoryStore.getCategoryById(item.category[0].id)
      // Subcategory tax takes priority over category tax when configured
      const sub = item._subcategory || null
      const taxSource = (sub && (sub.fixedTax != null || sub.taxBelowThreshold != null)) ? sub : category

      if( taxSource){
        const { taxType, fixedTax, thresholdAmount, taxBelowThreshold, taxAboveThreshold } = taxSource;
      if (taxType === 'FIXED') {
        item.tax = fixedTax ?? 0;
      } else {
        const effectiveValue = item.value / (item.qty || 1); // avoid division by zero

        if (effectiveValue > thresholdAmount) {
          item.tax = taxAboveThreshold ?? 0;
        } else {
          item.tax = taxBelowThreshold ?? 0;
        }
      }
      }
    }

    
    // ---------- Step 3: Calculate base value ----------
    let baseValue = discountedRate * item.qty;
    
    if (!isTaxIncluded && !isServiceCharge) {
      baseValue += (baseValue * item.tax) / 100;
    }

    item.value = baseValue;
  }
}, { deep: true });

const tQty = computed(() =>
  items.value.reduce((sum, item) => {
    if (item.barcode || item.name || item.category.length > 0) {
      return sum + item.qty
    }
    return sum
  }, 0)
)



const startResize = (index, event) => {
  isResizing = true;
  columnIndex = index;
  startX = event.clientX;
  startWidth = resizableTable.value.querySelectorAll('th')[index].offsetWidth;

  document.addEventListener('mousemove', handleResize);
  document.addEventListener('mouseup', stopResize);
};

const handleResize = (event) => {
  if (!isResizing) return;

  const currentX = event.clientX;
  const deltaX = currentX - startX;
  const newWidth = startWidth + deltaX;

  // Update the width of the column
  const th = resizableTable.value.querySelectorAll('th')[columnIndex];
  th.style.width = `${newWidth}px`;

  // Update the width of the corresponding cells
  const tds = resizableTable.value.querySelectorAll(`td:nth-child(${columnIndex + 1})`);
  tds.forEach((td) => {
    td.style.width = `${newWidth}px`;
  });
};

const stopResize = () => {
  isResizing = false;
  document.removeEventListener('mousemove', handleResize);
  document.removeEventListener('mouseup', stopResize);
};


const addNewRow = async (index,moveTonNextRow = true) => {
  const hasEmptyRow = items.value.some(item => {
    return !item.variantId?.trim() && !item.name?.trim() && !item.barcode?.trim() && !item.category?.length && item.qty > 0;
  });

  if (!hasEmptyRow) {
  items.value.push({
    id: '',
    variantId: '',
    sn: items.value.length + 1,
    barcode: '',
    category: [],
    size: '',
    name: '',
    qty: 1,
    rate: null,
    discount: null,
    tax: null,
    value: 0,
    cost: 0,
    sizes: {},
    totalQty: 0,
    return:false,
    userCode: parentUserCode.value,
    user: parentUserName.value,
    userId: parentUserId.value
  });
  }


  await nextTick();
  if(moveTonNextRow){
    const component = barcodeInputs.value[index + 1];
    const input = component?.$el?.querySelector("input");
    if (input) input.focus();
  }
};

function handleCategoryChange(category, rowIndex) {
  const isEmpty = !category || Object.keys(category).length === 0;

  if (!isEmpty) {
    rateInputs.value[rowIndex]?.$el?.querySelector('input')?.focus();
      addNewRow(rowIndex,false)
  }
}



const selectAllText = (index) => {
  const component = barcodeInputs.value[index];
  if (component?.$el) {
    const input = component.$el.querySelector("input");
    if (input) {
      input.select();
    }
  }
};


const deleteRowByIndex = (index) => {
  if (items.value.length <= 1) return

  items.value.splice(index, 1)
  items.value.forEach((item, i) => {
    item.sn = i + 1
  })

  const component = barcodeInputs.value[index - 1]
  if (component?.$el) {
    const input = component.$el.querySelector('input')
    if (input) {
      input.focus()
    } else {
      console.warn('Input element not found inside barcodeInputs:', component.$el)
    }
  } else {
    console.warn('Barcode input component is not available:', component)
  }
}

const removeRow = (event, index) => {
  const inputValue = event?.target?.value
  if (inputValue) return

  event?.preventDefault?.()
  deleteRowByIndex(index)
}


const clientSearchTerm = computed(() => String(phoneNo.value || '').trim())
const clientSearchDigits = computed(() => clientSearchTerm.value.replace(/\D/g, ''))
const companyClientMatches = ref([])
let currentClientSearchRequestId = 0

const fetchClientMatches = async (term) => {
  const trimmedTerm = String(term || '').trim()

  if (!trimmedTerm || bill.value?.isMarkit) {
    companyClientMatches.value = []
    return
  }

  const requestId = ++currentClientSearchRequestId
  isClientLoading.value = true

  try {
    const data = await $fetch('/api/bill/findManyClient', {
      query: { q: trimmedTerm },
    })

    if (requestId !== currentClientSearchRequestId) return
    companyClientMatches.value = Array.isArray(data) ? data : []
  } catch (error) {
    if (requestId === currentClientSearchRequestId) {
      companyClientMatches.value = []
    }
    console.error('Failed to fetch client matches:', error)
  } finally {
    if (requestId === currentClientSearchRequestId) {
      isClientLoading.value = false
    }
  }
}

const clientMatches = computed(() =>
  (companyClientMatches.value || []).map((row) => {
    const rawPhone = String(row.phone || '')
    const digits = rawPhone.replace(/\D/g, '')

    return {
      id: row.id,
      name: row.name || '',
      phone: digits.slice(-10) || digits,
      points: Number(row.points || 0),
    }
  })
)

const isClientLookupLoading = computed(() => isClientLoading.value)


const categories = ref([])


const getCategories = async () => {
  try {
    const companyId = useAuth().session.value?.companyId
    if (!companyId) {
      console.warn('companyId not ready yet')
      return
    }

    const data = await $fetch('/api/bill/findManyCategory', {
      method: 'GET',
      query: {
        companyId,
      },
    })

    categories.value = data ?? []
    console.log('Categories fetched:', categories.value)
  } catch (error) {
    console.error('Error fetching categories:', error)
  }
}





const bill = ref(null)
const canEdit = computed(() => !!bill.value && !bill.value.isMarkit && allows('editBill', bill.value.companyId))
const canCorrectPayment = computed(() => canEdit.value && !isSaving.value && allows('correctPayment', bill.value.companyId))
const hasSavedCredit = computed(() => bill.value?.paymentMethod === 'Credit' ||
  (bill.value?.paymentMethod === 'Split' && bill.value.splitPayments?.some(part => part.method === 'Credit' && Number(part.amount) > 0)))
const editPaymentOptions = computed(() =>
  [...new Set([...paymentOptions, 'Split', bill.value?.paymentMethod].filter(Boolean))]
    .map(value => ({
      label: value,
      value,
      disabled: (hasSavedCredit.value ? value !== bill.value?.paymentMethod : value === 'Credit') ||
        (value === 'Credit' && !creditPartySelected.value),
    }))
)
const paymentSelection = computed({
  get: () => showSplitModal.value ? 'Split' : paymentMethod.value,
  set: (value) => {
    if (!canCorrectPayment.value || !editPaymentOptions.value.some(option => option.value === value && !option.disabled)) return
    if (value === 'Split') openPaymentSplit()
    else paymentMethod.value = value
  },
})
const canDelete = computed(() => !!bill.value && !bill.value.isMarkit && allows('deleteBill', bill.value.companyId))

const fetchBill = async () => {
  dataLoading.value = true
  try {
    const record = await $fetch('/api/billEdit/findUniqueBill', {
      method: 'GET',
      query: {
        billId: route.params.salesId,
        companyId: useAuth().session.value?.companyId
      }
    })
    if (!await selectOwnerAndReload(record.companyId)) return
    // The bill watcher resolves saved category IDs when bill.value changes.
    // Load the owning company's options first so those selections are retained.
    await getCategories()
    bill.value = record
  } finally {
    dataLoading.value = false
  }
}



onMounted(async () => {
    await fetchBill()
});
const dataLoading = ref(true)
watch(bill, async (newBill) => {
  if (!newBill || !newBill.entries) return
  dataLoading.value = true
  /* ---------------- SPLIT PAYMENTS ---------------- */
  splitPayments.value = [...(newBill.splitPayments || [])]

  /* ---------------- CLIENT ---------------- */
  if (newBill.client?.id) {
    clientFound.value = true
  }

  /* ---------------- COUPON ---------------- */
  if (newBill.couponUsage?.[0]?.couponId) {
    couponFound.value = true
    selectedCouponId.value = {
      label: `${newBill.couponUsage[0].coupon.code} (${newBill.couponUsage[0].coupon.type})`,
      value: newBill.couponUsage[0].couponId
    }
  }

  /* ---------------- BASIC FIELDS ---------------- */
  const amounts = splitBillDiscount(newBill.discount, newBill.adjustment, newBill.discountType)
  discount.value = amounts.discount
  adjustment.value = amounts.adjustment
  selected.value = newBill.creditUserId
    ? `user:${newBill.creditUserId}`
    : (newBill.accountId ? `account:${newBill.accountId}` : null)
  clientId.value = newBill.client?.id || ''
  oldClientId.value = newBill.client?.id || ''
  clientName.value = newBill.client?.name
  phoneNo.value = newBill.client?.phone?.replace(/^\+91/, '') || ''
  paymentMethod.value = newBill.paymentMethod
  invoiceDueDate.value = newBill.dueDate || ''
  invoiceTerms.value = newBill.invoicePaymentTerms || ''
  invoiceReference.value = newBill.subject || ''
  customerNotes.value = newBill.notes || ''
  termsAndConditions.value = newBill.termsAndConditions || ''
  date.value = new Date(newBill.createdAt).toISOString()

  /* ---------------- POINTS ---------------- */
  pastBillPoints.value = Number(newBill.billPoints || 0)

  redeemedAmt.value +=
    Number(newBill.redeemedPoints || 0) +
    Number(newBill.couponValue || 0)
  redeemedPoints.value = Number(newBill.redeemedPoints || 0)
  isRedeemPoint.value = !!newBill.redeemedPoints
  couponValue.value = newBill.couponValue
  originalRedeemedPoints.value = Number(newBill.redeemedPoints || 0)

  const serverPoints = newBill.client?.companies?.[0]?.points ?? 0
  setDisplayedPointsFromServer(serverPoints)

  /* ---------------- ITEMS ---------------- */
  items.value = newBill.entries.map((entry, index) => ({
    entryId: entry.id || '',
    id: entry.item?.id || '',
    variantId: entry.variant?.id || '',
    _serviceCharge: newBill.isServiceInvoice === true && !entry.item?.id && !entry.variant?.id,
    sn: index + 1,
    name: entry.name || '',
    barcode: entry.barcode || '',
    category: categories.value.filter(c => c.id === (entry.categoryId || (newBill.isServiceInvoice && !entry.item?.id && !entry.variant?.id ? newBill.serviceChargeCategory?.id : null))),
    categoryName: entry.categoryName || '',
    categoryHsn: entry.categoryHsn || '',
    size: entry.item?.size || '',
    unit: entry.variant?.unit || '',
    sizes: entry.sizes || null,
    qty: entry.qty || 1,
    rate: entry.rate || 0,
    discount: entry.discount || 0,
    tax: entry.tax || 0,
    value: entry.value || 0,
    cost: Number(entry.variant?.pprice || 0),
    return: entry.return || false,
    user: entry.userName || null,
    userId: entry.userId || null
  }))

  /* ---------------- EMPTY ROW ---------------- */
  items.value.push({
    id: '',
    variantId: '',
    sn: items.value.length + 1,
    barcode: '',
    category: [],
    size: '',
    unit: '',
    name: '',
    qty: 1,
    rate: 0,
    discount: 0,
    tax: 0,
    value: 0,
    cost: 0,
    sizes: {},
    totalQty: 0,
    return: false
  })

  await nextTick()

  const component = barcodeInputs.value?.[items.value.length - 1]
  const input = component?.$el?.querySelector?.('input')
  input?.focus()

  /* ---------------- TABLE WIDTH FIX ---------------- */
  const ths = resizableTable.value?.querySelectorAll?.('th') || []
  ths.forEach(th => {
    th.style.width = `${th.offsetWidth}px`
  })
  dataLoading.value = false
})


const fetchEntriesToDelete = async () => {
  const excludeEntryIds = items.value
    .filter(item => item.entryId)
    .map(item => item.entryId)

  return await $fetch('/api/billEdit/findEntriesToDelete', {
    method: 'POST',
    body: {
      billId: route.params.salesId,
      companyId: useAuth().session.value?.companyId,
      excludeEntryIds
    }
  })
}



const handleEnterBarcode = (barcode,index) => {
 const pattern = /^\d+[A-Z]+\d{6}$/;
 let shortcut = null;
 try { shortcut = billingBarcodeShortcut(barcode); }
 catch (error) {
   toast.add({ title: 'Invalid barcode shortcut', description: error.message, color: 'red' });
   return;
 }
  if(!barcode){
    
    const component = discountref.value;
    const input = component.$el.querySelector("input");
    input.focus();
    input.select();
    
  }else{
    if(!pattern.test(barcode) && shortcut === null){
      const resolved = categoryStore.resolveShortCut(barcode)
      if (resolved?.category) {
        items.value[index].category = categories.value.filter(c => c.id === resolved.category.id)
        if (resolved.subcategory) {
          items.value[index].name = resolved.subcategory.name
          items.value[index].subcategoryId = resolved.subcategory.id
          items.value[index]._subcategory = resolved.subcategory
        } else {
          items.value[index].name = ''
          items.value[index].subcategoryId = null
          items.value[index]._subcategory = null
        }
      }
      items.value[index].barcode = '';
      const component = rateInputs.value[index];
      const input = component.$el.querySelector("input");
      input.select();
    }else{
    
      fetchItemData(barcode, index);
      addNewRow(index);
    }
  
}}

const handleEnterMainDiscount = () => {
  const component = saveref.value;
  const button = component.$el;
  button.focus();
};


const handleDeleteBill = async () => {
  if (!canDelete.value) return
  await $fetch('/api/billEdit/deleteBill', {
    method: 'POST',
    body: {
      billId: route.params.salesId,
      companyId: useAuth().session.value?.companyId
    }
  })

  router.push('/erp/sales')

  toast.add({
    title: 'Bill Deleted!',
    color: 'red'
  })
}



const fetchItemFromServer = async (barcode) => {
  try {
    if (!barcode) return null

    const data = await $fetch('/api/bill/findFirstItem', {
      query: { barcode },
    })

    return data ?? null
  } catch (error) {
    console.error('Error fetching item from server:', error)
    throw error
  }
}


const fetchItemData = async (barcode, index) => {
  if (!barcode || !items.value[index]) return

  loadingStates.value[index] = true
  const requestId = Symbol(barcode)
  currentRequestIds.value[index] = requestId

  try {
    const data = await fetchItemFromServer(barcode)
    console.log('Fetched item data:', data)

    // ❗ Ignore stale responses
    if (currentRequestIds.value[index] !== requestId) return

    if (data) {
      processItemResponse(data, index)
    } else {
      handleInvalidBarcode(index)
    }
  } catch (error) {
    console.error('Error fetching item:', error)

    if (currentRequestIds.value[index] === requestId) {
      toast.add({ title: 'Item lookup failed', description: billingErrorMessage(error, 'Unable to load the item. Please try again.'), color: 'red' })
    }
  } finally {
    if (currentRequestIds.value[index] === requestId) {
      loadingStates.value[index] = false
      delete currentRequestIds.value[index]
    }
  }
}

const processItemResponse = (itemData, index) => {
  if (!items.value[index]) return

  const categoryId = itemData.variant.product.categoryId

  items.value[index].id = itemData.id ?? ''
  items.value[index].barcode = itemData.barcode ?? items.value[index].barcode
  items.value[index].size = itemData.size ?? ''
  items.value[index].cost = itemData.variant?.pprice ?? 0

  items.value[index].name =
    `${itemData.variant.product.subcategory?.name ?? ''} ` +
    `${itemData.variant?.name ?? ''} ` +
    `${itemData.variant.product.name ?? ''}`

  items.value[index].category =
    categories.value.filter(c => c.id === categoryId)

  items.value[index].rate = itemData.variant?.sprice ?? 0
  items.value[index].discount =
    (itemData.variant?.dprice ?? 0) -
    (itemData.variant?.sprice ?? 0)

  items.value[index].tax = itemData.variant?.tax ?? 0
  items.value[index].totalQty = itemData.qty ?? 0
  items.value[index].sizes = itemData.variant?.sizes ?? null
  items.value[index].variantId = itemData.variant?.id ?? ''
}

const handleInvalidBarcode = (index) => {
  if (!items.value[index]) return

  items.value[index].barcode = ''

  toast.add({
    title: 'Barcode is invalid or item is empty!',
    color: 'red',
  })
}

const handleProductSelected = async (selectedItems) => {
  if (bill.value?.isMarkit) return
  for (const item of selectedItems || []) {
    if (!item.barcode) continue
    await addNewRow(items.value.length - 1, false)
    const index = items.value.findIndex(row =>
      !row.variantId?.trim() && !row.name?.trim() && !row.barcode?.trim() && !row.category?.length && row.qty > 0
    )
    items.value[index].barcode = item.barcode
    await fetchItemData(item.barcode, index)
    await addNewRow(index, false)
  }
}


const handleEdit = async () => {
  if (!canEdit.value) return
  if (isSaving.value) return
  isSaving.value = true;

  // Saving via keyboard/shortcut can happen before the date input blurs, so
  // flush whatever is currently typed in it first.
  commitDateInput();

  try {

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('No internet connection')
    }
    billDiscountValue(discount.value)
    billAdjustmentValue(adjustment.value)
    
    // 1. Validate and filter items
    const finalitems = items.value.filter(item =>
      item.name?.trim() || item.barcode?.trim() || item.category?.length > 0
    );

    if (Object.keys(currentRequestIds.value).length > 0) throw new Error('Please wait for all items to finish loading.')
    if (!useAuth().session.value?.companyId) throw new Error('Session expired. Please refresh and try again.')
    if (!Number.isFinite(Number(grandTotal.value))) throw new Error('Grand total is invalid. Check discount values.')
    if (!paymentMethod.value) throw new Error('Select a payment method before saving.')
    if (paymentMethod.value === 'Split' && !splitPayments.value?.length) throw new Error('Confirm the split payment breakdown before saving.')
    if (!bill.value?.invoiceCode && !parseCreditParty(selected.value).id &&
      (paymentMethod.value === 'Credit' || (paymentMethod.value === 'Split' &&
        splitPayments.value.some(part => part.method === 'Credit' && Number(part.amount) > 0))) &&
      (bill.value?.accountId || bill.value?.creditUserId || !hasSavedCredit.value)) {
      throw new Error('Select a credit account before saving a credit payment.')
    }
    if (!date.value || Number.isNaN(new Date(date.value).getTime())) throw new Error('Bill date is invalid.')

    if (finalitems.length === 0) {
      throw new Error(`No valid items to bill.`);
    }

    // 2. Validate each item has a category
    finalitems.forEach((item, index) => {
      if (!item.category || !item.category[0]?.id) {
        throw new Error(`No category in entry ${index + 1}`);
      }
      const qty = Number(item.qty ?? 1), rate = Number(item.rate ?? 0)
      if (!Number.isFinite(qty)) throw new Error(`Row ${index + 1}: qty is not a valid number`)
      if (!item.return && qty <= 0) throw new Error(`Row ${index + 1}: qty must be greater than 0`)
      if (!Number.isFinite(rate)) throw new Error(`Row ${index + 1}: rate is not a valid number`)
      if (rate < 0) throw new Error(`Row ${index + 1}: rate cannot be negative`)
    });


    const [entriesDelete] = await Promise.all([
      fetchEntriesToDelete(),
      serialRegistration.waitUntilReady(),
    ])

    // 4. Calculate bill points
    const newBillPoints = !clientId.value || skipPoints.value ? 0 : computeBillPoints(grandTotal.value)
    const billPoints = Number(newBillPoints || 0) - Number(pastBillPoints.value || 0)
  


    // 5. Prepare print data
    const preparedPrintData = {
      notes: customerNotes.value, termsAndConditions: termsAndConditions.value,
      companyId: bill.value.companyId || useAuth().session.value?.companyId,
      invoiceNumber: bill.value.invoiceNumber || '',
      date: new Date(date.value).toISOString(),
      phone:useAuth().session.value?.companyPhone,
      description:useAuth().session.value?.description,
      thankYouNote:useAuth().session.value?.thankYouNote,
      refundPolicy:useAuth().session.value?.refundPolicy,
      returnPolicy:useAuth().session.value?.returnPolicy,
      showUnit: showUnitColumn.value,
      entries: finalitems.map(entry => {
        let calculatedDiscount = 0;
        
        if (entry.discount < 0) {
          calculatedDiscount = entry.discount;
        } else if (entry.discount > 0) {
          calculatedDiscount = `${entry.discount}%`;
        } else {
          calculatedDiscount = 0;
        }

        return {
          description: entry.barcode || entry._serviceCharge ? entry.name : (entry.category[0]?.name || entry.categoryName || ''),
          hsn: entry.category[0]?.hsn || entry.categoryHsn || '',
          ...receiptEntryAmounts(entry),
          mrp: entry.rate,
          discount: calculatedDiscount,
          tax: entry.tax,
          size: entry.size,
          unit: entry.unit || 'Nos',
          barcode: entry.barcode,
        };
      }),
      subtotal: subtotal.value,
      discount: String(discount.value ?? ''),
      adjustment: billAdjustmentValue(adjustment.value),
      grandTotal: grandTotal.value,
      paymentMethod: paymentMethod.value,
      isTaxIncluded: useAuth().session.value?.isTaxIncluded || false,
      companyName: useAuth().session.value?.companyName || '',
      companyAddress: useAuth().session.value?.address || {},
      gstin: useAuth().session.value?.gstin || '',
      ...(paymentMethod.value === 'Split' && {
        splitPayments: splitPayments.value,
      }),
      accHolderName: useAuth().session.value?.accHolderName || '',
      upiId: useAuth().session.value?.upiId || '',
      clientName: clientName.value,
      clientPhone: phoneNo.value,
      availablePoints: Number(points.value) || 0,
      redeemedPoints: Number(redeemedPoints.value) || 0,
      couponValue: Number(couponValue.value) || 0,
      ...receiptEntryTotals(finalitems),
    };

    console.log(selected.value, 'selected account');
    // 6. Prepare request data for server
    if(serviceCustomerRequired.value&&!clientId.value)throw new Error('Select a client for warranty, guarantee or maintenance registration.')
    const requestData = {
      items: finalitems,
      entriesToDelete: entriesDelete || [],
      removedServiceUnitIds: removedServiceUnitIds.value,
      serviceUnits:serviceUnits.value,returnedServiceUnitIds:returnedServiceUnitIds.value,
      couponId: selectedCouponId.value?.value || null,
      billPoints,
      billData: {
        notes: customerNotes.value, termsAndConditions: termsAndConditions.value,
        id: route.params.salesId,
        subtotal: subtotal.value || 0,
        discount: billDiscountValue(discount.value),
        discountType: billDiscountValue(discount.value) < 0 ? 'flat' : 'percentage',
        adjustment: billAdjustmentValue(adjustment.value),
        grandTotal: grandTotal.value || 0,
        redeemedPoints: redeemedPoints.value || 0,
        couponValue:Number(couponValue.value) || 0,
        paymentMethod: paymentMethod.value,
        paymentStatus: bill.value?.paymentStatus,
        splitPayments: paymentMethod.value === 'Split' ? splitPayments.value : null,
        accountId: parseCreditParty(selected.value).kind === 'account' ? parseCreditParty(selected.value).id : null,
        creditUserId: parseCreditParty(selected.value).kind === 'user' ? parseCreditParty(selected.value).id : null,
        clientId: clientId.value ? clientId.value : '',
        date: new Date(date.value).toISOString(),
        companyId: useAuth().session.value?.companyId
      },
    }

    if (bill.value?.invoiceCode) Object.assign(requestData.billData,invoiceDetails({dueDate:invoiceDueDate.value,invoicePaymentTerms:invoiceTerms.value,subject:invoiceReference.value},date.value))
    // 7. Prepare for printing after the server transaction succeeds
    printData = preparedPrintData;

    // 8. Call server endpoint
    const result = await $fetch('/api/bill/update', {
      method: 'POST',
      body: requestData
    })
    printData.generatedCoupons = result?.generatedCoupons || []
    if (bill.value?.invoiceCode) {
      Object.assign(printData,{billingMode:'invoice',invoiceCode:bill.value.invoiceCode,
        ...invoiceDetails({dueDate:invoiceDueDate.value,invoicePaymentTerms:invoiceTerms.value,subject:invoiceReference.value},date.value),
        amountReceived:0,balanceDue:grandTotal.value,invoicePaymentStatus:'Unpaid'})
    }

    if (selectedAction.value === 'print') await print()
    else if (selectedAction.value === 'send') await send()
    else if (selectedAction.value === 'download') await download()

    // 9. Show success notification
    toast.add({
      title: 'Bill edited successfully!',
      color: 'green',
    });
    oldClientId.value = clientId.value
    pastBillPoints.value = newBillPoints
    originalRedeemedPoints.value = Number(redeemedPoints.value || 0)

    

  } catch (error) {
    console.error('Error updating bill', error);
    toast.add({
      title: 'Bill update failed!',
      description: billingErrorMessage(error, 'Unable to update the bill. Please try again.'),
      color: 'red',
    });
  }finally{
    isSaving.value = false
  }
};



const accounts = ref([])

function parseCreditParty(value) {
  if (!value || String(value).startsWith('__')) return { kind: null, id: null }
  const raw = String(value)
  if (raw.startsWith('account:')) return { kind: 'account', id: raw.slice('account:'.length) }
  if (raw.startsWith('user:')) return { kind: 'user', id: raw.slice('user:'.length) }
  return { kind: 'account', id: raw }
}

function formatCreditPartyOption(option) {
  if (option?.kind === 'header') return option.name
  return option?.name || ''
}


const getAccounts = async () => {
  try {
    const companyId = useAuth().session.value?.companyId
    if (!companyId) {
      console.warn('companyId not ready yet, skipping fetch')
      return
    }

    const data = await $fetch('/api/bill/findManyAccount', {
      method: 'GET',
      query: { companyId, includeUsers: true },
    })

    accounts.value = data ?? []
    console.log('Accounts fetched:', accounts.value)
  } catch (err) {
    console.error('Error fetching accounts:', err)
  } 
}

onMounted(async () => {
  await getAccounts()
})

const submitForm = async () => {
  isSavingAcc.value = true

  try {
    if (!account.value.name) {
      throw new Error('Please fill name')
    }

    const companyId = useAuth().session.value?.companyId
    if (!companyId) {
      throw new Error('Company not found')
    }

    await $fetch('/api/bill/createAccount', {
      method: 'POST',
      body: {
        name: account.value.name,
        phone: account.value.phone,
        companyId,
        address: {
          street: account.value.street,
          locality: account.value.locality,
          city: account.value.city,
          state: account.value.state,
          pincode: account.value.pincode,
        },
      },
    })

    toast.add({
      title: 'Account added!',
      id: 'modal-success',
    })
    await getAccounts()
    isOpen.value = false
  } catch (error) {
    toast.add({
      title: 'Account creation failed!',
      description: billingErrorMessage(error, 'Unable to add the account. Please try again.'),
      color: 'red',
    })
  } finally {
    isSavingAcc.value = false
  }
}

const print = async() => {
  try{
  printModel.value = false
  await printBill(printData)
  toast.add({
        title: 'Printing Success!',
        color: 'green',
      });
  }catch(err){
     printModel.value = true
      toast.add({
        title: 'Printing failed!',
        description: billingErrorMessage(err, 'Unable to print the receipt. Check your printer and try again.'),
        color: 'red',
      });
  }
}


const download = async() => {
  printModel.value = false
  try{
   const { generateThermalReceiptPDF } = await import('~/utils/thermal-receipt.client')
    const ress = await generateThermalReceiptPDF(printData,"receipt.pdf")
  toast.add({
        title: 'Download Success!',
        color: 'green',
      });
  }catch(err){
      printModel.value = true
      toast.add({
        title: 'Download failed!',
        description: billingErrorMessage(err, 'Unable to download the receipt. Please try again.'),
        color: 'red',
      });
  }
}

const send = async() => {
  if (!allows('shareSalesReceipts')) return
  printModel.value = false
  try{
    if(!printData?.clientPhone){
      throw new Error('Client phone number is missing')
    }
      const { shareReceiptPDF } = await import('~/utils/share-receipt.client')
      const receiptShare = await shareReceiptPDF(printData, String(bill.value?.id || route.params.salesId))
      const sent = await $fetch('/api/whatsapp/send-payment-template', {
        method: 'POST',
        body: {
          phone: printData.clientPhone,
          name: printData.clientName,
          billName: printData.companyName,
          amount: printData.grandTotal,
          paymentDate: printData.date,
          receiptId: receiptShare.receiptId,
          companyId: printData.companyId,
        },
      })
      if (!sent?.success) throw new Error(sent?.message || 'Could not send the receipt PDF. Please retry.')

  toast.add({
        title: 'Receipt Sent Success!',
        color: 'green',
      });
  }catch(err){
      printModel.value = true
      toast.add({
        title: 'Receipt failed to Sent!',
        description: billingErrorMessage(err, 'Unable to send the receipt. Please try again.'),
        color: 'red',
      });
  }
}





watch(
  items,
  (newItems) => {
    newItems.forEach((item, index) => {
      if (item.category.length > 1) {
        // Keep only the latest selected category
        const lastCategory = item.category[item.category.length - 1];
        items.value[index].category = [lastCategory];
      }
    });
  },
  { deep: true }
);



 
function openPaymentSplit() {
  if (!canCorrectPayment.value || !editPaymentOptions.value.some(option => option.value === 'Split' && !option.disabled)) return
  const current = splitPayments.value
  const methods = [...new Set([...paymentOptions, ...current.map(part => part.method)])]
  tempSplits.value = Object.fromEntries(methods
    .filter(method => hasSavedCredit.value || method !== 'Credit')
    .map(method => [
      method, { method, amount: current.find(part => part.method === method)?.amount ?? null },
    ]))
  showSplitModal.value = true
}

const totalSplitAmount = computed(() =>
  Object.values(tempSplits.value).reduce((sum, entry) => sum + Number(entry.amount || 0), 0)
)
const canConfirmSplit = computed(() => canCorrectPayment.value &&
  Object.values(tempSplits.value).every(entry => Number(entry.amount || 0) >= 0) &&
  (hasSavedCredit.value ? creditPartySelected.value && Number(tempSplits.value.Credit?.amount) > 0 : totalSplitAmount.value > 0) &&
  Math.round(totalSplitAmount.value * 100) === Math.round(grandTotal.value * 100)
)



const openClientSuggestions = () => {
  if (clientFound.value || bill.value?.isMarkit) return
  showClientSuggestions.value = Boolean(clientSearchTerm.value)
}

const findExactClientMatch = () => {
  const lowerSearch = clientSearchTerm.value.toLowerCase()
  const searchDigits = clientSearchDigits.value

  return clientMatches.value.find((match) => {
    const lowerName = String(match.name || '').trim().toLowerCase()
    const matchDigits = String(match.phone || '').replace(/\D/g, '')
    return lowerName === lowerSearch || (searchDigits && matchDigits === searchDigits)
  }) || null
}

const applySelectedClient = async (match) => {
  if (clientId.value && match?.id && match.id !== clientId.value) {
    await revertRedeemedPointsForCurrentClient()
  }

  clientFound.value = true
  clientName.value = match?.name || ''
  phoneNo.value = match?.phone || ''
  clientId.value = match?.id || ''
  setDisplayedPointsFromServer(match?.points ?? 0)
  showClientSuggestions.value = false
}


function submitSplitPayment() {
  if (!canConfirmSplit.value) return
  splitPayments.value = Object.values(tempSplits.value).filter(part => Number(part.amount) > 0)
  paymentMethod.value = 'Split'
  showSplitModal.value = false
}


const handleEnterPhone = async() => {
   if (!clientSearchTerm.value) return 'empty'
   if (isClientLookupLoading.value) return 'loading'

    const exactMatch = findExactClientMatch()
    if (exactMatch) {
      await applySelectedClient(exactMatch)
      return 'selected'
    }

    if (clientMatches.value.length === 1) {
      await applySelectedClient(clientMatches.value[0])
      return 'selected'
    }

    if (!clientMatches.value.length) {
      isClientAddModelOpen.value = true
      showClientSuggestions.value = false
      return 'create'
    }

    showClientSuggestions.value = true
    return 'ambiguous'
}

const handleClientSearchEnter = async () => {
  const result = await handleEnterPhone()
  showClientSuggestions.value = result === 'ambiguous' || result === 'loading'
}

const handleClientAdded = async (id,name,phone) => {
  if (clientId.value && id && id !== clientId.value) {
    await revertRedeemedPointsForCurrentClient()
  }
  clientFound.value = true
  clientName.value = name
  phoneNo.value = phone
  clientId.value = id
  points.value = 0
  showClientSuggestions.value = false
  isClientAddModelOpen.value = false;
};

const handleReturnData = ({ totalreturnvalue, returnedItems }) => {
  items.value = items.value.filter(item =>
      item.name?.trim() || item.barcode?.trim() || item.category?.length > 0
    );
    const baseIndex = items.value.length;

    returnedItems.forEach((item, i) => {
      item.sn = baseIndex + i + 1; // Ensure sn = position in array (1-based)
    });

    items.value.push(...returnedItems);
    addNewRow(items.value.length - 1);

};


async function updateUserDetails(index, user) {

  const userdetails = userStore.getuserByCode(user)

  if (userdetails) {
    console.log(userdetails)
    items.value[index].userCode = user
    items.value[index].user = userdetails.name || null
    items.value[index].userId = userdetails.id || null

  } else {
    items.value[index].user = null // Optional: clear name if user not found
     toast.add({
    title: 'user code invalid!',
    color: 'red',
  });
  }
}

async function updateParentUserDetails(user) {
  if (!user) {
    parentUserCode.value = null
    parentUserName.value = null
    parentUserId.value = null
    items.value = items.value.map((item) => ({
      ...item,
      userCode: null,
      user: null,
      userId: null
    }))
    return
  }

  const userdetails = userStore.getuserByCode(Number(user))

  if (userdetails) {
    parentUserCode.value = Number(user)
    parentUserName.value = userdetails.name || null
    parentUserId.value = userdetails.id || null
    items.value = items.value.map((item) => ({
      ...item,
      userCode: Number(user),
      user: userdetails.name || null,
      userId: userdetails.id || null
    }))
  } else {
    parentUserCode.value = null
    parentUserName.value = null
    parentUserId.value = null
    toast.add({
      title: 'user code invalid!',
      color: 'red',
    });
  }
}

const moveFocus = (currentRowIndex, currentField, direction) => {
  const baseFieldOrder = ['barcode', 'category', 'name', 'rate', 'qty', 'discount', 'tax'];
  const fieldOrder = isUserTrackIncluded ? [...baseFieldOrder.slice(0, 6), 'user', 'tax'] : baseFieldOrder;

  const currentFieldIndex = fieldOrder.indexOf(currentField);

  let nextRowIndex = currentRowIndex;
  let nextFieldIndex = currentFieldIndex;

  switch (direction) {
    case 'up':
      nextRowIndex = Math.max(0, currentRowIndex - 1);
      break;
    case 'down':
      nextRowIndex = Math.min(items.value.length - 1, currentRowIndex + 1);
      break;
    case 'left':
      nextFieldIndex = Math.max(0, currentFieldIndex - 1);
      break;
    case 'right':
      nextFieldIndex = Math.min(fieldOrder.length - 1, currentFieldIndex + 1);
      break;
  }

  // If we changed rows, keep the same column
  if (direction === 'up' || direction === 'down') {
    nextFieldIndex = currentFieldIndex;
  }

  focusInput(nextRowIndex, fieldOrder[nextFieldIndex]);
};

const focusInput = async (rowIndex, field) => {
  await nextTick();
  try {
    switch (field) {
      case 'barcode':
        barcodeInputs.value[rowIndex]?.$el?.querySelector('input')?.select();
        break;
      case 'category':
        categoryInputs.value[rowIndex]?.querySelector('button')?.focus();
        break;
      case 'name':
        nameInputs.value[rowIndex]?.$el?.querySelector('input')?.select();
        break;
      case 'qty':
        qtyInputs.value[rowIndex]?.$el?.querySelector('input')?.select();
        break;
      case 'rate':
        rateInputs.value[rowIndex]?.$el?.querySelector('input')?.select();
        break;
      case 'discount':
        discountInputs.value[rowIndex]?.$el?.querySelector('input')?.select();
        break;
      case 'user':
        if (isUserTrackIncluded) {
          userInputs.value[rowIndex]?.$el?.querySelector('input')?.select();
        }
        break;
      case 'tax':
        taxInputs.value[rowIndex]?.$el?.querySelector('input')?.select();
        break;
    }
  } catch (e) {
    console.error('Error focusing input:', e);
  }
};

const movecatgeory = (rowIndex) => {
  const td = categoryInputs.value[rowIndex];
  if (!td) return;

  const button = td.querySelector('button');
  if (!button) return;

  button.focus();
  button.click(); // Open the dropdown

  setTimeout(() => {
    const ul = td.querySelector('ul[role="listbox"]');
    if (!ul) return;

    // Set focus to the input inside the dropdown if available
    const comboInput = ul.querySelector('input[role="combobox"]');
    if (comboInput) {
      comboInput.focus();
    } else {
      ul.focus(); // fallback
    }

    // Add key listener to ul
    ul.addEventListener('keydown', function handler(e) {
      if (e.key === 'ArrowRight') {
        button.click(); 
        nameInputs.value[rowIndex].$el.querySelector('input')?.focus();
       
      
      }
    });
    ul.addEventListener('keydown', function handler(e) {
      if (e.key === 'ArrowLeft') {
        button.click(); 
        barcodeInputs.value[rowIndex].$el.querySelector('input').focus();
        requestAnimationFrame(() => {
          barcodeInputs.value[rowIndex].$el.querySelector('input').select();
        });
              
      
      }
    });
  }, 100); // enough time for dropdown to render
};

onMounted(() => {
  nextTick(() => {
    const input = barcodeInputs.value[0]?.$el?.querySelector('input');
    input?.focus();
  });
});

onMounted(() => {
  isMobile.value = window.innerWidth < 1024;
  window.addEventListener('resize', () => {
    isMobile.value = window.innerWidth < 1024;
  });
});


const newBill = () => {
  window.open(window.location.href, '_blank');
};


const handleDiscountEnter = (index) => {
  if (isUserTrackIncluded.value) {
    moveFocus(index, 'discount', 'right');
  } else {
    addNewRow(index);
  }
};

const handleRedeemPoints = async () => {
  redeeming.value = true;

  if (!clientId.value) {
    redeeming.value = false
    toast.add({
      title: 'Select a client first',
      color: 'red',
    })
    return
  }

  try {
    if (!isRedeemPoint.value) {
      const redeemablePoints = Math.min(points.value, grandTotal.value);
      if (redeemablePoints <= 0) {
        toast.add({
          title: 'No points available to redeem',
          color: 'red',
        })
        return
      }
      redeemedPoints.value = redeemablePoints;
      redeemedAmt.value = redeemablePoints + couponValue.value;
      isRedeemPoint.value = true
      points.value = Math.max(0, baseDisplayPoints.value - redeemedPoints.value)
    } else {
      if (redeemedPoints.value <= 0) {
        resetRedeemState()
        return
      }
      resetRedeemState()
    }
  } catch (error) {
    console.error('Error updating client points', error);
  }

  redeeming.value = false;
};


const handleClearClient = async () => {
  await revertRedeemedPointsForCurrentClient()
  clientId.value = '';
  clientName.value = '';
  points.value = 0;
  baseDisplayPoints.value = 0;
  phoneNo.value = '';
  redeemedAmt.value = 0;
  isRedeemPoint.value = false;
  clientFound.value = false;
  showClientSuggestions.value = false;
}

watch(phoneNo, (newValue, oldValue) => {
  if (newValue === oldValue) return
  if (clientFound.value || bill.value?.isMarkit) return
  showClientSuggestions.value = Boolean(String(newValue || '').trim())
})

watch(clientSearchTerm, (value) => {
  if (clientFound.value || bill.value?.isMarkit) return
  fetchClientMatches(value)
}, { immediate: true })

watch(isClientAddModelOpen, (val) => {
  if (val) {
    showClientSuggestions.value = false
  }
})

function isCouponEligible(coupon, orderValue, clientId) {
  const now = new Date();
  const clientUsage = coupon.couponUsage.filter(u => u.clientId === clientId).length;
  const clientAppearances = coupon.clients
    .filter(c => c.clientId === clientId)
    .reduce((sum, row) => sum + Math.max(0, Number(row?.usageLimit ?? 1) || 0), 0);
  if (!coupon.isActive) return false;
  if (now < new Date(coupon.startDate) || now > new Date(coupon.endDate)) return false;

  if (coupon.minOrderValue && orderValue < coupon.minOrderValue) return false;

  if (coupon.usageLimit !== null && coupon.timesUsed >= coupon.usageLimit) return false;

  if (coupon.perClientLimit !== null && clientUsage >= coupon.perClientLimit) {
    return false;
  }

  // Audience rules
  if (coupon.audienceType === 'SPECIFIC') {
    if (!coupon.clients.some(c => c.clientId === clientId)) {
      return false;
    }
  }

  if (coupon.audienceType === 'GENERATE') {
    // If client has no remaining generated balance, block
    if (clientAppearances <= 0) {
      return false;
    }
  }

  return true;
}


const couponQueryArgs = computed(() => {
  const now = new Date();
  return {
    where: {
      companyId: useAuth().session.value?.companyId,
      isActive: true,
      startDate: { lte: now },
      endDate: { gte: now },
    },
    include: {
      clients: { select: { clientId: true, usageLimit: true } },   // ✅ fix here
      couponUsage: { select: { clientId: true } },
    },
  }
});

const allCoupons = ref([])


const couponRefetch = async () => {
  try {
    const companyId = useAuth().session.value?.companyId
    if (!companyId) {
      console.warn('companyId not ready yet')
      return []
    }

    const data = await $fetch('/api/bill/findManyCoupon', {
      method: 'GET',
      query: {
        companyId,
      },
    })

    allCoupons.value = data ?? []
    return allCoupons.value
  } catch (error) {
    console.error('Error fetching coupons:', error)
    return []
  }
}




const eligibleCoupons = computed(() => {
  if (!clientId.value) return [];
  return (allCoupons.value || [])
    .filter(coupon => isCouponEligible(coupon, grandTotal.value, clientId.value))
    .map(coupon => {
      const clientUsageCount = coupon.couponUsage.filter(u => u.clientId === clientId.value).length;

      let usageInfo = '∞';
      if (coupon.perClientLimit !== null) {
        const remaining = coupon.perClientLimit - clientUsageCount;
        usageInfo = remaining > 0 ? `${remaining}` : '0';
      }
      if (coupon.audienceType === 'GENERATE') {
        usageInfo = `${coupon.clients
          .filter(c => c.clientId === clientId.value)
          .reduce((sum, row) => sum + Math.max(0, Number(row?.usageLimit ?? 1) || 0), 0)}`;
      }

      return {
        label: `${coupon.code} (${coupon.type}) - ${usageInfo}`,
        value: coupon.id,
      };
    });
});


function calculateDiscount(coupon, orderValue) {
  if (!coupon) return { discount: 0, finalAmount: orderValue };

  // 🎁 If Gift coupon → no calculation, just treat as 0 discount
  if (coupon.type === 'GIFT') {
    return 0;
  }

  let discount = 0;

  if (coupon.type === 'PERCENTAGE') {
    discount = (orderValue * (coupon.discountValue ?? 0)) / 100;

    // apply max discount cap if set
    if (coupon.maxDiscountAmount && discount > coupon.maxDiscountAmount) {
      discount = coupon.maxDiscountAmount;
    }
  }

  if (coupon.type === 'FLAT') {
    discount = coupon.discountValue ?? 0;
  }

  // Prevent discount > orderValue
  if (discount > orderValue) discount = orderValue;

 return Math.round(discount)
}

const giftCouponLineKey = 'couponGiftCouponId'

const isEmptyBillingRow = (row) =>
  !row?.variantId?.trim?.() &&
  !row?.name?.trim?.() &&
  !row?.barcode?.trim?.() &&
  !(row?.category?.length > 0)

const removeGiftCouponProduct = (couponId) => {
  const coupon = allCoupons.value?.find((candidate) => candidate.id === couponId)
  const giftBarcode = String(coupon?.giftBarcode || '').trim()
  const index = items.value.findIndex((row) =>
    row?.[giftCouponLineKey] === couponId ||
    (giftBarcode && row?.barcode === giftBarcode && Number(row?.discount) === 100)
  )
  if (index >= 0) {
    items.value.splice(index, 1)
    items.value.forEach((item, i) => { item.sn = i + 1 })
  }
}

const clearSelectedCoupon = () => {
  if (!selectedCouponId.value) return
  couponFound.value = false
  selectedCouponOnbill.value = null
  selectedCouponId.value = null
}

const addGiftCouponProduct = async (coupon) => {
  if (!coupon || coupon.type !== 'GIFT') return
  const barcode = String(coupon.giftBarcode || '').trim()
  if (!barcode) {
    toast.add({ title: 'Gift product barcode missing in coupon setup', color: 'red' })
    return
  }
  if (items.value.some((row) => row?.[giftCouponLineKey] === coupon.id)) return

  let index = items.value.findIndex(isEmptyBillingRow)
  if (index < 0) {
    await addNewRow(items.value.length - 1, false)
    index = items.value.findIndex(isEmptyBillingRow)
  }
  if (index < 0 || !items.value[index]) return

  items.value[index].barcode = barcode
  items.value[index][giftCouponLineKey] = coupon.id
  items.value[index].couponGiftCode = coupon.code

  await fetchItemData(barcode, index)

  if (items.value[index]?.variantId) {
    items.value[index][giftCouponLineKey] = coupon.id
    items.value[index].couponGiftCode = coupon.code
    items.value[index].qty = 1
    items.value[index].discount = 100
    await addNewRow(index, false)
    toast.add({ title: `Gift product added for coupon ${coupon.code}`, color: 'green' })
  }
}

watch(selectedCouponId,async (newSelectedCouponId, oldSelectedCouponId) => {
  if (newSelectedCouponId || oldSelectedCouponId) {
    await couponRefetch()
  }
  if (oldSelectedCouponId?.value && !dataLoading.value) removeGiftCouponProduct(oldSelectedCouponId.value)
  redeemedAmt.value = redeemedAmt.value - couponValue.value
  couponValue.value = 0

  if (newSelectedCouponId) {
    const chosen = allCoupons.value?.find(c => c.id === newSelectedCouponId?.value)
    if (chosen) {
      const result = calculateDiscount(chosen, grandTotal.value)
      couponValue.value = result
      redeemedAmt.value = redeemedAmt.value + result
      if (!dataLoading.value && chosen.type === 'GIFT') {
        await addGiftCouponProduct(chosen)
      }
      couponFound.value = true
    }
  } else {
    couponFound.value = false
  }
});


watch(
  [items, clientId],
  async ([newItems, newClientId], [oldItems, oldClientId]) => {
    if (!newItems || !newClientId) return
    if(selectedCouponId.value){
  redeemedAmt.value = redeemedAmt.value - couponValue.value;
  couponValue.value = 0;
  const chosen = allCoupons.value?.find(c => c.id === selectedCouponId.value.value);
  if (chosen) {
      const result = calculateDiscount(chosen, grandTotal.value);
      couponValue.value = result;
      redeemedAmt.value = redeemedAmt.value + result;
    }
}
    await couponRefetch()
  },{deep: true,immediate: true}
)


const couponModel = computed({
  get() {
    return selectedCouponOnbill.value ?? selectedCouponId.value
  },
  set(val) {
    selectedCouponOnbill.value = val
    selectedCouponId.value = val
  }
})


watch(() => companyScope.auth.session.value?.isUserTrackIncluded, value => { isUserTrackIncluded.value = value; });
</script>

<template>

  <UDashboardPanelContent class="billing-page p-1">
      <CompanyFormField toolbar />
      <BillingNotesModal v-model="isNotesOpen" v-model:notes="customerNotes" v-model:terms-and-conditions="termsAndConditions" :disabled="isSaving || bill?.isMarkit" />
    <div v-if="dataLoading" class="w-full flex justify-center items-center py-20">
          <UIcon
            name="i-heroicons-arrow-path-20-solid"
            class="animate-spin w-5 h-5 text-gray-500 mr-2"
          />
          <span>Loading data...</span>
        </div>
      <UCard v-else :style="billingTableStyle" :inert="isSaving"
    :ui="{
      base: 'billing-card flex flex-col',
      rounded: '',
      ring: 'ring-0 lg:ring-1 lg:ring-gray-200 lg:dark:ring-gray-800', // force no ring on mobile
      divide: 'divide-y divide-gray-200 dark:divide-gray-700',
      body: {
        padding: '',
        base: 'billing-card-body divide-y divide-gray-200 dark:divide-gray-700 z-10'
      },
      footer: {
        base: 'divide-y divide-gray-200 dark:divide-gray-700',
        padding: ''
      },
       header: {
        base: '',
        padding: ''
      }
    }"
  >
      <template #header>
      <UAlert v-if="serialRegistration.error.value" :title="serialRegistration.error.value" color="orange" class="m-2"><template #actions><UButton size="xs" variant="soft" @click="serialRegistration.load">Retry</UButton></template></UAlert>
        <div class="relative px-2">
      <div
        v-if="showCamera"
        ref="videoRef"
        class="w-full h-[200px] bg-black rounded-lg overflow-hidden"
      ></div>

      <!-- ❌ Close Camera Button -->
      <UButton
        v-if="showCamera"
        icon="i-heroicons-x-mark"
        size="xs"
        color="gray"
        variant="solid"
        class="absolute top-2 right-3 z-10"
        @click="() => { showCamera = false; stopCamera() }"
        :disabled="bill?.isMarkit"
      />
    </div>
     <div class="w-full flex flex-wrap gap-4  px-3 py-3 lg:hidden">
          <UButton color="blue" class="flex-1" block @click="newBill" :disabled="bill?.isMarkit">New</UButton>
          <UButton  :loading="isSaving" :icon="billSaveActionIcon(selectedAction)" ref="saveref" :aria-label="'Save' + saveActionSuffix" color="green" class="billing-save-button flex-1" block @click="handleEdit" @keydown.enter.prevent="handleEdit" :disabled="!canEdit">Save</UButton>
          <UButton class="flex-1" @click="issalesReturnModelOpen = true" block :disabled="bill?.isMarkit">Return</UButton>
        </div>
    
        <div  class="lg:hidden flex flex-row items-center justify-between lg:col-span-2 gap-2 py-2 px-2">
        <div class="flex-1 border border-primary-700 dark:border-primary-300 rounded-md">
          <div class="flex flex-col items-center justify-center py-3">
            <div class="text-s">Sub Total</div>
            <div class="text-primary-700 dark:text-primary-300 font-bold text-2xl leading-none">₹{{ subtotal.toFixed(2) }}</div>
          </div>
        </div>
            

          <!-- Grand Total Display -->
          <div class="flex-1 border border-green-700 dark:border-green-300 rounded-md">
          <div class="flex flex-col items-center justify-center py-3">
            <div class="text-s">Grand Total</div>
            <div class="text-green-700 dark:text-green-300 font-bold text-2xl leading-none ">₹{{ grandTotal.toFixed(2) }}</div>
          </div>
        </div>
        </div>
     
         <div class="billing-topbar flex flex-wrap items-end gap-2 text-sm py-2 px-2">
            <UInput
              v-model="dateInput"
              type="date"
              :aria-label="bill?.invoiceCode ? 'Invoice date' : 'Date'"
              class="flex-1 min-w-32 lg:flex-none lg:w-40"
              :disabled="bill?.isMarkit"
              @change="commitDateInput"
              @blur="commitDateInput"
            />
            <UInput
              v-if="isUserTrackIncluded"
              v-model="parentUserCode"
              type="number"
              label="User Code"
              placeholder="Enter user code"
              class="flex-1 min-w-32 lg:flex-none lg:w-40"
              @keydown.enter.prevent="updateParentUserDetails(parentUserCode)"
              @blur="updateParentUserDetails(parentUserCode)"
              :disabled="bill?.isMarkit"
            />
            <BillingInlineProductSearch
              :key="bill?.id"
              class="order-last w-full lg:order-none lg:flex-1 lg:basis-72 lg:max-w-xl"
              :disabled="isSaving || dataLoading || bill?.isMarkit"
              @selected="handleProductSelected([$event])"
            />
          <div class="ml-auto flex items-center gap-2">
            <UButton v-if="afterSales.enabled.value" icon="i-heroicons-shield-check" color="gray" variant="ghost" square title="Registered units" aria-label="Registered units" :disabled="isSaving || bill?.isMarkit" @click="isServiceUnitsOpen = true" />
            <span class="whitespace-nowrap text-xs text-gray-500 dark:text-gray-400">{{ bill?.invoiceCode || `Bill #${bill?.invoiceNumber ?? ''}` }}</span>
            <UButton v-if="isMobile || Capacitor.isNativePlatform()" color="primary" icon="i-heroicons-camera" aria-label="Scan barcode" title="Scan barcode" square @click="handleScan" :disabled="bill?.isMarkit" />
           <UButton
                color="primary"
                icon="i-heroicons-plus"
                aria-label="Add item"
                title="Add item"
                square
                @click="addNewRow(0,false)"
                :disabled="bill?.isMarkit"
              />
            <UDropdown :items="billMenuItems"><UButton icon="i-heroicons-ellipsis-horizontal" aria-label="Bill options" title="Bill options" :disabled="isSaving || bill?.isMarkit" /></UDropdown>
          </div>
        </div>

   <BillingInvoiceDetails v-if="bill?.invoiceCode && isMobile" v-model:due-date="invoiceDueDate" v-model:terms="invoiceTerms" :invoice-date="dateInput" :disabled="isSaving || bill?.isMarkit" :show-reference="false" />
   </template>

        <!-- Responsive table wrapper -->  
         
        <!-- Mobile layout with alternating colors -->
        <div  v-if="isMobile" class="block lg:hidden space-y-4 py-1 px-2">
          <div
            v-for="(row, index) in items"
            :key="row.sn"    
            :class="[
              'p-4 text-sm space-y-3',   
              index % 2 === 0 
                ? 'bg-gray-300 dark:bg-zinc-700'  // Even rows
                : 'bg-gray-100 dark:bg-zinc-900'     // Odd rows
            ]"
          >
            <!-- SN, Name, Value row -->
            <div class="flex justify-between text-gray-800 dark:text-gray-200 font-medium">
              <span  :class="{ 'text-red-600': row.return }">SN: {{ row.sn }}</span>
              <span  :class="{ 'text-red-600': row.return }">{{ row.name }}</span>
              <span v-if="showCostColumn" :class="{ 'text-red-600': row.return }">₹{{ row.cost }}</span>
              <span  :class="{ 'text-red-600': row.return }">₹{{ row.value }}</span>
              <div class="flex items-center gap-1"><BillingSerialNumbers v-if="afterSales.enabled.value" :item="row" :covered="serialRegistration.isCovered(row)" :owned="serialRegistration.owned.value" v-model:returned-unit-ids="returnedServiceUnitIds" :disabled="isSaving || bill?.isMarkit" @details="details => serialRegistration.setDetails(row, details)" /><UButton icon="i-heroicons-trash" color="red" variant="ghost" size="xs" aria-label="Delete row" :disabled="isSaving || bill?.isMarkit" @click="() => { isDeleteModalOpen = true; deletingRowIdentity = { index, sn: row.sn }; }" /></div>
            </div>

            <!-- Row 1: Barcode | Qty | Discount -->
            <div class="grid grid-cols-3 gap-2">
              <UInput
                v-model="row.barcode"
                placeholder="Barcode"
                size="sm"
                ref="barcodeInputs"
                :color="row.return ? 'red' : undefined"
                @focus="selectAllText(index)"
                @keydown.delete="removeRow($event, index)"
                @keydown.enter.prevent="handleEnterBarcode(row.barcode, index)"
                :disabled="bill?.isMarkit"
              />
              <UInput
                v-model="row.rate"
                ref="rateInputs"
                placeholder="Rate"
                type="number"
                size="sm"
                :color="row.return ? 'red' : undefined"
                @keydown.enter="moveFocus(index, 'rate', 'right')"
                :disabled="bill?.isMarkit"
              />
              
              <UInput
                v-model="row.discount"
                :color="row.return ? 'red' : undefined"
                placeholder="Discount"
                ref="discountInputs" 
                type="text"
                inputmode="decimal"
                pattern="^-?[0-9]*[.,]?[0-9]*$"
                size="sm"
                @keydown.enter="addNewRow(index)"
                :disabled="bill?.isMarkit"
              />
            </div>

            <!-- Row 2: Category | Qty | Unit | Tax -->
            <div :class="showUnitColumn ? 'grid grid-cols-4 gap-2' : 'grid grid-cols-3 gap-2'">
              <USelectMenu
                v-model="row.category"
                :options="categories"
                option-attribute="name"
                :color="row.return ? 'red' : undefined"
                @update:modelValue="() => handleCategoryChange(row.category, index)"
                track-by="id"
                multiple
                searchable
                placeholder="Category"
                :disabled="bill?.isMarkit"
              >
                <template #label>
                  <span v-if="row.category.length">{{ row.category.map(c => c.name).join(', ') }}</span>
                  <span v-else class="text-gray-400">Category</span>
                </template>
              </USelectMenu>
              <UInput
                v-model="row.qty"
                placeholder="Qty"
                ref="qtyInputs" 
                type="number"
                size="sm"
                :color="row.return ? 'red' : undefined"
                @keydown.enter="moveFocus(index, 'qty', 'right')"
                :disabled="bill?.isMarkit"
              />
              <div v-if="showUnitColumn" class="flex items-center px-2 text-sm text-gray-500 dark:text-gray-400">
                {{ row.unit || 'Nos' }}
              </div>

              <UInput
                v-model="row.tax"
                ref="taxInputs"
                placeholder="Tax"
                type="number"
                size="sm"
                :color="row.return ? 'red' : undefined"
                @keydown.enter="addNewRow(index)"
                :disabled="bill?.isMarkit"
              />
            </div>
          </div>
        </div>

        <!-- Desktop table layout -->   
        <div v-else class="billing-table-scroll p-3 hidden lg:block relative">
          <table class="divide-y divide-gray-50 dark:divide-gray-800 w-full" ref="resizableTable">
            <thead class="">
              <tr>
                <th
                  v-for="(column, index) in columns"
                  :key="column.key"
                  class="px-2 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider relative"
                >
                  {{ column.label }}
                  <!-- Draggable divider -->
                  <div
                    v-if="index < columns.length - 1"
                    class="absolute right-0 top-0 bottom-0 b-w cursor-col-resize dark:bg-gray-800 hover:bg-blue-300"
                    @mousedown="startResize(index, $event)"
                  ></div>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-50 dark:divide-gray-800">
              <tr v-for="(row, index) in items" :key="row.sn">
                <td class="py-1 whitespace-nowrap">
                  {{ row.sn }}
                </td>
                <td class="py-1 whitespace-nowrap">
                  <UInput
                    v-model="row.barcode"
                    ref="barcodeInputs"
                    enterkeyhint="enter"
                    size="sm"
                    :loading="loadingStates[index] || false"
                    :color="row.return ? 'red' : undefined"
                    @focus="selectAllText(index)"
                    @keydown.delete="removeRow($event, index)"
                    @keydown.enter.prevent="handleEnterBarcode(row.barcode, index)"
                    @keydown.up.prevent="moveFocus(index, 'barcode', 'up')"
                    @keydown.down.prevent="moveFocus(index, 'barcode', 'down')"
                    @keydown.left.prevent="moveFocus(index, 'barcode', 'left')"
                    @keydown.right.prevent="moveFocus(index, 'barcode', 'right')"
                    :disabled="bill?.isMarkit"
                  />
                </td>
                <td class="py-1 whitespace-nowrap"  ref="categoryInputs">
                  <USelectMenu  
                    v-model="row.category" 
                    @update:modelValue="() => handleCategoryChange(row.category, index)"
                    :options="categories" 
                    option-attribute="name"  
                    option-key="id" 
                    track-by="id"
                    multiple 
                    searchable
                    :color="row.return ? 'red' : undefined"
                    searchable-placeholder="Search a Category..."
                    @keydown.up.prevent="moveFocus(index, 'category', 'up')"
                    @keydown.down.prevent="moveFocus(index, 'category', 'down')"
                    @keydown.left.prevent="movecatgeory(index)"
                    @keydown.right.prevent="movecatgeory(index)"
                    @keydown.enter.prevent="movecatgeory(index)"
                    :disabled="bill?.isMarkit"
                  >
                    <template #label>
                      <span v-if="row.category.length" class="truncate">
                        {{ row.category.map(item => item.name).join(', ') }}
                      </span>
                      <span v-else>Select Category</span>
                    </template>
                    <template  #option="{ option: category }">
                      <span class="truncate">{{ category.name }}</span>
                    </template>
                  </USelectMenu>
                </td>
                <td class="py-1 whitespace-nowrap">
                  <UInput 
                    v-model="row.name" 
                    ref="nameInputs"
                    size="sm"  
                    :color="row.return ? 'red' : undefined"
                    @keydown.enter="addNewRow(index)"
                    @keydown.up.prevent="moveFocus(index, 'name', 'up')"
                    @keydown.down.prevent="moveFocus(index, 'name', 'down')"
                    @keydown.left.prevent="moveFocus(index, 'name', 'left')"
                    @keydown.right.prevent="moveFocus(index, 'name', 'right')"
                    :disabled="bill?.isMarkit"
                  />
                </td>
                <td class="py-1 whitespace-nowrap">
                  <UInput 
                    v-model="row.rate" 
                    type="number" 
                    ref="rateInputs"
                    size="sm"  
                    :color="row.return ? 'red' : undefined"
                    @keydown.enter="moveFocus(index, 'rate', 'right')"
                    @keydown.up.prevent="moveFocus(index, 'rate', 'up')"
                    @keydown.down.prevent="moveFocus(index, 'rate', 'down')"
                    @keydown.left.prevent="moveFocus(index, 'rate', 'left')"
                    @keydown.right.prevent="moveFocus(index, 'rate', 'right')"
                    :disabled="bill?.isMarkit"
                  />
                </td>
    <td class="py-1 whitespace-nowrap">
      <UInput 
        v-model="row.qty"  
        ref="qtyInputs" 
        type="number" 
                    size="sm"  
                    :color="row.return ? 'red' : undefined"
                    @keydown.enter="moveFocus(index, 'qty', 'right')"
                    @keydown.up.prevent="moveFocus(index, 'qty', 'up')"
                    @keydown.down.prevent="moveFocus(index, 'qty', 'down')"
        @keydown.left.prevent="moveFocus(index, 'qty', 'left')"
        @keydown.right.prevent="moveFocus(index, 'qty', 'right')"
        :disabled="bill?.isMarkit"
      />
    </td>
    <td v-if="showUnitColumn" class="py-1 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
      {{ row.unit || 'Nos' }}
    </td>
    <td class="py-1 whitespace-nowrap">
      <UInput 
        v-model="row.discount" 
                  type="number"
                  ref="discountInputs" 
                  size="sm"
                  :color="row.return ? 'red' : undefined"  
                  @keydown.enter="handleDiscountEnter(index)"
                  @keydown.up.prevent="moveFocus(index, 'discount', 'up')"
                  @keydown.down.prevent="moveFocus(index, 'discount', 'down')"
                  @keydown.left.prevent="moveFocus(index, 'discount', 'left')"
                  @keydown.right.prevent="moveFocus(index, 'discount', 'right')"
                  :disabled="bill?.isMarkit"
                />
              </td>

                <td class="py-1 whitespace-nowrap" v-if="isUserTrackIncluded">
                  <UInput 
                    v-model="row.user" 
                    type="text"
                    ref="userInputs" 
                    enterkeyhint="enter"
                    size="sm"  
                    :color="row.return ? 'red' : undefined"
                    @keydown.enter="addNewRow(index); updateUserDetails(index,Number(row.user))"
                    @keydown.up.prevent="moveFocus(index, 'user', 'up')"
                    @keydown.down.prevent="moveFocus(index, 'user', 'down')"
                    @keydown.left.prevent="moveFocus(index, 'user', 'left')"
                    @keydown.right.prevent="moveFocus(index, 'user', 'right')"
                    :disabled="bill?.isMarkit"
                  />
                </td>
                <td class="py-1 whitespace-nowrap">
                  <UInput 
                    v-model="row.tax" 
                      ref="taxInputs"
                      enterkeyhint="enter"
                    type="number" 
                    size="sm" 
                    :color="row.return ? 'red' : undefined"
                    @keydown.enter="addNewRow(index)"
                    @keydown.up.prevent="moveFocus(index, 'tax', 'up')"
                    @keydown.down.prevent="moveFocus(index, 'tax', 'down')"
                    @keydown.left.prevent="moveFocus(index, 'tax', 'left')"
                    @keydown.right.prevent="moveFocus(index, 'tax', 'right')"
                    :disabled="bill?.isMarkit"
                  />
                </td>
                <td v-if="showCostColumn" class="py-1 ps-2 whitespace-nowrap" :class="{ 'text-red-600': row.return }">
                  {{ row.cost }}
                </td>
                <td class="py-1 ps-2 whitespace-nowrap"   :class="{ 'text-red-600': row.return }">
                  {{ row.value }}
                </td>
                <td class="py-1 ps-2 whitespace-nowrap text-right">
                  <BillingSerialNumbers v-if="afterSales.enabled.value" :item="row" :covered="serialRegistration.isCovered(row)" :owned="serialRegistration.owned.value" v-model:returned-unit-ids="returnedServiceUnitIds" :disabled="isSaving || bill?.isMarkit" @details="details => serialRegistration.setDetails(row, details)" />
                  <UButton
                    icon="i-heroicons-trash"
                    color="red"
                    variant="ghost"
                    size="xs"
                    square
                    title="Delete row"
                    aria-label="Delete row"
                    :disabled="bill?.isMarkit"
                    @click="() => { isDeleteModalOpen = true; deletingRowIdentity = { index, sn: row.sn }; }"
                  />
                </td>
              </tr>
            </tbody>
          </table>
          
        </div>

        
         

  <template #footer>
     <div class="billing-footer-bar  w-full flex justify-between  px-3 py-2">
      <div>
          Qty: {{ tQty }}
      </div>
      <div v-if="bill?.invoiceCode" class="billing-invoice-subject">
        <label for="invoice-subject" class="text-gray-700 font-medium">Subject</label>
        <UInput id="invoice-subject" v-model="invoiceReference" placeholder="Let your customer know what this invoice is for" maxlength="500" :disabled="isSaving || bill?.isMarkit" aria-label="Invoice subject" />
      </div>

</div>
        <!-- Other form elements -->
         <div v-if="!isMobile" class="billing-summary hidden lg:grid text-sm px-3 py-3">
<div>
<div class="billing-summary-total border border-primary-700 dark:border-primary-300 rounded-md mb-7">
  <div class="flex flex-col items-center justify-center py-3">
    <div class="text-s">Subtotal</div>
    <div class="text-primary-700 dark:text-primary-300 font-bold text-3xl leading-none">₹{{ subtotal.toFixed(2) }}</div>
  </div>
</div>
<BillingDiscountAdjustment ref="discountref" v-model:discount="discount" v-model:adjustment="adjustment" :disabled="isSaving || bill?.isMarkit" @enter="handleEnterMainDiscount()" />
<div class="billing-primary-action flex">
            <UButton
              :loading="isSaving"
              :icon="billSaveActionIcon(selectedAction)"
              ref="saveref" :title="'Save' + saveActionSuffix" :aria-label="'Save' + saveActionSuffix"
              color="green"
              class="billing-save-button flex-1" :class="{ 'rounded-r-none': allowedReceiptActions.length > 1 }"
              block
              @click="handleEdit"
              @keydown.enter.prevent="handleEdit"
              :disabled="!canEdit"
            >
              Save
            </UButton>
            <UDropdown v-if="allowedReceiptActions.length > 1" :items="actionItems" :disabled="isSaving">
              <UButton
                color="green"
                class="billing-save-button shrink-0 rounded-l-none px-3"
                aria-label="After-save action"
                icon="i-heroicons-chevron-up"
                :disabled="bill?.isMarkit"
              />
            </UDropdown>
          </div>
</div>
<div>
<div class="billing-summary-grand-total billing-summary-total border border-green-700 dark:border-green-300 rounded-md">
  <div class="flex flex-col items-center justify-center py-3">
    <div class="text-s">Total</div>
    <div class="text-green-700 dark:text-green-300 font-bold text-3xl leading-none ">₹{{ grandTotal.toFixed(2) }}</div>
  </div>
</div>
<div v-if="!bill?.invoiceCode" class="mb-4">
              <label for="edit-payment-method" class="block text-gray-700 font-medium">Payment</label>
              <div class="flex gap-2">
                <USelect id="edit-payment-method" v-model="paymentSelection" :options="editPaymentOptions" placeholder="Choose payment method" :disabled="!canCorrectPayment" class="min-w-0 flex-1" />
                <UButton v-if="paymentMethod === 'Split'" type="button" icon="i-heroicons-scissors" aria-label="Adjust split amounts" :disabled="!canCorrectPayment" @click="openPaymentSplit" />
              </div>
            </div>
<div v-else>
  <label for="invoice-payment-terms" class="block text-gray-700 font-medium">Payment terms</label>
  <BillingPaymentTerms id="invoice-payment-terms" v-model:terms="invoiceTerms" v-model:due-date="invoiceDueDate" :invoice-date="dateInput" :disabled="isSaving || bill?.isMarkit" />
</div>
<div class="billing-row-action"><UButton icon="i-heroicons-trash" aria-label="Delete" title="Delete" block variant="solid" color="red" class="w-full" @click="isBillDeleteModalOpen = true" :disabled="!canDelete">Delete</UButton></div>
</div>
<div>
<div class="billing-summary-pair">
<div class="mb-4">
              <label class="block text-gray-700 font-medium">Return</label>
              <UInput v-model="returnAmt" :disabled="bill?.isMarkit" />
            </div>
            <div class="mb-4">
              <label class="block text-gray-700 font-medium">Redeemed</label>
              <UInput
                v-model="redeemedAmt"
                disabled
              />
            </div>
</div>
<div v-if="!bill?.invoiceCode" class="billing-summary-account flex gap-2">
              <div class="min-w-0">
                <label for="edit-credit-account" class="block text-gray-700 font-medium">Credit account</label>
                <UInputMenu id="edit-credit-account" v-model="selected" placeholder="Credit account" :options="accounts" value-attribute="id" option-attribute="name" :disabled="bill?.isMarkit">
                  <template #option="{ option }">
                    <div
                      :class="option.kind === 'header'
                        ? 'px-1 py-1 text-xs font-semibold uppercase tracking-wide text-gray-500'
                        : 'flex items-center justify-between gap-2'"
                    >
                      <span>{{ formatCreditPartyOption(option) }}</span>
                      <UBadge v-if="option.kind === 'user' && option.code" color="gray" variant="subtle" size="xs">{{ option.code }}</UBadge>
                    </div>
                  </template>
                </UInputMenu>
              </div>
            <UButton icon="i-heroicons-plus" aria-label="Add account" title="Add account" square @click="isOpen=true" :loading="isSavingAcc" :disabled="bill?.isMarkit" />
</div>
<div v-else>
  <label for="invoice-due-date" class="block text-gray-700 font-medium">Due date <span class="text-red-500" aria-hidden="true">*</span></label>
  <UInput id="invoice-due-date" v-model="invoiceDueDate" type="date" :min="dateInput" :disabled="isSaving || bill?.isMarkit" required aria-label="Invoice due date" />
</div>
<div class="billing-row-action"><UButton icon="i-heroicons-arrow-uturn-left" aria-label="Sales Return" title="Sales Return" block variant="solid" class="w-full" @click="issalesReturnModelOpen = true" :disabled="bill?.isMarkit">Return</UButton></div>
</div>
<div>
<div class="mb-4">
              <label class="block text-gray-700 font-medium">Coupon</label>
              <div class="flex gap-2">
                <USelectMenu
                  v-model="selectedCouponId"
                  :options="eligibleCoupons"
                  placeholder="Coupon"
                  class="flex-1"
                  :disabled="bill?.isMarkit"
                />
                <UButton
                  v-if="selectedCouponId"
                  icon="i-heroicons-trash"
                  color="red"
                  variant="soft"
                  :disabled="bill?.isMarkit"
                  @click="clearSelectedCoupon"
                >Remove</UButton>
              </div>

            </div>
<div class="billing-summary-pair">
<div class="mb-4">
              <label class="block text-gray-700 font-medium">Eligible</label>
              <UInput :value="eligibleCoupons.length" :disabled="bill?.isMarkit" />
            </div>
            <div class="mb-4">
              <label class="block text-gray-700 font-medium">Value</label>
              <UInput v-model="couponValue" :disabled="bill?.isMarkit" />
            </div>
</div>
<div class="billing-search-actions flex gap-2">
<UButton color="blue" block class="flex-1" aria-label="New bill" title="New bill" @click="newBill" :disabled="bill?.isMarkit">New</UButton>
<UButton block class="flex-1" aria-label="Product search" title="Product search" @click="isProductSearchOpen = true" :disabled="bill?.isMarkit">Search</UButton>
</div>
</div>
<div>
<div class="mb-4">
              <label class="block text-gray-700 font-medium">Phone</label>
              
              <div class="billing-client-input-row flex items-center gap-2">
                <div class="relative flex-1 min-w-0">
                  <UInput
                    v-model="phoneNo"
                    :loading="isClientLookupLoading"
                    icon="i-heroicons-magnifying-glass-20-solid"
                    @focus="openClientSuggestions"
                    @input="openClientSuggestions"
                    @keydown.enter.prevent="handleClientSearchEnter"
                    class="flex-1"
                    :disabled="clientFound || bill?.isMarkit"
                  />
                  <div
                    v-if="showClientSuggestions && phoneNo && !clientFound"
                    class="absolute z-20 mt-1 w-full rounded-md border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900"
                  >
                    <button
                      v-for="client in clientMatches"
                      :key="client.id"
                      type="button"
                      class="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
                      @mousedown.prevent="applySelectedClient(client)"
                    >
                      <span>{{ client.name }}</span>
                      <span class="text-xs text-gray-500">{{ client.phone }}</span>
                    </button>
                    <div
                      v-if="isClientLookupLoading && !clientMatches.length"
                      class="px-3 py-2 text-xs text-gray-500"
                    >
                      Searching company clients...
                    </div>
                    <div
                      v-if="!isClientLookupLoading && !clientMatches.length"
                      class="px-3 py-2 text-xs text-gray-500"
                    >
                      No matching company client. Press Enter to create a new client.
                    </div>
                  </div>
                </div>
                <UButton icon="i-heroicons-x-mark" color="red" @click="handleClearClient" :disabled="bill?.isMarkit" />
              <UButton class="flex-shrink-0" icon="i-heroicons-user-plus" size="sm" variant="solid" square aria-label="Add client" title="Add client" @click="isClientAddModelOpen = true" :disabled="bill?.isMarkit" />
</div>
            </div>
<div class="billing-summary-pair billing-summary-client-details">
<div class="mb-4">
              <label class="block text-gray-700 font-medium">Name</label>
              <UInput v-model="clientName"
              :disabled="clientFound || bill?.isMarkit" />
            </div>
            <div class="mb-4">
              <label class="block text-gray-700 font-medium">Points</label>
              <UInput v-model="points"
              :disabled="clientFound || bill?.isMarkit" />
            </div>
</div>
<div class="billing-summary-actions flex gap-2 mt-9">
               <UButton v-if="!isRedeemPoint" color="green" class="flex-1" block @click="handleRedeemPoints" :loading="redeeming" :disabled="bill?.isMarkit">Redeem</UButton>
              <UButton v-else-if="isRedeemPoint" color="red" class="flex-1" block @click="handleRedeemPoints" :loading="redeeming" :disabled="bill?.isMarkit">Undo</UButton>
              <UButton v-if="!skipPoints" color="red" class="flex-1" block @click="skipPoints = true" :disabled="bill?.isMarkit">Skip</UButton>
              <UButton v-else color="green" class="flex-1" block @click="skipPoints = false" :disabled="bill?.isMarkit">Include</UButton>
            </div>
</div>
</div>


        <!-- mobile view -->
        <div  v-if="isMobile" class="lg:hidden flex flex-col gap-3 py-3 text-sm px-2" >
        <BillingDiscountAdjustment ref="discountref" v-model:discount="discount" v-model:adjustment="adjustment" :disabled="isSaving || bill?.isMarkit" @enter="handleEnterMainDiscount()" />

        <div v-if="!bill?.invoiceCode">
          <label for="edit-mobile-payment-method" class="block text-gray-700 font-medium">Payment method</label>
          <div class="flex gap-2">
            <USelect id="edit-mobile-payment-method" v-model="paymentSelection" :options="editPaymentOptions" placeholder="Choose payment method" :disabled="!canCorrectPayment" class="min-w-0 flex-1" />
            <UButton v-if="paymentMethod === 'Split'" type="button" icon="i-heroicons-scissors" aria-label="Adjust split amounts" :disabled="!canCorrectPayment" @click="openPaymentSplit" />
          </div>
        </div>

        <div class="">
          <label class="block text-gray-700 font-medium">Sales Return AMT</label>
          <UInput v-model="returnAmt" :disabled="bill?.isMarkit" />
        </div>

        <div class="flex flex-row gap-2 w-full">
  <div class="flex-1">
    <label class="block text-gray-700 font-medium">Cell No.</label>
    <div class="relative">
      <UInput
        v-model="phoneNo"
        :loading="isClientLookupLoading"
        icon="i-heroicons-magnifying-glass-20-solid"
        @focus="openClientSuggestions"
        @input="openClientSuggestions"
        @keydown.enter.prevent="handleClientSearchEnter"
        :disabled="clientFound || bill?.isMarkit"
      />
      <div
        v-if="showClientSuggestions && phoneNo && !clientFound"
        class="absolute z-20 mt-1 w-full rounded-md border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900"
      >
        <button
          v-for="client in clientMatches"
          :key="client.id"
          type="button"
          class="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
          @mousedown.prevent="applySelectedClient(client)"
        >
          <span>{{ client.name }}</span>
          <span class="text-xs text-gray-500">{{ client.phone }}</span>
        </button>
        <div
          v-if="isClientLookupLoading && !clientMatches.length"
          class="px-3 py-2 text-xs text-gray-500"
        >
          Searching company clients...
        </div>
        <div
          v-if="!isClientLookupLoading && !clientMatches.length"
          class="px-3 py-2 text-xs text-gray-500"
        >
          No matching company client. Press Enter to create a new client.
        </div>
      </div>
    </div>
  </div>
  <div class="flex items-end">
    <UButton
      icon="i-heroicons-x-mark"
      color="red"
      @click="handleClearClient"
      :disabled="bill?.isMarkit"
    />
  </div>
  <div class="flex-1">
    <label class="block text-gray-700 font-medium">Name</label>
    <UInput v-model="clientName" :disabled="clientFound || bill?.isMarkit" />
  </div>
</div>

        <div v-if="!bill?.invoiceCode">
          <label for="edit-mobile-credit-account" class="block text-gray-700 font-medium">Credit account</label>
          <div class="w-full flex flex-row gap-2">
            <UInputMenu class="min-w-0 flex-1" id="edit-mobile-credit-account" v-model="selected" placeholder="Credit account" :options="accounts" value-attribute="id" option-attribute="name" :disabled="bill?.isMarkit">
              <template #option="{ option }">
                <div
                  :class="option.kind === 'header'
                    ? 'px-1 py-1 text-xs font-semibold uppercase tracking-wide text-gray-500'
                    : 'flex items-center justify-between gap-2'"
                >
                  <span>{{ formatCreditPartyOption(option) }}</span>
                  <UBadge v-if="option.kind === 'user' && option.code" color="gray" variant="subtle" size="xs">{{ option.code }}</UBadge>
                </div>
              </template>
            </UInputMenu>
            <UButton
            icon="i-heroicons-plus"
            size="sm"
            color="primary"
            square
            variant="solid"
            class="w-auto"
            aria-label="Add account"
            :disabled="isSavingAcc || bill?.isMarkit"
            @click="isOpen=true"
            />
          </div>
        </div>

        </div>

         



          <div v-if="isMobile" class="w-full flex flex-wrap gap-4  px-3 py-3 lg:hidden">
          <UButton color="blue" class="flex-1" block @click="newBill" :disabled="bill?.isMarkit">New</UButton>
          <UButton  :loading="isSaving" :icon="billSaveActionIcon(selectedAction)" ref="saveref" :aria-label="'Save' + saveActionSuffix" color="green" class="billing-save-button flex-1" block @click="handleEdit" @keydown.enter.prevent="handleEdit" :disabled="!canEdit">Save</UButton>
          <UButton class="flex-1" @click="issalesReturnModelOpen = true" block :disabled="bill?.isMarkit">Return</UButton>
        </div>
        </template>
      </UCard>
  </UDashboardPanelContent>

  <BillingProductSearch
    :open="isProductSearchOpen"
    @done="handleProductSelected"
    @close="isProductSearchOpen = false"
  />

  <UModal v-model="isOpen">
        <div class="p-4 space-y-4">
          <h2 class="text-lg font-semibold">Enter Account Details</h2>

          <!-- Name -->
          <h3 class="text-md font-semibold">Personal Details</h3>
          <UInput v-model="account.name" label="Name" placeholder="Enter full name" required :disabled="bill?.isMarkit" />
          <UInput v-model="account.phone" label="Phone No" placeholder="Enter Phone Number" required :disabled="bill?.isMarkit" />

          <!-- Address -->
          <h3 class="text-md font-semibold mt-4">Address Details</h3>
          <UInput v-model="account.street" label="Street" placeholder="Enter street name" required :disabled="bill?.isMarkit" />
          <UInput v-model="account.locality" label="Locality" placeholder="Enter locality" required :disabled="bill?.isMarkit" />
          <UInput v-model="account.city" label="City" placeholder="Enter city name" required :disabled="bill?.isMarkit" />
          <UInput v-model="account.state" label="State" placeholder="Enter state name" required :disabled="bill?.isMarkit" />
          <UInput v-model="account.pincode" label="Pincode" placeholder="Enter pincode" required :disabled="bill?.isMarkit" />


          <!-- Submit Button -->
          <UButton @click="submitForm" :disabled="isSavingAcc || bill?.isMarkit" block>Submit</UButton>
        </div>
      </UModal>


     
<!-- sales return -->
<BillingSalesReturn
  v-model="issalesReturnModelOpen"
  @totalreturnvalue="handleReturnData"
  :disabled="bill?.isMarkit"
/>
<BillingAddClient
  v-model:model="isClientAddModelOpen"
  v-model:phoneNo="phoneNo"
  :onVerify="handleEnterPhone"
  :clientAdded="handleClientAdded"
  :disabled="bill?.isMarkit"
/>



   <!-- split payment method modal -->
   <UModal v-model="showSplitModal">
  <div class="p-4 space-y-4">
    <h2 class="text-lg font-semibold">Split Payment</h2>

    <div
      v-for="part in tempSplits"
      :key="part.method"
      class="flex gap-2 items-center"
    >
      <USelect
        :model-value="part.method"
        :options="[part.method]"
        disabled
        class="w-1/2"
      />
      <UInput
        v-model.number="part.amount"
        type="number"
        min="0"
        step="0.01"
        placeholder="Enter amount"
        class="w-1/2"
        :disabled="!canCorrectPayment || (hasSavedCredit && (part.method !== 'Credit' || !creditPartySelected))"
      />
    </div>

    <div class="mt-4">
      <p class="text-sm font-medium">Total Entered: ₹{{ totalSplitAmount }}</p>
      <p
        class="text-sm"
        :class="{
            'text-green-600': canConfirmSplit,
            'text-red-600': !canConfirmSplit
        }"
      >
        Grand Total: ₹{{ grandTotal }}
      </p>
    </div>

    <UButton
      :disabled="!canConfirmSplit"
      color="green"
      block
      class="mt-4"
      @click="submitSplitPayment"
    >
      Submit Split Payment
    </UButton>
  </div>
</UModal>


    <UDashboardModal
        v-model="printModel"
        title="Print Bill"
        description="Would You Like to print?"
        icon="i-heroicons-exclamation-circle"
        prevent-close
        :close-button="null"
        :ui="{
            icon: {
                base: 'text-red-500 dark:text-red-400',
            },
            footer: {
                base: 'ml-16',
            },
        }"
    >
         <template #footer>
                    <UButton
                        v-if="allowedReceiptActions.includes('print')" color="green"
                        label="Print"
                        :disabled = "!printModel"
                        @click="print"
                    />
                    <UButton
                                   v-if="allowedReceiptActions.includes('send')" color="primary"
                                   label="Send"
                                   :disabled = "!printModel"
                                   @click="send"
                               /> 
                    <UButton
                        v-if="allowedReceiptActions.includes('download')" color="blue"
                        label="Download"
                        :disabled = "!printModel"
                        @click="download"
                    />
                    <UButton color="red" label="Cancel" @click="printModel = false" />
                </template>
    </UDashboardModal>

    
    <UDashboardModal
        v-model="isDeleteModalOpen"
        title="Delete Entry"
        :description="`Are you sure you want to delete Entry No ${deletingRowIdentity.sn}?`"
        icon="i-heroicons-exclamation-circle"
        prevent-close
        :close-button="null"
        :ui="{
            icon: {
                base: 'text-red-500 dark:text-red-400',
            },
            footer: {
                base: 'ml-16',
            },
        }"
    >
        <template #footer>
    <UButton
                color="red"
                label="Delete"
                @click="() => { deleteRowByIndex(deletingRowIdentity.index); isDeleteModalOpen = false; }"
                :disabled="bill?.isMarkit"
            />
            <UButton color="white" label="Cancel" @click="isDeleteModalOpen = false" :disabled="bill?.isMarkit" />
        </template>
    </UDashboardModal>

    <!-- ─── Bill Delete Confirm Modal ─── -->
    <UModal v-model="isBillDeleteModalOpen" prevent-close @keydown.esc="isBillDeleteModalOpen = false">
        <UCard>
            <template #header>
                <div class="flex items-center gap-2 text-red-600 dark:text-red-400">
                    <UIcon name="i-heroicons-exclamation-triangle" class="text-xl" />
                    <span class="font-semibold">Delete Bill</span>
                </div>
            </template>

            <p class="text-sm text-gray-700 dark:text-gray-300">
                Are you sure you want to delete this bill? This action cannot be undone.
            </p>

            <template #footer>
                <div class="flex gap-2 justify-end">
                    <UButton
                        ref="billDeleteConfirmRef"
                        color="red"
                        label="Delete"
                        @click="() => { isBillDeleteModalOpen = false; handleDeleteBill(); }"
                        @keydown.enter.prevent="() => { isBillDeleteModalOpen = false; handleDeleteBill(); }"
                        @keydown.right.prevent="focusBillDeleteCancel"
                        @keydown.left.prevent="focusBillDeleteCancel"
                    />
                    <UButton
                        ref="billDeleteCancelRef"
                        color="white"
                        label="Cancel"
                        @click="isBillDeleteModalOpen = false"
                        @keydown.enter.prevent="isBillDeleteModalOpen = false"
                        @keydown.left.prevent="focusBillDeleteConfirm"
                        @keydown.right.prevent="focusBillDeleteConfirm"
                    />
                </div>
            </template>
        </UCard>
    </UModal>

    <UModal v-if="afterSales.enabled.value" v-model="isServiceUnitsOpen" :ui="{ width: 'sm:max-w-2xl' }">
      <UCard>
        <template #header><div class="flex items-center justify-between"><h2 class="font-semibold">Registered units</h2><UButton icon="i-heroicons-x-mark" color="gray" variant="ghost" aria-label="Close registered units" @click="isServiceUnitsOpen = false" /></div></template>
        <p class="mb-4 text-sm text-gray-500">Use service history to change an already registered unit's serial number or activation dates. Select units below when removing them from this bill.</p>
        <AfterSalesInvoiceUnits v-if="afterSales.enabled.value && isServiceUnitsOpen" v-model="removedServiceUnitIds" :bill-id="String(route.params.salesId)" />
        <template #footer><div class="flex justify-end"><UButton @click="isServiceUnitsOpen = false">Done</UButton></div></template>
      </UCard>
    </UModal>
</template>

<style scoped>
.relative {
  position: relative;
}

.cursor-col-resize {
  cursor: col-resize;
}

.hover\:bg-blue-300:hover {
  background-color: #93c5fd;
}

.b-w{
  width:1px;
}
</style>
