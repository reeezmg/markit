<script setup lang="ts">
import { useErpAccess } from '~/apps/erp/features/erp/shared/composables/useErpAccess'
const companyScope = useCompanyScope('table');
const allows = await useErpAccess(companyScope);
const $fetch = companyScope.fetch;

import { Switch } from '@headlessui/vue';

import { sub } from 'date-fns';
import type { Period, Range } from '~/types';
import AwsService from '~/composables/aws';
import { useUpdateCategory, useUpdateManyCategory, useFindManyCategory, useCountCategory, useDeleteCategory, useDeleteManyCategory } from '~/lib/company-hooks/category';
import { useDeleteProduct } from '~/lib/company-hooks/product';
const awsService = new AwsService();
const DeleteCategory = useDeleteCategory({ optimisticUpdate: true });
const DeleteManyCategory = useDeleteManyCategory({ optimisticUpdate: true });
const UpdateCategory = useUpdateCategory({ optimisticUpdate: true });
const DeleteProduct = useDeleteProduct({ optimisticUpdate: true });
const UpdateManyCategory = useUpdateManyCategory({ optimisticUpdate: true });
const router = useRouter();
const useAuth = () => companyScope.auth;
const { forOwner } = useOrganizationActions();
const toast = useToast();
const isCategoryDeleteModalOpen = ref(false)
const deletingCategoryRowIdentity = ref({})
const isProductDeleteModalOpen = ref(false)
const deletingProductRowIdentity = ref({})

// Columns
const columns = [
    {
        key: 'name',
        label: 'Name',
        sortable: true,
    },
    {
        key: 'shortCut',
        label: 'Code',
        sortable: true,
    },
    {
        key: 'products',
        label: 'Products',
        sortable: true,
    },
    {
        key: 'qty',
        label: 'Qty',
        sortable: true,
    },
    {
        key: 'status',
        label: 'Status',
        sortable: true,
    },
    {
        key: 'actions',
        label: 'Actions',
        sortable: false,
    },
];


const subcategorycolumns = [
     {
        key: 'name',
        label: 'Name',
        sortable: true,
    },
   {
        key: 'products',
        label: 'Products',
        sortable: true,
    },
    {
        key: 'qty',
        label: 'Qty',
        sortable: true,
    },

];


const selectedColumns = ref(columns);
const columnsTable = computed(() =>
    useAuth().session.value?.allStores
      ? [{ key: 'company.name', label: 'Store' }, ...columns.filter((column) => selectedColumns.value.includes(column))]
      : columns.filter((column) => selectedColumns.value.includes(column)),
);

// Selected Rows
const selectedRows = ref([]);

// Actions
const active = (selectedRows) => [
    [
        {
            key: 'active',
            label: 'Active',
            icon: 'i-heroicons-check',
            click: () =>
                multiToggle(
                    selectedRows.map((item) => {
                        return item.id;
                    }),
                    true,
                ),
        },
    ],
    [
        {
            key: 'inactive',
            label: 'Inactive',
            icon: 'i-heroicons-x-mark',
            click: () =>
                multiToggle(
                    selectedRows.map((item) => {
                        return item.id;
                    }),
                    false,
                ),
        },
    ],
    [
        {
            key: 'delete',
            label: 'Delete',
            icon: 'i-heroicons-trash',
            click: () => multiDelete(selectedRows),
        },
    ],
];

const action = (row) => allows('manageCategories', row.companyId) ? [
    [
        {
            label: 'Edit',
            icon: 'i-heroicons-pencil-square-20-solid',
            click: () => router.push(`categories/edit/${row.id}`),
        },
    ],
    [
        {
            label: 'Delete',
            icon: 'i-heroicons-trash-20-solid',
            click: () => {
                isCategoryDeleteModalOpen.value = true
                deletingCategoryRowIdentity.value = {name:row.name,id:row.id, productsLength:row.products.length, imageKeys:[row.image, row.banner]}
                }
        },
    ],
] : [];

const productAction = (row) => [
    [
        {
            label: 'Edit',
            icon: 'i-heroicons-pencil-square-20-solid',
            click: () => router.push(`/products/edit/${row.id}`),
        },
    ],
    [
        {
            label: 'Delete',
            icon: 'i-heroicons-trash-20-solid',
             click: () => {
                isProductDeleteModalOpen.value = true
                // Carry the variants' R2 keys so the photos can be dropped from
                // Cloudflare once the product row is gone.
                deletingProductRowIdentity.value = {
                    name: row.name,
                    id: row.id,
                    imageKeys: (row.variants || []).flatMap((v: any) => v.images || []),
                }
                }
        },
    ],
];

