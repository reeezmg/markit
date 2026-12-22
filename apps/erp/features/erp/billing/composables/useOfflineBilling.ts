type CatalogItem = {
  id: string
  barcode: string
  qty: number
  size: string | null
  variantId: string
  variantName: string
  unit: string | null
  productName: string
  categoryId: string
  subcategoryName: string | null
  price: number
  discountPrice: number | null
  tax: number
  cost: number | null
}

// The same browser module is loaded by the public service-worker fallback.
const storageUrl = '/billing-offline/storage.mjs'
const refreshEvery = 15 * 60 * 1000

export function useOfflineBilling(companyScope: ReturnType<typeof useCompanyScope>) {
  const toast = useToast()
  const enabled = ref(false)
  const online = ref(true)
  const busy = ref(false)
  const pending = ref(0)
  const message = ref('')
  const key = computed(() => JSON.stringify([companyScope.companyId.value, companyScope.auth.session.value?.id]))
  const itemsByBarcode = new Map<string, CatalogItem | null>()
  let timer: ReturnType<typeof setInterval> | undefined
  let mounted = false

  function cacheItems(items: CatalogItem[]) {
    itemsByBarcode.clear()
    for (const item of items) itemsByBarcode.set(item.barcode, itemsByBarcode.has(item.barcode) ? null : item)
  }

  async function run(action: 'open' | 'prepare' | 'refresh') {
    if (!mounted || busy.value || !companyScope.companyId.value) return
    const currentKey = key.value
    const companyId = companyScope.companyId.value
    const userId = companyScope.auth.session.value?.id
    if (!userId) return
    busy.value = true
    try {
      const storage = await import(/* @vite-ignore */ storageUrl)
      let catalog = await storage.readCatalog(currentKey)
      const activeKey = localStorage.getItem(storage.OFFLINE_TILL_KEY)
      const active = activeKey === currentKey
      if (currentKey !== key.value || !mounted) return
      if (activeKey && !active) localStorage.removeItem(storage.OFFLINE_TILL_KEY)
      enabled.value = !!catalog && active
      if (enabled.value) cacheItems(catalog.items)
      pending.value = (await storage.pendingBills(currentKey)).length
      if (!navigator.onLine) return
      if (pending.value) {
        const result = await storage.syncBills(currentKey)
        if (currentKey !== key.value || !mounted) return
        pending.value = result.pending.length
        message.value = result.issues[0]?.message || ''
      }
      if (action === 'prepare' || (action === 'refresh' && enabled.value)) {
        if (action === 'prepare') {
          const registration = await navigator.serviceWorker?.getRegistration()
          const paths = [storage.OFFLINE_BILLING_URL, storageUrl, '/billing-offline/till.mjs', '/billing-offline/till.css']
          const assets = await Promise.all(paths.map(path => caches.match(path)))
          if (!registration?.active || assets.some(asset => !asset)) throw Error('Offline Billing is still loading. Try preparing the till again.')
        }
        catalog = await storage.refreshCatalog(companyId, userId)
        if (currentKey !== key.value || !mounted) return
        if (action === 'prepare') {
          localStorage.setItem(storage.OFFLINE_TILL_KEY, currentKey)
          void navigator.storage?.persist?.().catch(() => false)
        }
        enabled.value = true
        cacheItems(catalog.items)
      }
    } catch (error) {
      if (action === 'prepare' && mounted && key.value === currentKey) {
        toast.add({ title: 'Could not prepare offline Billing', description: (error as Error).message, color: 'orange' })
      }
    } finally {
      busy.value = false
      if (mounted && key.value !== currentKey) void run('open')
    }
  }

  const reconnect = () => { online.value = true; void run('refresh') }
  const disconnect = () => { online.value = false }
  const updateSelection = (event: StorageEvent) => {
    if (event.key === 'storetools:offline-till') {
      enabled.value = false
      itemsByBarcode.clear()
      void run('open')
    }
  }
  watch(key, () => {
    enabled.value = false
    pending.value = 0
    message.value = ''
    itemsByBarcode.clear()
    void run('open')
  })

  onMounted(() => {
    mounted = true
    online.value = navigator.onLine
    void run('open')
    timer = setInterval(() => void run('refresh'), refreshEvery)
    addEventListener('online', reconnect)
    addEventListener('offline', disconnect)
    addEventListener('storage', updateSelection)
  })

  onBeforeUnmount(() => {
    mounted = false
    clearInterval(timer)
    removeEventListener('online', reconnect)
    removeEventListener('offline', disconnect)
    removeEventListener('storage', updateSelection)
  })

  function cachedItem(barcode: string) {
    const item = enabled.value ? itemsByBarcode.get(barcode) : null
    if (!item) return null
    return {
      id: item.id, barcode: item.barcode, size: item.size, qty: item.qty, catalogPrice: [item.price, item.discountPrice],
      variant: {
        id: item.variantId, name: item.variantName, unit: item.unit, sprice: Number(item.price),
        dprice: Number(item.discountPrice), pprice: Number(item.cost), tax: item.tax,
        product: {
          name: item.productName, categoryId: item.categoryId,
          subcategory: item.subcategoryName ? { name: item.subcategoryName } : null,
        },
      },
    }
  }

  async function verifyPrices(lines: { id?: string, barcode?: string, name?: string, _catalogPrice?: [number, number | null] }[]) {
    const cached = lines.filter(line => line.id && line._catalogPrice)
    if (!cached.length) return
    const ids = [...new Set(cached.map(line => line.id))]
    const current = new Map<string, { price: number, discountPrice: number | null }>()
    for (let offset = 0; offset < ids.length; offset += 200) {
      const { items } = await companyScope.fetch('/api/bill/offline-catalog', {
        query: { itemIds: ids.slice(offset, offset + 200).join(',') },
      }) as { items: { id: string, price: number, discountPrice: number | null }[] }
      for (const item of items) current.set(item.id, item)
    }
    const changed = cached.filter(line => {
      const live = current.get(line.id!)
      return !live || live.price !== line._catalogPrice![0] || live.discountPrice !== line._catalogPrice![1]
    })
    if (changed.length) {
      for (const line of changed) if (line.barcode) itemsByBarcode.delete(line.barcode)
      throw Error(`Catalog changed for ${changed.map(line => line.name || line.barcode).join(', ')}. Remove and rescan before taking payment.`)
    }
  }

  return { enabled, online, busy, pending, message, prepare: () => run('prepare'), cachedItem, verifyPrices }
}
