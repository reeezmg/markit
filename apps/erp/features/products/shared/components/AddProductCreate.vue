<script setup lang="ts">
const companyScope = useCompanyScope();
const $fetch = companyScope.fetch;
const afterSales = useAfterSalesFeature(companyScope.companyId, $fetch);

import * as z from 'zod'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'

import { useFindManyBrand } from '~/lib/company-hooks/brand';
import { useFindManyCategory } from '~/lib/company-hooks/category';
import { useFindManyCollection } from '~/lib/company-hooks/collection';
import { useFindManySubcategory } from '~/lib/company-hooks/subcategory';

const useAuth = () => companyScope.auth

/* -----------------------------
PROPS
------------------------------ */
const props = defineProps<{
  rentalMode?: boolean
  editName?: string | null
  editBrand?: any
  editDescription?: string | null
  editCategory?: any
  editSubcategory?: any
  editCollection?: any
  showCollection?: boolean
  editDimensionId?: string | null
  editIsServiceProduct?: boolean
  editServiceConfigurationIds?: string[]
  editCustomFields?: Record<string, any> | null
  // products/purchase.vue still writes products through ZenStack and has no
  // custom-field plumbing, so it opts out of rendering them.
  hideCustomFields?: boolean
}>()

const emit = defineEmits(['update'])
const isServiceProduct = ref(false)
watch(() => props.editIsServiceProduct, value => { isServiceProduct.value = value === true }, { immediate: true })
const serviceConfigurationIds = ref<string[]>([])
watch(() => props.editServiceConfigurationIds, value => { serviceConfigurationIds.value = [...(value || [])] }, { immediate: true })

/* -----------------------------
VALIDATION
------------------------------ */
const schemas = z.object({
  name: z.string().min(2),
  brand: z.string().optional(),
  category: z.string().optional(),
  subcategory: z.string().optional(),
  description: z.string().optional(),
})

const { errors, defineField, resetForm: resetValidation } = useForm({
  validationSchema: toTypedSchema(schemas),
})

const [name, nameAttrs] = defineField('name')
const [description, descriptionAttrs] = defineField('description')

// Product dimension: a ShippingBox (type='product') linked via products.dimension_id.
const productDimensions = ref<any[]>([])
const selectedProductDimension = ref<any>(null)
const showProductDimension = ref(false)   // gated by the store-settings toggle
onMounted(async () => {
  try {
    const res: any = await $fetch('/api/dimensions', { query: { type: 'product' } })
    productDimensions.value = res.dimensions || []
  } catch { /* presets are optional */ }
  try {
    const flags: any = await $fetch('/api/product-inputs')
    showProductDimension.value = !!flags.productDimension
  } catch { /* default hidden */ }
})
// Hydrate selection on edit from the product's stored dimensionId. A cleared id
// must clear the select too, otherwise loading a product that has no dimension
// right after one that does would carry the previous product's dimension over.
// (Only fires when the prop actually changes, so it can't wipe a selection the
// user is making — the parent doesn't push dimensionId back down mid-edit.)
watch([() => props.editDimensionId, productDimensions], ([id, list]) => {
  if (!id) {
    selectedProductDimension.value = null
    return
  }
  if ((list as any[])?.length) {
    selectedProductDimension.value = (list as any[]).find((d: any) => d.id === id) || null
  }
}, { immediate: true })

/* -----------------------------
STATE
------------------------------ */
const selectedRow = ref<any>({})
const subselectedRow = ref<any>({})
const brandSelectedRow = ref<any>({})
const collectionSelectedRow = ref<any>({})

const productInputs = ref(
  useAuth().session.value?.productInputs
)

/* -----------------------------
CUSTOM FIELDS (Settings → Products, scope = PRODUCT)
------------------------------ */
const {
  productFields: customFieldDefs,
  load: loadCustomFields,
  seedValues,
} = useProductCustomFields()

const customValues = ref<Record<string, any>>({})
const visibleCustomFields = computed(() =>
  props.hideCustomFields ? [] : customFieldDefs.value
)

onMounted(() => { loadCustomFields() })