// Filters
const todoStatus = [
    {
        key: 'inactive',
        label: 'Inactive',
        value: false,
    },
    {
        key: 'active',
        label: 'Active',
        value: true,
    },
];

const search = ref('');
const selectedStatus = ref<any>([]);
const searchStatus = ref(undefined);

const resetFilters = () => {
    search.value = '';
    selectedStatus.value = [];
    page.value = 1;
};

// Pagination
const sort = ref({ column: 'id', direction: 'asc' as const });
const expand = ref({ openedRows: [], row: null });

const LS_PAGE_COUNT_KEY = 'categories_pageCount';
const SS_PAGE_KEY = 'categories_page';

const page = ref(1);
const pageCount = ref(10);

onMounted(() => {
    pageCount.value = Number(localStorage.getItem(LS_PAGE_COUNT_KEY)) || 10;
    const savedPage = Number(sessionStorage.getItem(SS_PAGE_KEY)) || 1;
    page.value = savedPage;
});

watch(pageCount, (val) => {
    if (process.client) localStorage.setItem(LS_PAGE_COUNT_KEY, String(val));
    page.value = 1;
});

watch(page, (val) => {
    if (process.client) sessionStorage.setItem(SS_PAGE_KEY, String(val));
});

const pageFrom = computed(() => (page.value - 1) * pageCount.value + 1);
const pageTo = computed(() =>
    Math.min(page.value * pageCount.value, pageTotal.value || 0),
);



// Data
const queryArgs = reactive({
    where: {
        AND: [
            { name: { contains: search.value, mode: 'insensitive' } },
            { companyId: useAuth().session.value?.companyId },
            {
                OR: [{ status: true }, { status: false }],
            },
        ],
    },
    orderBy: {
        [sort.value.column]: sort.value.direction,
    },
    skip: (page.value - 1) * pageCount.value,
    take: pageCount.value,
    select: {
        id:true,
        companyId: true,
        company: { select: { name: true } },
        shortCut:true,
        name:true,
        status:true,
        image:true,
        banner:true,
        products: {
            select:{
                id:true,
                name:true,
                status:true,
                variants:{
                    select:{
                        images:true,
                        sprice:true,
                        items:{
                            select: {
                                qty: true,
                            },
                        }
                    }
                }
            }
        },
        subcategories:{
            select:{
            id:true,
            name:true,
            image:true,
            products: {
                select:{
                    id:true,
                    name:true,
                    status:true,
                    variants:{
                        select:{
                            images:true,
                            sprice:true,
                            items:{
                                select: {
                                    qty: true,
                                },
                            }
                        }
                    }
                }
            },

        }
        }
    },
});

const {
    data: products,
    isLoading,
    error,
    refetch,
} = useFindManyCategory(queryArgs);

// Total count of matching categories (independent of the current page's `take`),
// so pagination shows the correct number of pages.
const countArgs = computed(() => ({ where: queryArgs.where }));
const { data: pageTotal } = useCountCategory(countArgs);

// If the restored page is beyond the last page (e.g. data was deleted), snap back to 1
watch(pageTotal, (total) => {
    if (!total) return;
    const lastPage = Math.ceil(total / pageCount.value);
    if (page.value > lastPage) page.value = 1;
});

// Precompute total quantity once per category/subcategory so the table cells
// don't re-run the nested products->variants->items reduce on every render
// (which made expanding a row noticeably slow).
const computeQty = (productList) =>
    productList?.reduce((productTotal, product) => {
        const variantQty = product.variants?.reduce((variantTotal, variant) => {
            const itemQty = variant.items?.reduce(
                (itemTotal, item) => itemTotal + (item.qty || 0),
                0,
            ) || 0;
            return variantTotal + itemQty;
        }, 0) || 0;
        return productTotal + variantQty;
    }, 0) || 0;

const tableRows = computed(() =>
    (products.value || []).map((category) => ({
        ...category,
        totalQty: computeQty(category.products),
        productsCount: category.products?.length || 0,
        subcategories: category.subcategories?.map((sub) => ({
            ...sub,
            totalQty: computeQty(sub.products),
            productsCount: sub.products?.length || 0,
        })) || [],
    })),
);


