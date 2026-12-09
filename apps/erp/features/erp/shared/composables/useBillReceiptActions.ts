import { computed, onMounted, ref } from 'vue'
import { billReceiptActions, type BillReceiptAction } from '../utils/bill-policy'
import { billSaveActionIcons } from '../utils/bill-save-action-icon'

const STORAGE_KEY = 'markit_selected_action'
const labels = { none: 'None', send: 'Send', print: 'Print', download: 'Download' }

export function useBillReceiptActions(allowed: readonly BillReceiptAction[] = billReceiptActions) {
  const savedAction = ref('none')
  onMounted(() => { savedAction.value = localStorage.getItem(STORAGE_KEY) || 'none' })
  const selected = computed(() => allowed.find(action => action === savedAction.value) ?? allowed[0] ?? 'none')
  const selectedAction = computed(() => selected.value === 'none' ? null : selected.value)
  const actionItems = [allowed.map(action => ({
    label: labels[action],
    icon: billSaveActionIcons[action],
    click: () => {
      savedAction.value = action
      localStorage.setItem(STORAGE_KEY, action)
    },
  }))]
  return { selectedAction, actionItems, allowedReceiptActions: allowed, saveActionSuffix: computed(() => selectedAction.value ? ` & ${labels[selectedAction.value]}` : '') }
}