// Re-seed whenever the definitions arrive or a different product is loaded for
// edit. Typing only mutates customValues, so this never clobbers user input.
watch(
  [customFieldDefs, () => props.editCustomFields],
  ([defs, saved]) => {
    customValues.value = seedValues(defs, saved as Record<string, any> | null)
  },
  { immediate: true, deep: true }
)

/* -----------------------------
FETCH CATEGORIES
------------------------------ */
const { data: categories } = useFindManyCategory(computed(() => ({
  where: { companyId: companyScope.companyId.value },
})), { companyScope: 'form' } as any)

/* -----------------------------
FETCH SUBCATEGORIES
------------------------------ */
const subArgs = computed(() => ({
  where: {
    companyId: { in: useAuth().session.value?.companyId ? [useAuth().session.value!.companyId] : [] },
    ...(selectedRow.value?.id && {
      categoryId: selectedRow.value.id,
    }),
  },
}))

const { data: subcategories } =
  useFindManySubcategory(subArgs, { companyScope: 'form' } as any)

/* -----------------------------
FETCH BRANDS
(Filtered by category like subcategory)
------------------------------ */
const brandArgs = computed(() => ({
  where: {
    companyId: { in: useAuth().session.value?.companyId ? [useAuth().session.value!.companyId] : [] }
  },
}))

const { data: brands } =
  useFindManyBrand(brandArgs, { companyScope: 'form' } as any)

/* -----------------------------
FETCH COLLECTIONS
------------------------------ */
const { data: collections } = useFindManyCollection(computed(() => ({
  where: { companyId: companyScope.companyId.value },
})), { companyScope: 'form' } as any)

/* -----------------------------
RESET FORM
------------------------------ */
const resetForm = () => {
  name.value = ''
  description.value = ''
  selectedRow.value = {}
  subselectedRow.value = {}
  brandSelectedRow.value = {}
  collectionSelectedRow.value = {}
  selectedProductDimension.value = null
  customValues.value = seedValues(customFieldDefs.value, null)
  isServiceProduct.value = props.editIsServiceProduct === true
  serviceConfigurationIds.value = []
  resetValidation()
}

/* -----------------------------
SELECT MENU REFS (for parent keyboard navigation)
------------------------------ */
const brandSelectRef = ref<any>(null)
const categorySelectRef = ref<any>(null)
const subcategorySelectRef = ref<any>(null)
const collectionSelectRef = ref<any>(null)
const dimensionSelectRef = ref<any>(null)
// One wrapper per SELECT-type custom field (v-for template ref → array).
const customSelectRefs = ref<HTMLElement[]>([])

const showCollectionModal = ref(false)
const pendingCollectionName = ref('')
const openCreateCollectionModal = (query: string) => { collectionSelectRef.value?.querySelector('button[aria-expanded="true"]')?.click(); pendingCollectionName.value = query.trim(); activeQuickCreateSelect.value = 'collection'; showCollectionModal.value = true }
watch(showCollectionModal, open => { if (!open && activeQuickCreateSelect.value === 'collection') { focusSelectTrigger(collectionSelectRef); activeQuickCreateSelect.value = null } })
const showBrandModal = ref(false)
const showCategoryModal = ref(false)
const showSubcategoryModal = ref(false)
const pendingBrandName = ref('')
const pendingCategoryName = ref('')
const pendingSubcategoryName = ref('')
const activeQuickCreateSelect = ref<'brand' | 'category' | 'subcategory' | 'collection' | null>(null)

// Each select is wrapped in <div ref="..."> so the parent can close an open
// menu via wrapper.querySelector('button').focus()/click() — see
// apps/erp/pages/erp/billing.vue:movecatgeory.
const getAllSelectWrappers = (): HTMLElement[] =>
  [
    brandSelectRef.value,
    categorySelectRef.value,
    subcategorySelectRef.value,
    collectionSelectRef.value,
    dimensionSelectRef.value,
    ...(customSelectRefs.value || []),
  ].filter((w): w is HTMLElement => !!w)

