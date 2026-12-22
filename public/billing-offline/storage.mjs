export const OFFLINE_TILL_KEY = 'storetools:offline-till'
export const REFRESH_INTERVAL = 15 * 60 * 1000
export const OFFLINE_BILLING_URL = '/billing-offline/index.html'

export function tillKey(companyId, userId) {
  return JSON.stringify([companyId, userId])
}

function withTillLock(key, run) {
  return navigator.locks ? navigator.locks.request(`offline-billing:${key}`, run) : run()
}

async function tillFetch(url, options, timeout) {
  const request = () => fetch(url, { ...options, signal: AbortSignal.timeout(timeout) })
  try {
    return await request()
  } catch (error) {
    if (!navigator.onLine || error.name !== 'TypeError') throw error
    // The online event can fire before the network stack is ready.
    await new Promise(resolve => setTimeout(resolve, 350))
    return request()
  }
}

function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('storetools-billing', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('catalogs', { keyPath: 'key' })
      request.result.createObjectStore('pending', { keyPath: 'uuid' }).createIndex('till', 'key')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transaction(stores, mode, run) {
  const db = await openStorage()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode)
      let result
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(result instanceof Error ? result : tx.error || new Error('Offline storage operation failed.'))
      run(tx, value => { result = value })
    })
  } finally {
    db.close()
  }
}

export function readCatalog(key) {
  return transaction('catalogs', 'readonly', (tx, finish) => {
    const request = tx.objectStore('catalogs').get(key)
    request.onsuccess = () => finish(request.result)
  })
}

export function refreshCatalog(companyId, userId) {
  const key = tillKey(companyId, userId)
  return withTillLock(key, () => downloadCatalog(companyId, userId, key))
}

async function downloadCatalog(companyId, userId, key) {
  const response = await tillFetch('/api/bill/offline-catalog', {
    headers: { 'x-company-id': companyId },
    cache: 'no-store',
  }, 15000)
  if (!response.ok) throw new Error('The branch catalog could not be downloaded.')
  const catalog = await response.json()
  if (catalog.companyId !== companyId || catalog.userId !== userId || !Array.isArray(catalog.items)) {
    throw new Error('The catalog belongs to a different till.')
  }
  const snapshot = { ...catalog, key, refreshedAt: Date.now() }
  await transaction(['catalogs', 'pending'], 'readwrite', tx => {
    const request = tx.objectStore('pending').index('till').getAll(snapshot.key)
    request.onsuccess = () => {
      const quantities = new Map(snapshot.items.map(item => [item.id, item]))
      for (const bill of request.result) {
        for (const line of bill.body.payload.entries.create) {
          const item = quantities.get(line.item.connect.id)
          if (item) item.qty -= line.qty
        }
      }
      snapshot.items = snapshot.items.filter(item => item.qty > 0)
      tx.objectStore('catalogs').put(snapshot)
    }
  })
  return snapshot
}

export function pendingBills(key) {
  return transaction('pending', 'readonly', (tx, finish) => {
    const request = tx.objectStore('pending').index('till').getAll(key)
    request.onsuccess = () => finish(request.result.sort((a, b) => a.savedAt - b.savedAt))
  })
}

export function queueBill(key, body) {
  return transaction(['catalogs', 'pending'], 'readwrite', (tx, finish) => {
    const catalogs = tx.objectStore('catalogs')
    const request = catalogs.get(key)
    request.onsuccess = () => {
      const catalog = request.result
      if (!catalog) {
        finish(new Error('Prepare this till while online before saving offline.'))
        tx.abort()
        return
      }
      const quantities = new Map(catalog?.items.map(item => [item.id, item]) || [])
      for (const line of body.payload.entries.create) {
        const item = quantities.get(line.item.connect.id)
        if (!item || line.qty > item.qty) {
          finish(new Error(`Available offline quantity changed for ${line.name}.`))
          tx.abort()
          return
        }
        item.qty -= line.qty
      }
      catalog.items = catalog.items.filter(item => item.qty > 0)
      catalogs.put(catalog)
      tx.objectStore('pending').add({ key, uuid: body.uuid, savedAt: Date.now(), body })
      finish(catalog)
    }
  })
}

export async function syncBills(key) {
  const sync = async () => {
    const bills = await pendingBills(key)
    const issues = []
    for (const bill of bills) {
      let response
      try {
        response = await tillFetch('/api/bill/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-company-id': bill.body.companyId },
          body: JSON.stringify(bill.body),
        }, 20000)
      } catch {
        break
      }
      const result = await response.json().catch(() => null)
      if (response.ok && result?.billId === bill.uuid) {
        await transaction('pending', 'readwrite', tx => tx.objectStore('pending').delete(bill.uuid))
      } else {
        const message = response.status === 401 ? 'Sign in again to sync this bill.'
          : response.status === 403 ? 'Check that you are signed in as the original cashier for this branch.'
            : 'The server could not confirm this bill. Retry or ask a manager to review it.'
        issues.push({ uuid: bill.uuid, message })
        if ([401, 403, 429].includes(response.status) || response.status >= 500) break
      }
    }
    return { pending: await pendingBills(key), issues }
  }
  return withTillLock(key, sync)
}
