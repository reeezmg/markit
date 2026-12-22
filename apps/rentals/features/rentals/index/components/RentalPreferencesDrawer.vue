<script setup lang="ts">
import { emptyRentalPreferences, rentalAccountTypes, rentalOtherAccountFields, rentalPaymentAccountKind, rentalPaymentMethods } from '../../../../utils/rental-preferences'

const open = defineModel<boolean>({ required: true })
const { options, accounts, preferences, savePreferences } = useRentalsWorkspace()
const draft = ref(emptyRentalPreferences())
const saving = ref(false)
const error = ref('')
const toast = useToast()

watch(open, show => {
  if (!show) return
  draft.value = { ...preferences.value, accounts: { ...preferences.value.accounts } }
  error.value = ''
})

function choices(kind: keyof typeof rentalAccountTypes) {
  return [{ label: 'No default', value: '' }, ...accounts(...rentalAccountTypes[kind])]
}

async function save() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    await savePreferences(draft.value)
    open.value = false
    toast.add({ title: 'Rentals preferences saved', color: 'green' })
  } catch (failure) {
    error.value = rentalErrorText(failure)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <USlideover v-model="open" side="right" :ui="{ width: 'max-w-2xl' }" :prevent-close="saving">
    <form class="flex h-full flex-col" aria-label="Rental preferences" @submit.prevent="save">
      <div class="flex items-start justify-between gap-3 border-b border-gray-200 px-6 py-5 dark:border-gray-800">
        <div>
          <h2 class="text-lg font-semibold">Rental preferences</h2>
          <p class="text-sm text-gray-500">{{ options.data.value?.name }}</p>
        </div>
        <UButton type="button" color="gray" variant="ghost" icon="i-heroicons-x-mark" aria-label="Close preferences"
          :disabled="saving" @click="open = false" />
      </div>
      <fieldset :disabled="saving" class="min-w-0 flex-1 space-y-6 overflow-y-auto p-6">
        <section class="space-y-3">
          <h3 class="font-semibold">Payment accounts</h3>
          <div class="grid gap-4 sm:grid-cols-2">
            <UFormGroup v-for="method in rentalPaymentMethods" :key="method" :label="`${method} received into`">
              <USelect v-model="draft.accounts[method]" :options="choices(rentalPaymentAccountKind(method))" />
            </UFormGroup>
          </div>
        </section>
        <section class="space-y-3">
          <h3 class="font-semibold">Other accounts</h3>
          <div class="grid gap-4 sm:grid-cols-2">
            <UFormGroup v-for="field in rentalOtherAccountFields" :key="field.key" :label="field.label">
              <USelect v-model="draft.accounts[field.key]" :options="choices(field.kind)" />
            </UFormGroup>
          </div>
        </section>
        <section class="space-y-3">
          <h3 class="font-semibold">Receipt defaults</h3>
          <UFormGroup label="Default customer notes">
            <UTextarea v-model="draft.customerNotes" :rows="3" maxlength="5000" />
          </UFormGroup>
          <UFormGroup label="Default terms and conditions">
            <UTextarea v-model="draft.termsAndConditions" :rows="3" maxlength="10000" />
          </UFormGroup>
        </section>
      </fieldset>
      <UAlert v-if="error" role="alert" color="red" class="mx-6 mb-4" title="Could not save preferences" :description="error" />
      <div class="flex justify-end gap-3 border-t border-gray-200 px-6 py-4 dark:border-gray-800">
        <UButton type="button" color="gray" :disabled="saving" @click="open = false">Cancel</UButton>
        <UButton type="submit" :loading="saving" :disabled="saving">Save preferences</UButton>
      </div>
    </form>
  </USlideover>
</template>