// After a user picks an option from any select, return focus to the trigger
// button so they can keep tabbing/arrowing. Guarded by an
// activeElement-inside-listbox check so prop-driven hydration (e.g. clicking
// an existing product to edit) doesn't steal focus.
const focusBackOnSelect = (wrapper: any, val: any) => {
  const isEmpty = !val || (typeof val === 'object' && Object.keys(val).length === 0)
  if (isEmpty) return
  if (!(document.activeElement as HTMLElement | null)?.closest('[role="listbox"]')) return
  nextTick(() => {
    (wrapper.value?.querySelector('button') as HTMLElement | null)?.focus()
  })
}

watch(brandSelectedRow, (val) => focusBackOnSelect(brandSelectRef, val))
watch(selectedRow, (val) => focusBackOnSelect(categorySelectRef, val))
watch(subselectedRow, (val) => focusBackOnSelect(subcategorySelectRef, val))
watch(collectionSelectedRow, (val) => focusBackOnSelect(collectionSelectRef, val))
watch(selectedProductDimension, (val) => focusBackOnSelect(dimensionSelectRef, val))

// The watchers above only fire when the model CHANGES. Enter on the
// already-selected option, or Enter when the search matched nothing, still
// closes the panel — focus then drops to <body>. Catch Enter/clicks inside
// the open panel and restore focus to the trigger button, but only when focus
// was actually dropped (activeElement === body), so we never fight the
// watcher above or a quick-create modal's focus trap.
// MUST be bound with .capture: Headless UI's combobox input calls
// stopPropagation() on Enter, so the event never reaches bubble listeners.
const restoreSelectFocus = (e: Event) => {
  const wrapper = e.currentTarget as HTMLElement | null
  if (!(e.target as HTMLElement | null)?.closest('[role="listbox"]')) return
  // Headless UI drops focus to <body> AFTER this handler and after nextTick,
  // so we must wait for that to settle (double rAF) before checking. If focus
  // landed somewhere real (model changed → watcher refocused the trigger, or a
  // quick-create modal opened and trapped focus) we leave it alone; only when
  // it was dropped to <body> do we restore it to this select's trigger.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const active = document.activeElement as HTMLElement | null
    if (active && active !== document.body) return
    ;(wrapper?.querySelector('button') as HTMLElement | null)?.focus()
  }))
}

defineExpose({ resetForm, getAllSelectWrappers })

const focusSelectTrigger = (wrapper: any) => {
  nextTick(() => {
    (wrapper.value?.querySelector('button') as HTMLElement | null)?.focus()
  })
}

const openCreateBrandModal = (query: string) => {
  pendingBrandName.value = query.trim()
  activeQuickCreateSelect.value = 'brand'
  showBrandModal.value = true
}

const openCreateCategoryModal = (query: string) => {
  pendingCategoryName.value = query.trim()
  activeQuickCreateSelect.value = 'category'
  showCategoryModal.value = true
}

const openCreateSubcategoryModal = (query: string) => {
  pendingSubcategoryName.value = query.trim()
  activeQuickCreateSelect.value = 'subcategory'
  showSubcategoryModal.value = true
}

const onBrandCreated = (brand: any) => {
  brandSelectedRow.value = brand
}

const onCategoryCreated = (category: any) => {
  selectedRow.value = category
}

const onSubcategoryCreated = (subcategory: any) => {
  subselectedRow.value = subcategory
}

watch(showBrandModal, (open) => {
  if (!open && activeQuickCreateSelect.value === 'brand') {
    focusSelectTrigger(brandSelectRef)
    activeQuickCreateSelect.value = null
  }
})

watch(showCategoryModal, (open) => {
  if (!open && activeQuickCreateSelect.value === 'category') {
    focusSelectTrigger(categorySelectRef)
    activeQuickCreateSelect.value = null
  }
})

watch(showSubcategoryModal, (open) => {
  if (!open && activeQuickCreateSelect.value === 'subcategory') {
    focusSelectTrigger(subcategorySelectRef)
    activeQuickCreateSelect.value = null
  }
})

/* -----------------------------
WATCHERS
------------------------------ */

/* Reset sub + brand when category changes */
watch(subcategories, (newSubcategories) => {
  if (
    subselectedRow.value?.id &&
    newSubcategories?.some((subcategory: any) => subcategory.id === subselectedRow.value.id)
  ) {
    return
  }

  subselectedRow.value = {}
})

