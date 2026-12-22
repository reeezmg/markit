<script setup lang="ts">
import AwsService from '~/composables/aws'
import { prepareFileForApi } from '~/composables/prepareFileForApiUpload'
import { rentalDepreciationDraft, rentalDepreciationDraftResult, type RentalFeeDepreciation } from '../../../../utils/rental-fee-depreciation'

type Size = { id: string; size: string | null; qty: number; dimensionId?: string | null }
type Variant = { id: string; name: string; code: string; qty: number; unit: string; sprice: number; pprice: number;
  dprice: number; discount: number; weight?: number; sizeLabel?: string; customFields?: Record<string, unknown>; items: Size[]; images: string[] }
type Photo = { file?: File; uuid: string; view: string }
type Unit = { product_id: string; barcode: string; purchase_cost: string; rental_fee: string; deposit: string;
  fee_depreciation?: RentalFeeDepreciation | null; piece_counts: Record<string, number> }
type CatalogProduct = { id: string; companyId: string; updatedAt: string; name: string; description: string; status: boolean; categoryId: string;
  category: { id: string; name: string; targetAudience?: string }; brandId: string; subcategoryId: string; collectionId: string;
  dimensionId: string | null; customFields: Record<string, unknown>; variants: Variant[] }

const props = defineProps<{ unitId: string }>()
const { companyId, get, link, headers } = useRentalsWorkspace()
const scope = useCompanyScope()
const { invalidateModels } = useModelCache()
const request = useRequestFetch()
const toast = useToast()
const aws = new AwsService()
const { data, status, error: loadError, refresh } = useAsyncData('rental-editor:' + companyId + ':' + props.unitId, async () => {
  const unit = await get<Unit>('unit', { id: props.unitId })
  const product = await request<CatalogProduct>('/api/products/' + encodeURIComponent(unit.product_id), { headers })
  if (!product || product.companyId !== companyId) throw createError({ statusCode: 404, statusMessage: 'The linked product is unavailable in this branch.' })
  return { unit, product }
})

const barcode = ref('')
const fee = ref('')
const deposit = ref('0')
const purchaseCost = ref('')
const depreciation = ref(rentalDepreciationDraft())
const productFields = ref<any>({})
const variants = ref<{ seed: Variant; draft: Variant; photos: Photo[] }[]>([])
const busy = ref(false)
const saveError = ref('')
let attempt: { payload: string; id: string } | undefined
const imagesEnabled = computed(() => !!scope.auth.session.value?.variantInputs?.images)
const loaded = computed(() => data.value?.product)

watch(data, (value) => {
  if (!value) return
  const { unit, product } = value
  barcode.value = unit.barcode
  fee.value = unit.rental_fee
  deposit.value = unit.deposit
  purchaseCost.value = unit.purchase_cost
  depreciation.value = rentalDepreciationDraft(unit.fee_depreciation)
  variants.value = product.variants.map(variant => {
    const items = variant.items.map(item => ({ ...item, qty: unit.piece_counts[item.id || ''] || 0 }))
    const seed = { ...variant, items, qty: items.reduce((sum, item) => sum + item.qty, 0) }
    return { seed, draft: seed, photos: [] }
  })
}, { immediate: true })

