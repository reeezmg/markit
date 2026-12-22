<script setup lang="ts">
import { rentalDepreciationDraftResult, type RentalDepreciationDraft } from '../../../../utils/rental-fee-depreciation'

const props = defineProps<{ fee: string | number }>()
const model = defineModel<RentalDepreciationDraft>({ required: true })
const { currency } = useRentalsWorkspace()
const modes = [
  { value: 'none', label: 'None' },
  { value: 'percent', label: 'Percentage' },
  { value: 'fixed', label: 'Fixed amount' },
]
const result = computed(() => rentalDepreciationDraftResult(model.value, props.fee))
const preview = computed(() => 'nextFeeCents' in result.value ? result.value.nextFeeCents : null)
</script>

<template>
  <div class="space-y-2">
    <div class="grid gap-3 sm:grid-cols-3">
      <UFormGroup label="Rental fee depreciation">
        <USelect :model-value="model.mode" :options="modes" @update:model-value="model = { ...model, mode: $event, amount: '' }" />
      </UFormGroup>
      <template v-if="model.mode !== 'none'">
        <UFormGroup :label="model.mode === 'percent' ? 'Decrease per rental (%)' : 'Decrease per rental'" required>
          <UInput :model-value="model.amount" type="number" min="0.01"
            :max="model.mode === 'percent' ? 100 : undefined" step="0.01" required
            @update:model-value="model = { ...model, amount: $event }" />
        </UFormGroup>
        <UFormGroup label="Minimum rental fee" required>
          <UInput :model-value="model.minimumFee" type="number" min="0" step="0.01" required
            @update:model-value="model = { ...model, minimumFee: $event }" />
        </UFormGroup>
      </template>
    </div>
    <p v-if="preview !== null" class="text-sm text-gray-500">
      Default fee after the next checkout <span class="font-medium">{{ rentalMoney(preview / 100, currency) }}</span>
    </p>
  </div>
</template>