watch(brands, (newBrands) => {
  if (
    brandSelectedRow.value?.id &&
    newBrands?.some((brand: any) => brand.id === brandSelectedRow.value.id)
  ) {
    return
  }

  brandSelectedRow.value = {}
})

/* Edit → Name */
watch(
  () => props.editName,
  (val) => {
    name.value = val ?? ''
  },
  { immediate: true }
)

/* Edit → Description */
watch(
  () => props.editDescription,
  (val) => {
    description.value = val ?? ''
  },
  { immediate: true }
)

/* Edit → Category */
watch(
  [() => props.editCategory, categories],
  ([newCategory, newCategories]) => {
    if (newCategory && newCategories?.length) {
      selectedRow.value =
        newCategories.find(
          (c) => c.id === newCategory
        ) || {}
    } else {
      selectedRow.value = {}
    }
  },
  { immediate: true }
)

/* Edit → Subcategory */
watch(
  [() => props.editSubcategory, subcategories],
  ([newSub, newSubs]) => {
    if (newSub && newSubs?.length) {
      subselectedRow.value =
        newSubs.find(
          (s) => s.id === newSub
        ) || {}
    } else {
      subselectedRow.value = {}
    }
  },
  { immediate: true }
)

/* Edit → Brand */
watch(
  [() => props.editBrand, brands],
  ([newBrand, newBrands]) => {
    if (newBrand && newBrands?.length) {
      brandSelectedRow.value =
        newBrands.find(
          (b) => b.id === newBrand
        ) || {}
    } else {
      brandSelectedRow.value = {}
    }
  },
  { immediate: true }
)

/* Edit → Collection */
watch(
  [() => props.editCollection, collections],
  ([newCollection, newCollections]) => {
    if (newCollection && newCollections?.length) {
      collectionSelectedRow.value =
        newCollections.find(
          (c) => c.id === newCollection
        ) || {}
    } else {
      collectionSelectedRow.value = {}
    }
  },
  { immediate: true }
)

/* Emit updates */
const emitUpdate = () => {
  emit('update', {
    name: name.value,
    description: description.value,
    category: selectedRow.value,
    subcategory: subselectedRow.value?.id,
    brand: brandSelectedRow.value?.id,
    collection: collectionSelectedRow.value?.id,
    dimensionId: (selectedProductDimension.value as any)?.id ?? null,
    customFields: { ...customValues.value },
    serviceConfigurationIds: [...serviceConfigurationIds.value],
    isServiceProduct: isServiceProduct.value,
  })
}

watch(
  [
    name,
    description,
    selectedRow,
    subselectedRow,
    brandSelectedRow,
    collectionSelectedRow,
    selectedProductDimension,
  ],
  emitUpdate,
  { immediate: true }
)

// Separate watcher: customValues is a ref to a plain object, so it needs a deep
// watch to catch per-key edits.
watch(customValues, emitUpdate, { deep: true })
watch(serviceConfigurationIds, emitUpdate, { deep: true })
watch(isServiceProduct, emitUpdate)
</script>

<!-- ================= TEMPLATE ================= -->