async function submit() {
  if (busy.value) return
  busy.value = true
  saveError.value = ''
  try {
    const details = productFields.value
    if (!details.name?.trim() || !details.category?.id) throw new Error('Enter a product name and choose a category.')
    const decrease = rentalDepreciationDraftResult(depreciation.value, fee.value)
    if ('error' in decrease) throw new Error(decrease.error)
    if (variants.value.some(({ draft }) => Number(draft.dprice) > Number(draft.sprice))) {
      throw new Error('Discount price cannot be greater than selling price.')
    }
    const product = {
      name: details.name, description: details.description || '', categoryId: details.category.id,
      brandId: details.brand || null, subcategoryId: details.subcategory || null, collectionId: details.collection || null,
      dimensionId: details.dimensionId, customFields: details.customFields || {},
    }
    const categoryTax = await $fetch('/api/products/category-tax', { query: { id: product.categoryId }, headers })
    await Promise.all(variants.value.flatMap(({ photos }) => photos.map(async photo => {
      if (photo.file) await aws.uploadBase64File(await prepareFileForApi(photo.file), photo.uuid, photo.view,
        details.category.name, details.category.targetAudience, scope.auth.session.value?.isAiImage)
    })))
    const draftVariants = variants.value.map(({ seed, draft, photos }) => ({
      ...draft, id: seed.id, weight: seed.weight, items: (seed.items.length ? draft.items : []).map((item, index) => ({
        ...item, id: item.id || seed.items[index]?.id, qty: 0,
      })),
      images: imagesEnabled.value ? photos.map(({ uuid, view }) => ({ uuid, view })) : seed.images,
    }))
    const payload = {
      productId: loaded.value?.id, product, variants: draftVariants, categoryTax, updateImages: imagesEnabled.value,
      rental: { unitId: props.unitId, updatedAt: loaded.value?.updatedAt, expectedFee: data.value?.unit.rental_fee,
        fee: fee.value, deposit: deposit.value, purchaseCost: purchaseCost.value, depreciation: depreciation.value },
    }
    const fingerprint = JSON.stringify(payload)
    if (attempt?.payload !== fingerprint) attempt = { payload: fingerprint, id: crypto.randomUUID() }
    await $fetch('/api/products/update', {
      method: 'POST', headers, body: { ...payload, rental: { ...payload.rental, requestId: attempt.id } }, retry: 0,
    })
    await invalidateModels('Product', 'Variant', 'Item')
    clearNuxtData('rental-table:' + companyId + ':units')
    await navigateTo(link('/rentals/dresses'))
    toast.add({ title: 'Dress updated' })
  } catch (failure: any) {
    saveError.value = failure?.data?.statusMessage || failure?.statusMessage || failure?.message || 'Could not save the dress.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="mx-auto max-w-5xl space-y-4">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold">Edit dress</h1>
      <UButton :to="link('/rentals/dresses')" color="gray" variant="ghost" icon="i-heroicons-arrow-left" :disabled="busy">Dresses</UButton>
    </header>
    <div v-if="loadError" class="space-y-3">
      <UAlert color="red" :description="rentalErrorText(loadError)" />
      <UButton color="gray" @click="refresh()">Retry</UButton>
    </div>
    <p v-else-if="status === 'pending'">Loading dress…</p>
    <form v-else-if="loaded" class="space-y-4" @submit.prevent="submit">
      <fieldset class="space-y-4" :disabled="busy">
        <UPageCard>
          <h2 class="mb-4 font-semibold">Rental details</h2>
          <div class="grid gap-3 sm:grid-cols-3">
            <UFormGroup label="Current rental fee" required><UInput v-model="fee" type="number" min="0" step="0.01" required /></UFormGroup>
            <UFormGroup label="Default refundable deposit" required><UInput v-model="deposit" type="number" min="0" step="0.01" required /></UFormGroup>
            <UFormGroup label="Purchase cost for this dress" required><UInput v-model="purchaseCost" type="number" min="0" step="0.01" required /></UFormGroup>
          </div>
          <RentalDepreciationFields v-model="depreciation" :fee="fee" class="mt-4" />
          <p class="mt-3 text-sm text-gray-500">Rental pricing and purchase cost apply to <span class="font-mono">{{ barcode }}</span>. Product details apply to all linked dresses.</p>
        </UPageCard>
        <UPageCard>
          <h2 class="mb-4 font-semibold">Product details</h2>
          <AddProductCreate rental-mode
            :edit-name="loaded?.name" :edit-brand="loaded?.brandId" :edit-description="loaded?.description"
            :edit-category="loaded?.categoryId" :edit-subcategory="loaded?.subcategoryId" :edit-collection="loaded?.collectionId"
            :edit-dimension-id="loaded?.dimensionId" :edit-custom-fields="loaded?.customFields" @update="productFields = $event" />
        </UPageCard>
        <UPageCard v-for="(variant, index) in variants" :key="variant.seed.id">
          <div class="mb-4 flex items-center justify-between gap-3">
            <h2 class="font-semibold">Variant {{ index + 1 }}</h2>
          </div>
          <AddProductVariants rental-mode fixed-pieces quantity-label="Rental quantity"
            :id="variant.seed.id" :edit-name="variant.seed.name" :edit-code="variant.seed.code" :edit-unit="variant.seed.unit"
            :edit-qty="variant.seed.qty" :edit-items="variant.seed.items" :edits-price="variant.seed.sprice"
            :editp-price="variant.seed.pprice" :editd-price="variant.seed.dprice" :edit-discount="variant.seed.discount"
            :edit-size-label="variant.seed.sizeLabel" :edit-custom-fields="variant.seed.customFields"
            @update="variant.draft = $event" />
          <AddProductMedia v-if="imagesEnabled" :index="index" :edit-file="variant.seed.images"
            :category-name="productFields.category?.name" :target-audience="productFields.category?.targetAudience"
            @update="variant.photos = $event.files" />
        </UPageCard>
      </fieldset>
      <UAlert v-if="saveError" color="red" :description="saveError" />
      <div class="flex justify-end">
        <UButton type="submit" :loading="busy">Save changes</UButton>
      </div>
    </form>
  </section>
</template>