watchEffect(() => {
    queryArgs.where.AND[0].name = { contains: search.value, mode: 'insensitive' };
    queryArgs.where.AND[2].OR = selectedStatus.value?.length
        ? selectedStatus.value.map((item: any) => ({ status: item.value }))
        : [{ status: true }, { status: false }];
    queryArgs.orderBy = {
        [sort.value.column]: sort.value.direction,
    };
    queryArgs.skip = (page.value - 1) * pageCount.value;
    queryArgs.take = parseInt(pageCount.value);

    refetch();
});

watch([search, selectedStatus], () => {
    page.value = 1;
});

const removeCategory = async () => {
    if(deletingCategoryRowIdentity.value.productsLength){
        toast.add({
            title: 'Category Deletion failed!',
            description:`Please clear product of category "${deletingCategoryRowIdentity.value.name}" either by deleting or changing its category.`,
            color: 'red'
        });
    }else{
  try {
     await DeleteCategory.mutateAsync({ where: { id:deletingCategoryRowIdentity.value.id } });
     await awsService.deleteObjects(deletingCategoryRowIdentity.value.imageKeys || []);
  } catch (err) {
    console.log(err);
  }finally{
    isCategoryDeleteModalOpen.value = false;
    }
}
};

const removeProduct = async () => {
  try {
     await DeleteProduct.mutateAsync({ where: { id:deletingProductRowIdentity.value.id } });
     await awsService.deleteObjects(deletingProductRowIdentity.value.imageKeys || []);
  } catch (err) {
    console.log(err);
  }
  finally{
    isProductDeleteModalOpen.value = false;
    }
};


 function multiToggle(ids, status: boolean) {
    console.log(ids);
    try {
         UpdateManyCategory.mutate({
            where: { id: { in: ids } },
            data: { status: status },
        });
    } catch (error) {
        // Handle error
        console.error('Error updating product status:', error);
    }
}

 function multiDelete(rows) {
    // Categories that still have products cannot be deleted
    const withProducts = rows.filter((r) => r.products?.length);
    const deletable = rows.filter((r) => !r.products?.length).map((r) => r.id);

    if (withProducts.length) {
        toast.add({
            title: 'Some categories were not deleted',
            description: `Clear products from: ${withProducts.map((r) => r.name).join(', ')}`,
            color: 'red',
        });
    }

    if (!deletable.length) return;

    try {
        DeleteManyCategory.mutate({ where: { id: { in: deletable } } });
        selectedRows.value = [];
        toast.add({ title: 'Categories deleted', color: 'green' });
    } catch (error) {
        console.error('Error deleting categories:', error);
    }
}

 function toggleStatus(id) {
    const productToUpdate = products.value.find((item) => item.id === id);
    if (!productToUpdate) return;

    const updatedStatus = !productToUpdate.status;

    try {
         UpdateCategory.mutate({
            where: { id },
            data: { status: updatedStatus },
        });
    } catch (error) {
        console.error('Error updating product status:', error);
    }
}