<template id="create">
  <UCheckbox v-if="afterSales.enabled.value && !hideCustomFields && !rentalMode" v-model="isServiceProduct" label="Service product / repair part" help="Uses the same variants, pricing and stock as other products." class="mb-4" />
  <AfterSalesProductSelector v-if="afterSales.enabled.value && !hideCustomFields && !rentalMode" v-model="serviceConfigurationIds" />
  <div class="text-xl mb-4">Create</div>
  <hr class="h-px my-4 bg-gray-200 border-0 dark:bg-gray-700" />

  <div class="grid grid-cols-2 gap-4 mb-3">

    <!-- NAME -->
    <UFormGroup label="Name" v-if="productInputs?.name || rentalMode">
      <UInput
        v-model="name"
        v-bind="nameAttrs"
        class="w-full"
      />
    </UFormGroup>

    <!-- BRAND (SELECT MENU now) -->
    <UFormGroup label="Brand" v-if="productInputs?.brand">
      <div ref="brandSelectRef" @keydown.capture.enter="restoreSelectFocus" @click.capture="restoreSelectFocus">
      <USelectMenu
        v-model="brandSelectedRow"
        :options="brands"
        option-key="id"
        track-by="id"
        searchable
        option-attribute="name"
        searchable-placeholder="Search a Brand..."
      >
        <template #label>
          <span
            v-if="Object.keys(brandSelectedRow).length"
            class="truncate"
          >
            {{ brandSelectedRow.name }}
          </span>
          <span v-else>Select</span>
        </template>

        <template #leading>
          <UIcon
            v-if="!brandSelectedRow.image"
            name="i-heroicons-user-circle"
            class="w-5 h-5"
          />
          <UAvatar
            v-else
            :src="`https://images.markit.co.in/${brandSelectedRow.image}`"
            size="2xs"
          />
        </template>

        <template #option="{ option: brand }">
          <UIcon
            v-if="!brand.image"
            name="i-heroicons-user-circle"
            class="w-5 h-5"
          />
          <UAvatar
            v-else
            :src="`https://images.markit.co.in/${brand.image}`"
            size="2xs"
          />
          <span class="truncate">
            {{ brand.name }}
          </span>
        </template>

        <template #option-empty="{ query }">
          <UButton
            size="xs"
            variant="ghost"
            block
            icon="i-heroicons-plus"
            :label="`Create '${query}'`"
            :disabled="!query?.trim()"
            @pointerdown.prevent.stop
            @mousedown.prevent.stop
            @click.prevent.stop="openCreateBrandModal(query)"
          />
        </template>
      </USelectMenu>
      </div>
    </UFormGroup>

    <!-- CATEGORY -->
    <UFormGroup label="Category" v-if="productInputs?.category || rentalMode">
      <div ref="categorySelectRef" @keydown.capture.enter="restoreSelectFocus" @click.capture="restoreSelectFocus">
      <USelectMenu
        v-model="selectedRow"
        :options="categories"
        option-key="id"
        track-by="id"
        searchable
        option-attribute="name"
      >
        <template #label>
          <span v-if="selectedRow?.name">
            {{ selectedRow.name }}
          </span>
          <span v-else>Select</span>
        </template>

        <template #option-empty="{ query }">
          <UButton
            size="xs"
            variant="ghost"
            block
            icon="i-heroicons-plus"
            :label="`Create '${query}'`"
            :disabled="!query?.trim()"
            @pointerdown.prevent.stop
            @mousedown.prevent.stop
            @click.prevent.stop="openCreateCategoryModal(query)"
          />
        </template>
      </USelectMenu>
      </div>
    </UFormGroup>

    <!-- SUBCATEGORY -->
    <UFormGroup label="Sub-Category" v-if="productInputs?.subcategory">
      <div ref="subcategorySelectRef" @keydown.capture.enter="restoreSelectFocus" @click.capture="restoreSelectFocus">
      <USelectMenu
        v-model="subselectedRow"
        :options="subcategories"
        option-key="id"
        track-by="id"
        searchable
        option-attribute="name"
      >
        <template #label>
          <span v-if="subselectedRow?.name">
            {{ subselectedRow.name }}
          </span>
          <span v-else>Select</span>
        </template>

        <template #option-empty="{ query }">
          <UButton
            size="xs"
            variant="ghost"
            block
            icon="i-heroicons-plus"
            :label="`Create '${query}'`"
            :disabled="!query?.trim()"
            @pointerdown.prevent.stop
            @mousedown.prevent.stop
            @click.prevent.stop="openCreateSubcategoryModal(query)"
          />
        </template>
      </USelectMenu>
      </div>
    </UFormGroup>

    <!-- COLLECTION -->
    <UFormGroup v-if="props.showCollection !== false" label="Collection">
      <div ref="collectionSelectRef" @keydown.capture.enter="restoreSelectFocus" @click.capture="restoreSelectFocus">
      <USelectMenu
        v-model="collectionSelectedRow"
        :options="collections"
        option-key="id"
        track-by="id"
        searchable
        option-attribute="name"
      >
        <template #label>
          <span v-if="collectionSelectedRow?.name">
            {{ collectionSelectedRow.name }}
          </span>
          <span v-else>Select</span>
        </template>

        <template #option="{ option: collection }">
          <UIcon
            v-if="!collection.image"
            name="i-heroicons-squares-2x2"
            class="w-5 h-5"
          />
          <UAvatar
            v-else
            :src="`https://images.markit.co.in/${collection.image}`"
            size="2xs"
          />
          <span class="truncate">{{ collection.name }}</span>
        </template>
        <template #option-empty="{ query }">
          <UButton size="xs" variant="ghost" block icon="i-heroicons-plus" :label="`Create '${query}'`" :disabled="!query?.trim()" @pointerdown.prevent.stop @mousedown.prevent.stop @click.prevent.stop="openCreateCollectionModal(query)"/>
        </template>
      </USelectMenu>
      </div>
    </UFormGroup>

    <!-- PRODUCT DIMENSION (ShippingBox, type=product) -->
    <UFormGroup label="Product Dimension" v-if="showProductDimension">
      <div ref="dimensionSelectRef" @keydown.capture.enter="restoreSelectFocus" @click.capture="restoreSelectFocus">
      <USelectMenu
        v-model="selectedProductDimension"
        :options="productDimensions"
        option-key="id"
        track-by="id"
        searchable
        option-attribute="name"
        placeholder="Select a dimension"
      >
        <template #label>
          <span v-if="selectedProductDimension?.name">{{ selectedProductDimension.name }}</span>
          <span v-else>Select</span>
        </template>
        <template #option="{ option }">
          <UIcon name="i-heroicons-tag" class="w-4 h-4" />
          <span class="truncate">{{ option.name }}</span>
          <span class="text-xs text-gray-400 ml-auto">{{ option.weight != null ? option.weight + ' kg' : '' }}</span>
        </template>
        <template #option-empty>
          <span class="text-xs text-gray-400">No product dimensions — add them in Products → Dimensions</span>
        </template>
      </USelectMenu>
      </div>
    </UFormGroup>

    <!-- DESCRIPTION -->
    <UFormGroup
      label="Description"
      class="md:col-span-2"
      v-if="productInputs?.description"
    >
      <UTextarea
        v-model="description"
        v-bind="descriptionAttrs"
        :rows="4"
        class="w-full"
      />
    </UFormGroup>

    <!-- CUSTOM FIELDS (Settings → Products → Create fields) -->
    <UFormGroup
      v-for="field in visibleCustomFields"
      :key="field.id"
      :label="field.label"
      :required="field.required"
    >
      <div v-if="field.type === 'SELECT'" class="flex items-center gap-1">
        <div
          ref="customSelectRefs"
          class="flex-1"
          @keydown.capture.enter="restoreSelectFocus"
          @click.capture="restoreSelectFocus"
        >
          <USelectMenu
            v-model="customValues[field.key]"
            :options="field.options"
            searchable
            :searchable-placeholder="`Search ${field.label}...`"
            class="w-full"
          >
            <template #label>
              <span v-if="customValues[field.key]" class="truncate">
                {{ customValues[field.key] }}
              </span>
              <span v-else>Select</span>
            </template>
          </USelectMenu>
        </div>
        <UButton
          v-if="!field.required && customValues[field.key]"
          icon="i-heroicons-x-mark-20-solid"
          color="gray"
          variant="ghost"
          square
          :aria-label="`Clear ${field.label}`"
          @click="customValues[field.key] = ''"
        />
      </div>

      <UInput
        v-else
        v-model="customValues[field.key]"
        :placeholder="`Enter ${field.label.toLowerCase()}`"
        class="w-full"
      />
    </UFormGroup>
  </div>

  <AddProductQuickCreateCollectionModal v-if="props.showCollection !== false" v-model="showCollectionModal" :preset-name="pendingCollectionName" @created="value => collectionSelectedRow = value"/>

  <AddProductQuickCreateBrandModal
    v-model="showBrandModal"
    :preset-name="pendingBrandName"
    @created="onBrandCreated"
  />

  <AddProductQuickCreateCategoryModal
    v-model="showCategoryModal"
    :preset-name="pendingCategoryName"
    @created="onCategoryCreated"
  />

  <AddProductQuickCreateSubcategoryModal
    v-model="showSubcategoryModal"
    :preset-name="pendingSubcategoryName"
    :preset-category-id="selectedRow?.id"
    :preset-category-name="selectedRow?.name"
    @created="onSubcategoryCreated"
  />
</template>
