import { OFFLINE_TILL_KEY, REFRESH_INTERVAL, pendingBills, queueBill, readCatalog, refreshCatalog, syncBills } from './storage.mjs'

const element = id => document.getElementById(id)
const status = message => { element('status').textContent = message }
const till = localStorage.getItem(OFFLINE_TILL_KEY)
const cart = new Map()
let catalog
let running = false
let saving = false

function amount(value) {
  const currency = /^[A-Z]{3}$/.test(catalog?.currency) ? catalog.currency : 'INR'
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(value)
}

function rowName(item) {
  return [item.subcategoryName, item.variantName, item.productName].filter(Boolean).join(' ')
}

function billLine(item, qty) {
  const rate = Number(item.price)
  const discount = Math.min(0, Number(item.discountPrice ?? item.price) - rate)
  const discountedRate = rate + discount
  const rule = item.taxRule
  const tax = Number((rule?.type === 'FIXED' ? rule.fixed
    : rule?.type === 'VARIABLE' ? discountedRate > rule.threshold ? rule.above : rule.below
      : item.tax) ?? 0)
  const value = Number((qty * discountedRate * (catalog.isTaxIncluded ? 1 : 1 + tax / 100)).toFixed(2))
  return {
    item: { connect: { id: item.id } },
    variant: { connect: { id: item.variantId } },
    category: { connect: { id: item.categoryId } },
    name: rowName(item), barcode: item.barcode, size: item.size, qty, rate, discount, tax, value,
  }
}

function renderCart() {
  const rows = []
  let total = 0
  for (const { item, qty } of cart.values()) {
    const row = document.createElement('tr')
    const line = billLine(item, qty)
    row.insertCell().textContent = [line.name, item.size].filter(Boolean).join(' · ')
    const input = document.createElement('input')
    Object.assign(input, { type: 'number', min: 1, max: item.qty, step: 1, value: qty, disabled: saving })
    input.setAttribute('aria-label', `Quantity for ${line.name}`)
    input.onchange = () => {
      const value = input.valueAsNumber
      if (Number.isInteger(value) && value >= 1 && value <= item.qty) cart.set(item.id, { item, qty: value })
      else status(`Enter a quantity from 1 to ${item.qty}.`)
      renderCart()
    }
    row.insertCell().append(input)
    row.insertCell().textContent = amount(line.value)
    const remove = document.createElement('button')
    remove.textContent = 'Remove'
    remove.disabled = saving
    remove.setAttribute('aria-label', `Remove ${line.name}`)
    remove.onclick = () => { cart.delete(item.id); renderCart(); element('barcode').focus() }
    row.insertCell().append(remove)
    rows.push(row)
    total += line.value
  }
  element('cart').replaceChildren(...rows)
  element('total').textContent = `Total ${amount(total)}`
  element('save').disabled = !rows.length || saving
}

function renderPending(bills, issues = []) {
  element('pending-count').textContent = `Pending sync (${bills.length})`
  element('pending').replaceChildren(...bills.map(bill => {
    const line = document.createElement('li')
    const issue = issues.find(entry => entry.uuid === bill.uuid)
    line.textContent = `${bill.uuid.slice(0, 8)} · ${amount(bill.body.payload.grandTotal)} · ${issue?.message || 'Saved on this device'}`
    return line
  }))
}

function activeTill() {
  return !!till && localStorage.getItem(OFFLINE_TILL_KEY) === till
}

async function synchronize(refresh = false) {
  if (!activeTill() || !navigator.onLine || running || saving) return
  running = true
  element('sync-now').disabled = true
  try {
    const { pending, issues } = await syncBills(till)
    renderPending(pending, issues)
    if (refresh && activeTill() && !cart.size) catalog = await refreshCatalog(catalog.companyId, catalog.userId)
    status(pending.length ? 'Some bills are still pending.' : 'All saved bills are synced.')
  } catch (error) {
    status(error.message)
  } finally {
    running = false
    element('sync-now').disabled = false
  }
}

async function start() {
  const requestedBranch = new URLSearchParams(location.search).get('entryCompany')
  catalog = activeTill() ? await readCatalog(till) : null
  if (!catalog) {
    status('Open Billing while online and choose Prepare offline till.')
    return
  }
  if (requestedBranch && requestedBranch !== catalog.companyId) {
    status('Offline Billing is unavailable for this branch. Prepare its catalog while online.')
    return
  }
  element('online-billing').href = `/erp/billing?entryCompany=${encodeURIComponent(catalog.companyId)}`
  element('branch').textContent = `${catalog.companyName} · Catalog updated ${new Date(catalog.refreshedAt).toLocaleString()}`
  element('checkout').hidden = false
  element('sync').hidden = false
  status('Cash sales are saved on this device until they sync.')
  renderCart()
  renderPending(await pendingBills(till))
  element('barcode').focus()

  element('scan').onsubmit = event => {
    event.preventDefault()
    if (!activeTill() || saving) return
    const input = element('barcode')
    const matches = catalog.items.filter(item => item.barcode === input.value.trim())
    if (matches.length !== 1) {
      status(matches.length ? 'More than one item has this barcode. Resolve the barcode in online Billing.' : 'Item unavailable offline.')
      input.select()
      return
    }
    const [item] = matches
    const qty = (cart.get(item.id)?.qty || 0) + 1
    if (qty > item.qty) {
      status(`Only ${item.qty} available in the downloaded catalog.`)
      input.select()
      return
    }
    cart.set(item.id, { item, qty })
    input.value = ''
    status('Item added.')
    renderCart()
  }

  element('save').onclick = async () => {
    if (!activeTill() || saving || !cart.size) return
    saving = true
    renderCart()
    const lines = [...cart.values()].map(({ item, qty }) => billLine(item, qty))
    const uuid = crypto.randomUUID()
    try {
      catalog = await queueBill(till, {
        uuid, offlineCash: true, companyId: catalog.companyId, userId: catalog.userId,
        billPoints: 0, items: lines.map(line => ({ id: line.item.connect.id })),
        payload: {
          entries: { create: lines }, paymentMethod: 'Cash', paymentStatus: 'PAID', type: 'BILL',
          subtotal: Number(lines.reduce((sum, line) => sum + line.rate * line.qty, 0).toFixed(2)),
          grandTotal: Number(lines.reduce((sum, line) => sum + line.value, 0).toFixed(2)),
          createdAt: new Date().toISOString(),
          company: { connect: { id: catalog.companyId } },
          companyUser: { connect: { companyId_userId: { companyId: catalog.companyId, userId: catalog.userId } } },
        },
      })
      cart.clear()
      status(`Sale ${uuid.slice(0, 8)} saved on this device. Pending sync.`)
      renderPending(await pendingBills(till))
    } catch (error) {
      status(error.message)
    } finally {
      saving = false
      renderCart()
      element('barcode').focus()
    }
  }

  element('sync-now').onclick = () => {
    if (navigator.onLine) void synchronize()
    else status('Reconnect to sync saved bills.')
  }
  addEventListener('online', () => void synchronize(true))
  addEventListener('storage', event => {
    if (event.key !== OFFLINE_TILL_KEY || activeTill()) return
    element('checkout').hidden = true
    element('sync').hidden = true
    status('This till is no longer active. Open Billing while online.')
  })
  setInterval(() => void synchronize(true), REFRESH_INTERVAL)
  if (navigator.onLine) void synchronize()
}

start().catch(error => status(error.message))