const downloadReport = async () => {
    try {
        const response = await $fetch<ArrayBuffer>('/api/category/stock-by-category.pdf', {
            method: 'GET',
            headers: {
                Accept: 'application/pdf',
            },
            responseType: 'arrayBuffer',
        });

        const blob = new Blob([response], { type: 'application/pdf' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', 'stock-by-category.pdf');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
    } catch (error) {
        console.error('Error downloading PDF:', error);
        toast.add({
            title: 'Download failed!',
            description: 'There was an error downloading the report.',
            color: 'red',
        });
    }
};

watch(companyScope.readIds, () => { page.value = 1; });
</script>

<template>
    <UDashboardPanelContent class="pb-24">
        <UCard
            class="w-full"
            :ui="{
                base: '',
            
                divide: 'divide-y divide-gray-200 dark:divide-gray-700',
                header: { padding: 'px-4 py-5' },
                body: {
                    padding: '',
                    base: 'divide-y divide-gray-200 dark:divide-gray-700',
                },
                footer: { padding: 'p-4' },
            }"
        >

      <div class="flex flex-col sm:flex-row justify-between gap-3 px-4 py-3 w-full">
  <!-- Left side: Search + Status -->
  <div class="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
          <CompanyTableFilter />
    <UInput
      v-model="search"
      icon="i-heroicons-magnifying-glass-20-solid"
      placeholder="Search..."
      class="w-full sm:w-60"
    />
    <USelectMenu
      v-model="selectedStatus"
      :options="todoStatus"
      multiple
      placeholder="Status"
      class="w-full sm:w-60"
    />
  </div>

  <!-- Right side: Add Button aligned to end -->
<div
  class="
    w-full
    flex
    flex-col
    gap-2
    sm:flex-row
    sm:justify-end
    sm:items-center
  "
>
  <UButton
    icon="i-heroicons-arrow-down-tray"
    size="sm"
    color="primary"
    variant="solid"
    label="Download"
    class="w-full sm:w-40"
    @click="downloadReport()"
  />

  <UButton
    icon="i-heroicons-plus"
    size="sm"
    color="primary"
    variant="solid"
    label="Add Category"
    class="w-full sm:w-40"
    v-if="allows('manageCategories')" @click="() => router.push('categories/add')"
  />
</div>

</div>

           
            <!-- Header and Action buttons -->
            <div class="flex justify-between items-center w-full px-4 py-3">
                <div class="flex items-center gap-1.5">
                    <span class="text-sm leading-5 sm:block hidden">Rows per page:</span>
                    <USelect
                        v-model="pageCount"
                        :options="[3, 5, 10, 20, 30, 40]"
                        class="me-2 w-20"
                        size="xs"
                    />
                </div>

                <div class="flex gap-1.5 items-center z-10">
                    <UDropdown
                        v-if="selectedRows.length > 1"
                        :items="active(selectedRows)"
                        :ui="{ width: 'w-36' }"
                    >
                        <UButton
                            icon="i-heroicons-chevron-down"
                            trailing
                            color="gray"
                            size="xs"
                        >
                            Mark as
                        </UButton>
                    </UDropdown>

                    <USelectMenu
                        v-model="selectedColumns"
                        :options="columns"
                        multiple
                    >
                        <UButton
                            icon="i-heroicons-view-columns"
                            color="gray"
                            size="xs"
                        >
                            Columns
                        </UButton>
                    </USelectMenu>

                    <UButton
                        icon="i-heroicons-funnel"
                        color="gray"
                        size="xs"
                        :disabled="search === '' && selectedStatus.length === 0"
                        @click="resetFilters"
                    >
                        Reset
                    </UButton>
                </div>
            </div>

            <!-- Table -->
            <UTable
                v-model="selectedRows"
                v-model:sort="sort"
                v-model:expand="expand"
                :rows="tableRows"
                :columns="columnsTable"
                :loading="isLoading"
                sort-asc-icon="i-heroicons-arrow-up"
                sort-desc-icon="i-heroicons-arrow-down"
                sort-mode="manual"
                
                :ui="{

                    default: { checkbox: { color: 'gray' } },
                }"
            >
                <template #actions-data="{ row }">
                    <UDropdown :items="forOwner(action(row), row.companyId)">
                        <UButton
                            color="gray"
                            variant="ghost"
                            icon="i-heroicons-ellipsis-horizontal-20-solid"
                        />
                    </UDropdown>
                </template>

                <template #status-data="{ row }">
                    <Switch
                        v-model="row.status"
                        @click="toggleStatus(row.id)"
                        :class="[
                            row.status ? 'bg-orange-400' : 'bg-gray-200',
                            'relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-orange-400 focus:ring-offset-2',
                        ]"
                    >
                        <span class="sr-only">Use setting</span>
                        <span
                            :class="[
                                row.status ? 'translate-x-5' : 'translate-x-0',
                                'pointer-events-none relative inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
                            ]"
                        >
                            <span
                                :class="[
                                    row.status
                                        ? 'opacity-0 duration-100 ease-out'
                                        : 'opacity-100 duration-200 ease-in',
                                    'absolute inset-0 flex h-full w-full items-center justify-center transition-opacity',
                                ]"
                                aria-hidden="true"
                            >
                                <svg
                                    class="h-3 w-3 text-gray-400"
                                    fill="none"
                                    viewBox="0 0 12 12"
                                >
                                    <path
                                        d="M4 8l2-2m0 0l2-2M6 6L4 4m2 2l2 2"
                                        stroke="currentColor"
                                        stroke-width="2"
                                        stroke-linecap="round"
                                        stroke-linejoin="round"
                                    />
                                </svg>
                            </span>
                            <span
                                :class="[
                                    row.status
                                        ? 'opacity-100 duration-200 ease-in'
                                        : 'opacity-0 duration-100 ease-out',
                                    'absolute inset-0 flex h-full w-full items-center justify-center transition-opacity',
                                ]"
                                aria-hidden="true"
                            >
                                <svg
                                    class="h-3 w-3 text-orange-400"
                                    fill="currentColor"
                                    viewBox="0 0 12 12"
                                >
                                    <path
                                        d="M3.707 5.293a1 1 0 00-1.414 1.414l1.414-1.414zM5 8l-.707.707a1 1 0 001.414 0L5 8zm4.707-3.293a1 1 0 00-1.414-1.414l1.414 1.414zm-7.414 2l2 2 1.414-1.414-2-2-1.414 1.414zm3.414 2l4-4-1.414-1.414-4 4 1.414 1.414z"
                                    />
                                </svg>
                            </span>
                        </span>
                    </Switch>
                </template>

                <template #name-data="{ row }">
                    <NuxtLink :to="``">
                        <div class="flex flex-row items-center">
                            <UAvatar
                                :src="`https://images.markit.co.in/${row.image || ''}`"
                                :alt="row.name"
                                size="lg"
                            />
                            <div class="ms-3">{{ row.name }}</div>
                        </div>
                    </NuxtLink>
                </template>

                <template #qty-data="{ row }">
                    {{ row.totalQty }}
                    </template>



                <template #products-data="{ row }">
                    {{ row.productsCount }}
                </template>

                <template #expand="{ row }">
                    <div class="ps-4">
                    <UTable 
                        :rows="row.subcategories" 
                        :columns="subcategorycolumns"
                    >

                      

                <template #name-data="{ row }">
                    <div class="flex flex-row items-center">
                        <UAvatar
                            :src="`https://images.markit.co.in/${row.image}`"
                            :alt="row.name"
                            size="lg"
                        />
                        <div class="ms-3">{{ row.name }}</div>
                    </div>
                </template>

           <template #products-data="{ row }">
                    {{ row.productsCount }}
                </template>

                <template #qty-data="{ row }">
                    {{ row.totalQty }}
                    </template>


                    
                    </UTable>
                    </div>
                </template>
            </UTable>

            <!-- Number of rows & Pagination -->
            <template #footer>
                <div class="flex flex-wrap justify-between items-center">
                    <div>
                        <span class="text-sm leading-5 sm:block hidden">
                            Showing
                            <span class="font-medium">{{ pageFrom }}</span>
                            to
                            <span class="font-medium">{{ pageTo }}</span>
                            of
                            <span class="font-medium">{{ pageTotal }}</span>
                            results
                        </span>
                    </div>

                    <UPagination
                        v-model="page"
                        :page-count="pageCount"
                        :total="pageTotal"
                        :ui="{
                            wrapper: 'flex items-center gap-1',
                            rounded:
                                '!rounded-full min-w-[32px] justify-center',
                            default: {
                                activeButton: {
                                    variant: 'outline',
                                },
                            },
                        }"
                    />
                </div>
            </template>
        </UCard>
    </UDashboardPanelContent>

    
  <UDashboardModal
        v-model="isCategoryDeleteModalOpen"
        title="Delete Category"
        :description="`Are you sure you want to delete category ${deletingCategoryRowIdentity.name}?`"
        icon="i-heroicons-exclamation-circle"
        prevent-close
        :close-button="null"
        :ui="{
            icon: {
                base: 'text-red-500 dark:text-red-400',
            } as any,
            footer: {
                base: 'ml-16',
            } as any,
        }"
    >
        <template #footer>
            <UButton
                color="red"
                label="Delete"
                @click="() =>  removeCategory()"
            />
            <UButton color="white" label="Cancel" @click="isCategoryDeleteModalOpen = false" />
        </template>
    </UDashboardModal>

  <UDashboardModal
        v-model="isProductDeleteModalOpen"
        title="Delete Product"
        :description="`Are you sure you want to delete Product ${deletingProductRowIdentity.name}?`"
        icon="i-heroicons-exclamation-circle"
        prevent-close
        :close-button="null"
        :ui="{
            icon: {
                base: 'text-red-500 dark:text-red-400',
            } as any,
            footer: {
                base: 'ml-16',
            } as any,
        }"
    >
        <template #footer>
            <UButton
                color="red"
                label="Delete"
                @click="() =>  removeProduct()"
            />
            <UButton color="white" label="Cancel" @click="isProductDeleteModalOpen = false" />
        </template>
    </UDashboardModal>
</template>
