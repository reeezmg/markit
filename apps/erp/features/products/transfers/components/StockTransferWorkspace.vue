<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ArrowRight, ArrowLeftRight, ScanLine, Search, Package, Plus, Minus, X, Check,
  Clock3, RotateCcw, AlertCircle, Camera, Loader2, ChevronDown } from 'lucide-vue-next';
import { addTransferItems, validTransferQuantity, type TransferLine, type TransferProduct,
  type TransferReview, type TransferStockItem } from '../utils/stock-transfer';

const props = defineProps<{ request?: (url: string, options?: any) => Promise<any> }>();
const request = props.request || useRequestFetch();
const companies = ref<{ id: string; name: string }[]>([]);
const source = ref(''), destination = ref(''), note = ref('');
const transferCompanyIds = ref<string[]>([]);
const canCommit = computed(() => [source.value, destination.value].every(id => transferCompanyIds.value.includes(id)));
const lines = ref<TransferLine[]>([]), products = ref<TransferProduct[]>([]);
const history = ref<any[]>([]), detail = ref<any>(null), tab = ref('new');
const query = ref(''), searchInput = ref<HTMLInputElement | null>(null), searching = ref(false);
const selectionPanel = ref<HTMLElement | null>(null);
const loading = ref(true), ready = ref(false), loadError = ref(''), error = ref(''), message = ref('');
const review = ref<TransferReview | null>(null), reviewing = ref(false), saving = ref(false);
const refreshing = ref(false);
const scanning = ref(false);
const changeSource = ref<string | null>(null), camera = ref(false), cameraError = ref('');
const swapping = ref(false);
const scanHost = ref<HTMLElement | null>(null);
const pendingCommit = ref<any>(null), completed = ref<any>(null);
const requestKey = ref('');
let draftKey = '', restore = false, searchGeneration = 0, searchTimer: ReturnType<typeof setTimeout> | undefined;
let scanGeneration = 0, scanner: any = null, detected: any = null, scanBusy = false;
const scanQueue: string[] = [];
let lastScan = '', lastScanAt = 0;
const locked = computed(() => saving.value || reviewing.value || refreshing.value || Boolean(pendingCommit.value));
const modalOpen = computed(() => Boolean(review.value || detail.value || camera.value || changeSource.value !== null));
let previousFocus: HTMLElement | null = null;
watch(modalOpen, async open => {
  if (open) previousFocus = document.activeElement as HTMLElement;
  await nextTick();
  if (open) (document.querySelector('.stock-modal button:not(:disabled), .stock-modal') as HTMLElement | null)?.focus();
  else previousFocus?.focus();
});
const units = computed(() => lines.value.reduce((sum, line) => sum + Number(line.quantity || 0), 0));
const grouped = computed(() => {
  const groups = new Map<string, { id: string; name: string; lines: TransferLine[] }>();
  for (const line of lines.value) {
    if (!groups.has(line.productId)) groups.set(line.productId, { id: line.productId, name: line.productName, lines: [] });
    groups.get(line.productId)!.lines.push(line);
  }
  return [...groups.values()];
});
const sourceName = computed(() => companies.value.find(c => c.id === source.value)?.name || 'Source branch');
const destinationName = computed(() => companies.value.find(c => c.id === destination.value)?.name || 'Choose destination');
const invalid = computed(() => lines.value.some(line => !validTransferQuantity(line.quantity, line.qty)));
const canReview = computed(() => ready.value && source.value && destination.value && source.value !== destination.value &&
  lines.value.length > 0 && !invalid.value && !locked.value && !reviewing.value && !scanning.value);
const errorText = (e: any) => e?.data?.statusMessage || e?.statusMessage || e?.message || 'Please try again.';
const itemLabel = (item: TransferStockItem) => `${item.variantName} · ${item.sizeLabel}: ${item.size || 'Standard'}`;
function payload() {
  return { sourceCompanyId: source.value, destinationCompanyId: destination.value, note: note.value,
    requestKey: requestKey.value, lines: lines.value.map(line => ({ itemId: line.id, quantity: line.quantity })) };
}
function persist() {
  if (!draftKey || restore) return;
  try { localStorage.setItem(draftKey, JSON.stringify({ source: source.value, destination: destination.value,
    note: note.value, lines: lines.value, requestKey: requestKey.value, pendingCommit: pendingCommit.value })); }
  catch { message.value = 'Your browser could not save this draft. Keep this page open until finished.'; }
}
watch([source, destination, note, lines, pendingCommit], () => { if (!restore) { review.value = null; persist(); } }, { deep: true });

async function load() {
  loading.value = true; loadError.value = '';
  try {
    const data = await request('/api/stock-transfers');
    companies.value = data.companies; ready.value = data.ready; history.value = data.history;
    transferCompanyIds.value = data.transferCompanyIds ?? [];
    if (!draftKey) {
      restore = true;
      draftKey = 'stock-transfer-draft:' + data.draftKey;
      requestKey.value = crypto.randomUUID(); source.value = data.headOfficeId || data.companies[0]?.id || '';
      try {
        const draft = JSON.parse(localStorage.getItem(draftKey) || 'null');
        if (draft && Array.isArray(draft.lines) && draft.lines.length <= 500 && typeof draft.requestKey === 'string') {
          const sourceAllowed = data.companies.some((c: any) => c.id === draft.source);
          const destinationAllowed = data.companies.some((c: any) => c.id === draft.destination);
          if (sourceAllowed && (!draft.destination || destinationAllowed)) {
            source.value = draft.source; destination.value = draft.destination || ''; note.value = draft.note || '';
            lines.value = draft.lines; requestKey.value = draft.requestKey; pendingCommit.value = draft.pendingCommit || null;
            if (draft.lines.length) message.value = 'Your unfinished transfer has been restored. Stock will be checked again before moving.';
          }
        }
      } catch { /* A malformed local draft never blocks a new transfer. */ }
      await nextTick(); restore = false;
    }
    await search();
  } catch (e) { loadError.value = errorText(e); }
  finally { loading.value = false; }
}

async function search() {
  const generation = ++searchGeneration;
  if (!source.value) return;
  searching.value = true;
  try {
    const data = await request('/api/stock-transfers/stock', { query: { sourceCompanyId: source.value, q: query.value } });
    if (generation === searchGeneration) products.value = data.products;
  } catch (e) { if (generation === searchGeneration) error.value = errorText(e); }
  finally { if (generation === searchGeneration) searching.value = false; }
}
watch(query, () => {
  clearTimeout(searchTimer);
  if (!scanBusy) searchTimer = setTimeout(() => { if (!scanBusy) void search(); }, 220);
});

function add(items: TransferStockItem[], all = false) {
  if (locked.value) return;
  try {
    const next = addTransferItems(lines.value, items, all);
    if (next.length > 500) throw Error('A transfer can contain up to 500 sizes.');
    lines.value = next; error.value = ''; completed.value = null;
    message.value = all ? 'All available sizes added. You can adjust each quantity below.' : `${items[0]?.productName} · ${items[0]?.size || 'Standard'} added.`;
  } catch (e) { error.value = errorText(e); }
}

async function scan(barcode = query.value.trim()) {
  if (!barcode || locked.value) return;
  clearTimeout(searchTimer);
  query.value = '';
  if (scanBusy) { scanQueue.push(barcode); return; }
  scanBusy = true; scanning.value = true; error.value = '';
  const branch = source.value, generation = ++searchGeneration;
  try {
    const data = await request('/api/stock-transfers/stock', { query: { sourceCompanyId: branch, barcode } });
    if (branch !== source.value || generation !== searchGeneration) return;
    const matches = data.products.flatMap((p: TransferProduct) => p.items).filter((i: TransferStockItem) => data.exactItemIds.includes(i.id));
    if (matches.length === 1) { add(matches); query.value = ''; }
    else if (matches.length > 1) {
      query.value = barcode; products.value = data.products; message.value = 'This barcode matches several stock rows. Choose the size below.';
    } else {
      query.value = barcode;
      await search();
      if (!products.value.length) error.value = 'No available stock for this barcode in the source branch. You can also search by product name.';
      else message.value = 'Choose a product or size from the results.';
    }
  } catch (e) { error.value = errorText(e); }
  finally {
    scanBusy = false;
    if (generation === searchGeneration) searching.value = false;
    if (!camera.value) { searchInput.value?.focus(); searchInput.value?.select(); }
    const next = scanQueue.shift();
    if (next) void scan(next);
    else { scanning.value = false; if (!query.value && branch === source.value) void search(); }
  }
}

function setSource(id: string) {
  if (id === source.value || locked.value) return;
  swapping.value = false;
  if (lines.value.length) { changeSource.value = id; return; }
  applySource(id);
}
function sourceChanged(event: Event) {
  const select = event.target as HTMLSelectElement, id = select.value;
  select.value = source.value;
  setSource(id);
}
function applySource(id: string) {
  const previousSource = source.value;
  scanQueue.length = 0;
  ++searchGeneration; products.value = []; lines.value = []; query.value = ''; review.value = null;
  source.value = id; if (destination.value === id) destination.value = '';
  if (swapping.value) destination.value = previousSource;
  swapping.value = false;
  changeSource.value = null; error.value = ''; completed.value = null; void search();
}
function swap() {
  if (!destination.value || locked.value) return;
  if (lines.value.length) { swapping.value = true; changeSource.value = destination.value; return; }
  const oldSource = source.value; applySource(destination.value); destination.value = oldSource;
}
function quantity(line: TransferLine, value: unknown) { line.quantity = Number(value); error.value = ''; }
async function refreshStock() {
  if (locked.value) return;
  refreshing.value = true;
  try {
    const current = lines.value;
    // Search all selected barcodes so items outside the current result page refresh too.
    const barcodes = [...new Set(current.map(row => row.barcode))], results: any[] = [];
    for (let offset = 0; offset < barcodes.length; offset += 8) {
      results.push(...await Promise.all(barcodes.slice(offset, offset + 8).map(barcode =>
        request('/api/stock-transfers/stock', { query: { sourceCompanyId: source.value, barcode } }))));
    }
    const items = results.flatMap(r => r.products.flatMap((p: TransferProduct) => p.items));
    lines.value = current.map(line => ({ ...line, qty: items.find((i: TransferStockItem) => i.id === line.id)?.qty || 0 }));
    await search(); message.value = 'Available quantities updated. Check any highlighted rows.';
  } catch (e) { error.value = errorText(e); }
  finally { refreshing.value = false; }
}
async function openReview() {
  if (!canReview.value) return;
  reviewing.value = true; error.value = '';
  try { review.value = await request('/api/stock-transfers', { method: 'POST', body: { ...payload(), preview: true } }); }
  catch (e) { error.value = errorText(e); }
  finally { reviewing.value = false; }
}
async function commit() {
  if (!canCommit.value || saving.value || (!review.value && !pendingCommit.value)) return;
  const body = pendingCommit.value || { ...payload(), token: review.value!.token };
  pendingCommit.value = body; persist(); saving.value = true; error.value = '';
  try {
    const result = await request('/api/stock-transfers', { method: 'POST', body });
    completed.value = result; restore = true;
    pendingCommit.value = null; review.value = null; lines.value = []; note.value = '';
    requestKey.value = crypto.randomUUID();
    await nextTick(); restore = false; persist();
    message.value = `${result.snapshot.units} units moved to ${result.snapshot.destinationName}.`;
    const updated = await request('/api/stock-transfers').catch(() => null);
    if (updated) history.value = updated.history;
    await search();
  } catch (e: any) {
    error.value = errorText(e);
    // A transport error can happen after COMMIT. Keep the exact request for a
    // safe retry; editing would turn one uncertain transfer into a second one.
    if (e?.statusCode >= 400 && e.statusCode < 500) { pendingCommit.value = null; review.value = null; }
  } finally { saving.value = false; persist(); }
}

async function openCamera() {
  if (locked.value || !source.value) return;
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHint } = await import('@capacitor/barcode-scanner');
      const result = await CapacitorBarcodeScanner.scanBarcode({ hint: CapacitorBarcodeScannerTypeHint.ALL });
      if (result.ScanResult) await scan(result.ScanResult);
      return;
    }
    camera.value = true; cameraError.value = ''; const generation = ++scanGeneration;
    await nextTick();
    const Quagga = (await import('@ericblade/quagga2')).default;
    if (generation !== scanGeneration || !camera.value) return;
    scanner = Quagga;
    Quagga.init({ inputStream: { type: 'LiveStream', target: scanHost.value!, constraints: { facingMode: 'environment' } },
      decoder: { readers: ['code_128_reader', 'ean_reader', 'ean_8_reader', 'upc_reader'] }, locate: true }, (e: any) => {
      if (generation !== scanGeneration || !camera.value) { try { Quagga.stop(); } catch {} return; }
      if (e) { cameraError.value = 'Camera unavailable. Allow camera access or use a scanner or typed barcode.'; return; }
      detected = (data: any) => {
        const code = data?.codeResult?.code;
        if (!code) return;
        const now = Date.now(), repeatedFrame = lastScan === code && now - lastScanAt < 1400;
        lastScan = code; lastScanAt = now;
        if (!repeatedFrame) void scan(code);
      };
      Quagga.onDetected(detected); Quagga.start();
    });
  } catch (e) { cameraError.value = errorText(e); error.value = errorText(e); }
}
function closeCamera() {
  ++scanGeneration;
  try { if (detected) scanner?.offDetected(detected); scanner?.stop(); } catch {}
  scanHost.value?.querySelectorAll('video').forEach(video => (video.srcObject as MediaStream | null)?.getTracks().forEach(track => track.stop()));
  detected = null; scanner = null; camera.value = false; lastScan = ''; lastScanAt = 0;
}
function escape(event: KeyboardEvent) {
  if (event.key === 'Escape' && !saving.value) { closeCamera(); review.value = null; detail.value = null; changeSource.value = null; }
  if (event.key === 'Tab' && modalOpen.value) {
    const focusable = [...document.querySelectorAll<HTMLElement>('.stock-modal button:not(:disabled), .stock-modal input:not(:disabled), .stock-modal select:not(:disabled), .stock-modal [tabindex="0"]')];
    const first = focusable[0], last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }
}
const date = (value: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value));
onMounted(() => { void load(); document.addEventListener('keydown', escape); });
onBeforeUnmount(() => { clearTimeout(searchTimer); scanQueue.length = 0; ++searchGeneration; closeCamera(); document.removeEventListener('keydown', escape); });
</script>

<template>
  <div class="stock-workspace">
    <header class="workspace-heading">
      <div><div class="eyebrow">INVENTORY / BRANCHES</div><h1>Stock transfers</h1><p>Same products. Same barcodes. In the right branch.</p></div>
      <div class="view-switch" aria-label="Transfer views">
        <button :class="{ active: tab === 'new' }" @click="tab = 'new'"><ArrowLeftRight :size="16" />New transfer</button>
        <button :class="{ active: tab === 'history' }" @click="tab = 'history'"><Clock3 :size="16" />History <span v-if="history.length">{{ history.length }}</span></button>
      </div>
    </header>
    <div v-if="loading" class="empty-state"><Loader2 class="spin" />Loading your branches…</div>
    <div v-else-if="loadError" class="notice danger" role="alert"><AlertCircle :size="20" /><div>{{ loadError }}<button class="text-button" @click="load">Try again</button></div></div>
    <template v-else>
      <div v-if="!ready" class="notice warning"><AlertCircle :size="20" /><div><strong>Stock transfers are awaiting setup</strong><p>You can explore stock and prepare a draft. Moving stock becomes available once setup is complete.</p></div></div>
      <div v-if="pendingCommit" class="notice warning" role="alert"><AlertCircle :size="20" /><div><strong>Check your last transfer before continuing</strong><p>The last response was interrupted. Checking again safely confirms the same transfer.</p><button class="primary small" :disabled="saving || !canCommit" @click="commit">{{ saving ? 'Checking…' : 'Check transfer status' }}</button></div></div>
      <div v-if="error" class="notice danger" role="alert"><AlertCircle :size="18" /><span>{{ error }}</span><button class="icon-button" aria-label="Dismiss error" @click="error = ''"><X :size="16" /></button></div>
      <div class="sr-only" aria-live="polite">{{ message }}</div>
      <div v-if="completed" class="notice success" role="status"><Check :size="22" /><div><strong>Transfer complete · {{ completed.reference }}</strong><p>{{ message }}</p></div><button class="text-button" @click="detail = { ...completed, snapshot: completed.snapshot }; tab = 'history'">View details</button></div>

      <template v-if="tab === 'new'">
        <section class="direction-card" aria-label="Transfer route">
          <label><span class="step-label"><span class="step-dot">1</span>Move stock from</span><select aria-label="Source branch" :value="source" :disabled="locked" @change="sourceChanged"><option v-for="company in companies" :key="company.id" :value="company.id">{{ company.name }}</option></select><span class="field-hint">Available stock is checked here</span></label>
          <button class="swap-button" aria-label="Swap branches" title="Swap branches" :disabled="!destination || locked" @click="swap"><ArrowLeftRight :size="20" /></button>
          <label><span class="step-label"><span class="step-dot">2</span>Send to</span><select v-model="destination" aria-label="Destination branch" :disabled="locked"><option value="" disabled>Select a branch</option><option v-for="company in companies.filter(c => c.id !== source)" :key="company.id" :value="company.id">{{ company.name }}</option></select><span class="field-hint">Existing barcode labels keep working</span></label>
        </section>
        <div class="transfer-grid">
          <section class="catalog-panel">
            <div class="section-title"><div><h2>Find stock</h2><p>Scan to add one. Browse to move a size or a whole product.</p></div><span class="quiet-tag"><ScanLine :size="14" />Scanner ready</span></div>
            <div class="search-bar"><Search :size="19" /><input ref="searchInput" v-model="query" aria-label="Search products or scan barcode" placeholder="Scan barcode, product, code, brand…" :disabled="locked" autocomplete="off" @keydown.enter.prevent="scan()" /><button v-if="query" class="icon-button" aria-label="Clear search" @click="query = ''"><X :size="16" /></button><button class="camera-button" aria-label="Scan with camera" title="Scan with camera" :disabled="locked" @click="openCamera"><Camera :size="19" /></button></div>
            <div class="search-caption"><span>{{ query ? 'Matching products' : 'Available in ' + sourceName }}</span><Loader2 v-if="searching" :size="15" class="spin" /><span v-else>{{ products.length }} products</span></div>
            <div v-if="!products.length && !searching" class="empty-state"><Package :size="34" /><h3>No available products</h3><p>Try another search or source branch.</p></div>
            <div class="catalog-results">
              <details v-for="product in products" :key="product.id" class="product-card" :open="products.length <= 3 || Boolean(query)">
                <summary><div class="product-thumb"><Package :size="23" /></div><div class="product-heading"><strong>{{ product.name }}</strong><span>{{ product.items.length }} sizes · {{ product.items.reduce((sum, item) => sum + item.qty, 0) }} available</span></div><ChevronDown :size="17" /></summary>
                <div class="product-sizes"><div class="all-product-row"><span>Move all available sizes</span><button class="text-button" :disabled="locked" @click="add(product.items, true)"><Plus :size="14" />Add whole product</button></div>
                  <div v-for="item in product.items" :key="item.id" class="size-row"><div><strong>{{ itemLabel(item) }}</strong><span class="barcode">{{ item.barcode }}</span></div><span class="stock-count">{{ item.qty }} <small>{{ item.unit }}</small></span><button class="size-add" :disabled="locked" :aria-label="'Add ' + itemLabel(item)" @click="add([item])"><Plus :size="15" />Add</button><button class="text-button all-size" :disabled="locked" :aria-label="'Add all ' + itemLabel(item)" @click="add([item], true)">All</button></div>
                </div>
              </details>
            </div>
          </section>

          <section ref="selectionPanel" class="selection-panel" aria-label="Transfer selection">
            <div class="section-title"><div><h2>Moving stock <span class="number-badge">{{ units }}</span></h2><p>{{ grouped.length }} products · {{ lines.length }} sizes</p></div><button class="icon-button" aria-label="Refresh available stock" title="Refresh available stock" :disabled="locked" @click="refreshStock"><RotateCcw :size="16" /></button></div>
            <div v-if="!lines.length" class="selection-empty"><div class="empty-icon"><ScanLine :size="36" /></div><h3>Your transfer starts here</h3><p>Scan a label or add products from the list.<br />Each scan adds one unit.</p><span class="shortcut">Scan → Enter → next item</span></div>
            <div v-else class="selected-products">
              <article v-for="group in grouped" :key="group.id" class="selected-group"><h3>{{ group.name }}</h3>
                <div v-for="line in group.lines" :key="line.id" class="selected-line" :class="{ invalid: !validTransferQuantity(line.quantity, line.qty) }">
                  <div class="selected-label"><strong>{{ itemLabel(line) }}</strong><span class="barcode">{{ line.barcode }}</span></div>
                  <div class="quantity-control"><button :disabled="locked || line.quantity <= 1" :aria-label="'Decrease ' + itemLabel(line)" @click="quantity(line, line.quantity - 1)"><Minus :size="14" /></button><input :value="line.quantity" type="number" min="1" :max="line.qty" step="1" :aria-label="'Quantity for ' + itemLabel(line)" :disabled="locked" @input="quantity(line, ($event.target as HTMLInputElement).value)" /><button :disabled="locked || line.quantity >= line.qty" :aria-label="'Increase ' + itemLabel(line)" @click="quantity(line, line.quantity + 1)"><Plus :size="14" /></button></div>
                  <button class="icon-button remove" :disabled="locked" :aria-label="'Remove ' + itemLabel(line)" @click="lines = lines.filter(l => l.id !== line.id)"><X :size="15" /></button>
                  <div class="remaining"><span>{{ line.qty }} available</span><span v-if="validTransferQuantity(line.quantity, line.qty)">{{ line.qty - line.quantity }} stay here</span><span v-else class="invalid-text">{{ line.qty > 0 ? `Enter 1–${line.qty} whole units` : 'No stock left. Remove this size.' }}</span><button class="text-button" :disabled="locked || line.qty <= 0" @click="quantity(line, line.qty)">All {{ line.qty }}</button></div>
                </div>
              </article>
            </div>
            <div class="transfer-footer"><label class="note-label" for="transfer-note">Transfer note <span>optional</span></label><textarea id="transfer-note" v-model="note" placeholder="For example: weekend stock replenishment" rows="2" maxlength="1000" :disabled="locked" />
              <div class="route-summary"><span>{{ sourceName }}</span><ArrowRight :size="15" /><strong>{{ destinationName }}</strong></div>
              <button class="primary review-button" :disabled="!canReview" @click="openReview"><Loader2 v-if="reviewing" :size="18" class="spin" /><span>{{ reviewing ? 'Checking stock…' : 'Review transfer' }}</span><span>{{ units }} units</span><ArrowRight :size="17" /></button>
              <p class="footer-hint"><Check :size="13" />Barcodes preserved · Stock checked before moving</p>
            </div>
          </section>
        </div>
      </template>

      <section v-else class="history-panel"><div class="section-title"><div><h2>Recent transfers</h2><p>The latest 50 movements across your branches.</p></div><button class="text-button" @click="load"><RotateCcw :size="14" />Refresh</button></div>
        <div v-if="!history.length" class="empty-state"><Clock3 :size="32" /><h3>No transfers yet</h3><p>Completed movements will appear here with their original details.</p><button class="primary small" @click="tab = 'new'">Create a transfer</button></div>
        <button v-for="row in history" :key="row.id" class="history-row" @click="detail = row"><div class="history-icon"><ArrowLeftRight :size="20" /></div><div><strong>{{ row.snapshot.sourceName }} <span>→</span> {{ row.snapshot.destinationName }}</strong><small>{{ row.reference }} · {{ date(row.createdAt) }}</small></div><div class="history-units"><strong>{{ row.snapshot.units }} units</strong><small>{{ row.snapshot.lines.length }} sizes</small></div><ArrowRight :size="17" /></button>
      </section>
      <div v-if="tab === 'new' && lines.length" class="mobile-transfer-action"><button class="mobile-selection-link" @click="selectionPanel?.scrollIntoView({ behavior: 'smooth', block: 'start' })"><strong>{{ units }} units</strong><span>View {{ lines.length }} sizes</span></button><button class="primary" aria-label="Review transfer on mobile" :disabled="!canReview" @click="openReview">Review<ArrowRight :size="17" /></button></div>
    </template>

    <Teleport to="body">
      <div v-if="review || detail" class="stock-modal-backdrop" @click.self="!saving && (review = null, detail = null)"><section class="stock-modal" role="dialog" aria-modal="true" :aria-label="detail ? 'Transfer details' : 'Review stock transfer'" tabindex="-1">
        <header><div><div class="eyebrow">{{ detail ? detail.reference : 'READY TO MOVE' }}</div><h2>{{ detail ? 'Transfer details' : 'Review your transfer' }}</h2></div><button class="icon-button" aria-label="Close review" :disabled="saving" @click="review = null; detail = null"><X :size="20" /></button></header>
        <div class="review-route"><strong>{{ (detail?.snapshot || review)?.sourceName }}</strong><ArrowRight :size="20" /><strong>{{ (detail?.snapshot || review)?.destinationName }}</strong></div>
        <p class="review-description">{{ (detail?.snapshot || review)?.units }} units · Original barcode labels stay with the stock.</p>
        <div class="review-lines"><div v-for="line in (detail?.snapshot || review)?.lines" :key="line.id" class="review-line"><div><strong>{{ line.productName }}</strong><small>{{ itemLabel(line) }} · {{ line.barcode }}</small></div><strong>{{ line.quantity }} <small>{{ line.unit }}</small></strong><div class="review-balances"><span>Source after: {{ line.sourceAfter }}</span><span>Destination after: {{ line.destinationAfter }}</span></div></div></div>
        <p v-if="detail?.note || (!detail && note)" class="review-note">{{ detail?.note || note }}</p>
        <footer v-if="!detail"><p>Stock moves immediately when you confirm.</p><div><button class="secondary" :disabled="saving" @click="review = null">Keep editing</button><button class="primary" :disabled="saving || !canCommit" @click="commit"><Loader2 v-if="saving" :size="16" class="spin" /><Check v-else :size="16" />{{ saving ? 'Moving stock…' : 'Confirm & move stock' }}</button></div></footer>
      </section></div>
      <div v-if="changeSource !== null" class="stock-modal-backdrop"><section class="stock-modal compact" role="dialog" aria-modal="true" aria-label="Change source branch"><h2>Change the source branch?</h2><p>Your selected stock belongs to {{ sourceName }}. Changing the source clears this selection.</p><footer><button class="secondary" @click="changeSource = null">Keep selection</button><button class="primary" @click="applySource(changeSource!)">Change branch</button></footer></section></div>
      <div v-if="camera" class="stock-modal-backdrop"><section class="stock-modal" role="dialog" aria-modal="true" aria-label="Barcode camera scanner"><header><div><h2>Scan stock labels</h2><p>Hold a barcode steady inside the camera.</p></div><button class="icon-button" aria-label="Close scanner" @click="closeCamera"><X :size="20" /></button></header><div ref="scanHost" class="scan-host" /><p v-if="cameraError" role="alert" class="invalid-text">{{ cameraError }}</p><p v-if="error" role="alert" class="invalid-text">{{ error }}</p><p aria-live="polite">{{ message }}</p><footer><span>{{ units }} units selected</span><button class="primary" @click="closeCamera">Done scanning</button></footer></section></div>
    </Teleport>
  </div>
</template>

<style scoped>
.stock-workspace{--st-bg:#fff;--st-soft:#f8fafb;--st-line:#e5e9ed;--st-ink:#17232e;--st-muted:#657481;--st-accent:#df5c25;--st-tint:#fff4ed;color:var(--st-ink);max-width:1500px;margin:auto;font-size:14px}
:global(.dark) .stock-workspace{--st-bg:#171e26;--st-soft:#111820;--st-line:#303c47;--st-ink:#edf2f7;--st-muted:#a1afbc;--st-tint:#3b281e}
button,input,select,textarea{font:inherit}button{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px;transition:background .15s,color .15s}button:disabled{opacity:.45;cursor:not-allowed}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid #f6b795;outline-offset:3px}h1,h2,h3,p{margin:0}.workspace-heading{display:flex;align-items:center;justify-content:space-between;gap:20px;margin:8px 0 25px}.eyebrow{font-size:10px;letter-spacing:.15em;font-weight:700;color:var(--st-muted);margin-bottom:8px}h1{font-size:28px;line-height:1.2;letter-spacing:-.04em;font-weight:700}.workspace-heading p{color:var(--st-muted);margin-top:8px;font-size:13px}.view-switch{display:flex;gap:4px;padding:4px;background:var(--st-soft);border:1px solid var(--st-line);border-radius:10px}.view-switch button{padding:9px 12px;border-radius:7px;font-size:12px;color:var(--st-muted)}.view-switch .active{background:var(--st-bg);color:var(--st-ink);box-shadow:0 1px 4px #0000000d}.view-switch span{font-size:10px;padding:0 5px;border-radius:4px;background:var(--st-line)}
.direction-card{display:flex;align-items:center;gap:24px;background:var(--st-bg);border:1px solid var(--st-line);border-radius:14px;padding:22px 26px;margin-bottom:24px}.direction-card label{flex:1;min-width:0}.step-label{display:flex;align-items:center;gap:7px;font-weight:600;font-size:12px;margin-bottom:9px}.step-dot{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:var(--st-tint);color:var(--st-accent);font-size:11px}select{width:100%;padding:11px 12px;border:1px solid var(--st-line);border-radius:8px;background:var(--st-soft);font-weight:600;color:var(--st-ink)}.field-hint{display:block;margin-top:7px;font-size:11px;color:var(--st-muted)}.swap-button{background:var(--st-bg);border:1px solid var(--st-line);border-radius:50%;width:38px;height:38px;color:var(--st-muted);margin-top:7px}.swap-button:hover{color:var(--st-accent);background:var(--st-tint)}
.transfer-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(340px,.82fr);gap:24px;align-items:start}.catalog-panel,.selection-panel,.history-panel{min-width:0;background:var(--st-bg);border:1px solid var(--st-line);border-radius:14px;overflow:hidden}.section-title{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:21px 22px 18px}h2{font-size:16px;font-weight:650;letter-spacing:-.02em}.section-title p{font-size:11px;color:var(--st-muted);margin-top:5px}.quiet-tag{display:flex;align-items:center;gap:5px;color:var(--st-muted);font-size:10px;white-space:nowrap}.search-bar{display:flex;align-items:center;gap:10px;padding:6px 7px 6px 13px;border:1px solid var(--st-line);border-radius:9px;margin:0 20px;color:var(--st-muted);background:var(--st-soft)}.search-bar:focus-within{border-color:var(--st-accent);box-shadow:0 0 0 2px #df5c2512}.search-bar input{width:100%;min-width:0;border:0;background:transparent;padding:7px 0;color:var(--st-ink);font-size:12px;outline:0}.camera-button{padding:8px;border-radius:6px;background:var(--st-bg);border:1px solid var(--st-line);color:var(--st-ink)}.search-caption{display:flex;justify-content:space-between;font-size:10px;color:var(--st-muted);padding:14px 22px}.catalog-results{padding:0 13px 14px;max-height:650px;overflow:auto}.product-card{border:1px solid var(--st-line);border-radius:9px;margin-bottom:10px;overflow:hidden}.product-card:last-child{margin-bottom:0}.product-card summary{display:flex;align-items:center;gap:11px;padding:13px;cursor:pointer;list-style:none}.product-card summary::-webkit-details-marker{display:none}.product-card[open] summary>svg{transform:rotate(180deg)}.product-thumb{width:40px;height:42px;border-radius:7px;background:var(--st-soft);color:var(--st-muted);display:flex;align-items:center;justify-content:center}.product-heading{display:flex;flex:1;flex-direction:column;gap:4px;min-width:0}.product-heading strong{font-size:13px;font-weight:600}.product-heading span{font-size:10px;color:var(--st-muted)}.product-sizes{border-top:1px solid var(--st-line)}.all-product-row{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:var(--st-soft);font-size:10px;color:var(--st-muted);gap:8px}.text-button{color:var(--st-accent);font-size:11px;font-weight:600;padding:4px 0}.text-button:hover{color:#b64517}.size-row{display:flex;align-items:center;gap:10px;padding:11px 12px;border-top:1px solid var(--st-line)}.size-row>div{flex:1;min-width:0}.size-row strong,.selected-label strong{font-size:11px;font-weight:550}.barcode{display:block;font-size:10px;font-variant-numeric:tabular-nums;letter-spacing:.03em;color:var(--st-muted);margin-top:3px}.stock-count{font-size:12px;font-weight:600;white-space:nowrap}.stock-count small{font-size:10px;font-weight:400;color:var(--st-muted)}.size-add{padding:5px 9px;border:1px solid var(--st-line);border-radius:5px;font-size:10px}.size-add:hover{background:var(--st-tint);border-color:#f4ba9c;color:var(--st-accent)}.all-size{font-size:10px}
.selection-panel{position:sticky;top:20px}.selection-panel>.section-title{border-bottom:1px solid var(--st-line)}.number-badge{background:var(--st-tint);color:var(--st-accent);border-radius:5px;padding:2px 6px;margin-left:5px;font-size:12px;vertical-align:middle}.icon-button{padding:6px;color:var(--st-muted);border-radius:5px;flex-shrink:0}.icon-button:hover{background:var(--st-soft);color:var(--st-ink)}.selection-empty{padding:52px 20px 46px;text-align:center;display:flex;align-items:center;flex-direction:column}.empty-icon{width:76px;height:76px;border:1px dashed #eac3b0;border-radius:18px;background:var(--st-tint);color:var(--st-accent);display:flex;align-items:center;justify-content:center;margin-bottom:20px}.selection-empty h3{font-size:14px;font-weight:600}.selection-empty p{font-size:12px;line-height:1.7;color:var(--st-muted);margin-top:7px}.shortcut{font-size:10px;letter-spacing:.04em;color:var(--st-muted);background:var(--st-soft);border-radius:5px;padding:6px 10px;margin-top:17px}.selected-products{max-height:430px;overflow:auto;padding:0 20px}.selected-group{padding:16px 0 5px;border-bottom:1px solid var(--st-line)}.selected-group:last-child{border-bottom:0}.selected-group h3{font-size:12px;font-weight:650;margin-bottom:11px}.selected-line{display:grid;grid-template-columns:minmax(0,1fr) auto 22px;align-items:center;gap:7px;padding:0 0 12px}.selected-label{min-width:0}.selected-label strong{display:block}.quantity-control{display:flex;align-items:center;border:1px solid var(--st-line);border-radius:6px;overflow:hidden;height:31px}.quantity-control button{width:26px;height:30px;color:var(--st-muted)}.quantity-control input{width:38px;text-align:center;border:0;background:transparent;color:var(--st-ink);font-size:12px;font-weight:600;padding:0;appearance:textfield;-moz-appearance:textfield}.quantity-control input::-webkit-inner-spin-button{appearance:none}.remaining{grid-column:1/-1;display:flex;align-items:center;gap:8px;font-size:9px;color:var(--st-muted)}.remaining span:nth-child(2){margin-left:auto}.remaining .text-button{font-size:9px;padding:0}.invalid .quantity-control{border-color:#dc5c50}.invalid-text{color:#d34636!important}.transfer-footer{padding:18px 20px 14px;background:var(--st-soft);border-top:1px solid var(--st-line)}.note-label{display:flex;gap:6px;font-size:11px;font-weight:600;margin-bottom:7px}.note-label span{font-weight:400;color:var(--st-muted)}textarea{border:1px solid var(--st-line);border-radius:7px;padding:9px 10px;font-size:11px;width:100%;background:var(--st-bg);color:var(--st-ink);resize:vertical}.route-summary{display:flex;align-items:center;justify-content:center;gap:9px;font-size:10px;color:var(--st-muted);margin:17px 0 13px}.route-summary strong{color:var(--st-ink);font-weight:600}.primary{background:var(--st-accent);color:#fff;padding:11px 15px;border-radius:8px;font-size:12px;font-weight:600;border:1px solid transparent}.primary:hover:not(:disabled){background:#c44b1a}.primary.small{padding:8px 12px;font-size:11px}.review-button{width:100%}.review-button span:nth-last-child(2){margin-left:auto;font-size:11px;font-weight:400;opacity:.9}.footer-hint{display:flex;justify-content:center;align-items:center;gap:5px;font-size:9px;color:var(--st-muted);margin-top:11px}
.notice{display:flex;align-items:flex-start;gap:10px;border:1px solid;border-radius:9px;padding:13px 15px;margin-bottom:18px;font-size:12px}.notice svg{flex-shrink:0}.notice p{margin-top:4px;font-size:11px;line-height:1.6}.notice>.icon-button,.notice>.text-button{margin-left:auto}.notice.warning{color:#936023;background:#fff9ec;border-color:#f0dfb9}.notice.danger{color:#b52f26;background:#fff4f1;border-color:#f1d5ce}.notice.success{color:#236948;background:#eefaf3;border-color:#c3e4d0}.notice .primary{margin-top:10px}.empty-state{display:flex;align-items:center;flex-direction:column;text-align:center;padding:50px 20px;gap:12px;color:var(--st-muted);font-size:12px}.empty-state h3{color:var(--st-ink);font-weight:600}.history-row{display:flex;align-items:center;text-align:left;width:100%;padding:19px 23px;border-top:1px solid var(--st-line);gap:15px}.history-row:hover{background:var(--st-soft)}.history-icon{background:var(--st-tint);color:var(--st-accent);padding:10px;border-radius:9px}.history-row strong{font-size:12px}.history-row strong span{color:var(--st-muted);padding:0 7px}.history-row small{display:block;font-size:10px;color:var(--st-muted);margin-top:5px}.history-units{margin-left:auto;text-align:right}.spin{animation:stock-spin 1s linear infinite}@keyframes stock-spin{to{transform:rotate(360deg)}}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.stock-modal-backdrop{--st-bg:#fff;--st-soft:#f8fafb;--st-line:#e5e9ed;--st-ink:#17232e;--st-muted:#657481;--st-accent:#df5c25;position:fixed;inset:0;z-index:1000;background:#12233388;backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:20px;color:var(--st-ink)}:global(.dark) .stock-modal-backdrop{--st-bg:#171e26;--st-soft:#111820;--st-line:#303c47;--st-ink:#edf2f7;--st-muted:#a1afbc}.stock-modal{width:100%;max-width:620px;max-height:90dvh;overflow:auto;background:var(--st-bg);border:1px solid var(--st-line);border-radius:16px;padding:25px;box-shadow:0 24px 80px #0003;font-size:13px}.stock-modal header{display:flex;justify-content:space-between;align-items:center;margin-bottom:22px}.stock-modal h2{font-size:21px;font-weight:650}.stock-modal p{color:var(--st-muted);line-height:1.6}.review-route{display:flex;align-items:center;gap:15px;padding:15px;background:var(--st-soft);border-radius:9px;font-size:14px}.review-route svg{color:var(--st-accent);flex-shrink:0}.review-description{margin:14px 0;font-size:11px}.review-lines{max-height:42dvh;overflow:auto}.review-line{display:flex;align-items:center;flex-wrap:wrap;gap:12px;padding:14px 0;border-bottom:1px solid var(--st-line)}.review-line>div:first-child{flex:1}.review-line strong{font-size:12px}.review-line small{display:block;color:var(--st-muted);font-size:10px;margin-top:4px}.review-line>strong small{display:inline}.review-balances{width:100%;display:flex;justify-content:space-between;font-size:10px;color:var(--st-muted)}.stock-modal footer{margin-top:20px;display:flex;justify-content:space-between;align-items:center;gap:15px;flex-wrap:wrap}.stock-modal footer>p{font-size:10px}.stock-modal footer>div{display:flex;gap:9px;margin-left:auto}.secondary{padding:11px 15px;border:1px solid var(--st-line);border-radius:8px;font-size:12px}.review-note{padding:12px;background:var(--st-soft);margin-top:15px;border-radius:7px;font-size:11px}.stock-modal.compact{max-width:420px}.compact p{margin-top:12px}.scan-host{background:#101b24;min-height:230px;overflow:hidden;border-radius:10px;position:relative}.scan-host :deep(video){width:100%;max-height:50dvh;object-fit:cover}.scan-host :deep(canvas){position:absolute;inset:0;width:100%;height:100%}
@media(max-width:1100px){.quiet-tag{display:none}.transfer-grid{gap:16px;grid-template-columns:minmax(0,1fr) minmax(310px,.9fr)}.all-product-row{flex-wrap:wrap}.size-row{gap:7px}}@media(max-width:800px){.transfer-grid{grid-template-columns:1fr}.selection-panel{position:static}.workspace-heading{align-items:flex-start;flex-direction:column;gap:16px}h1{font-size:25px}.direction-card{padding:16px;gap:12px}.field-hint{font-size:9px}.section-title{padding:17px}.catalog-results{max-height:440px}.selection-empty{padding:30px 20px}.history-row{padding:16px 12px;gap:10px}.history-row strong{font-size:11px}.history-icon{display:none}}@media(max-width:480px){.direction-card{flex-direction:column;align-items:stretch}.swap-button{align-self:center;transform:rotate(90deg);margin:0;width:28px;height:28px}.direction-card label{width:100%}.field-hint{display:none}.direction-card{gap:8px}.view-switch{width:100%}.view-switch button{flex:1}.all-product-row{font-size:9px}.stock-modal{padding:18px}.stock-modal-backdrop{padding:10px}.stock-modal footer>div{width:100%}.stock-modal footer>div button{flex:1}.size-row strong{font-size:10px}.history-units{min-width:55px}}
@media(prefers-reduced-motion:reduce){.spin{animation:none}button{transition:none}}
.mobile-transfer-action{display:none}.size-row strong,.selected-label strong{font-size:12px}
@media(max-width:800px){.stock-workspace{padding-bottom:85px}.mobile-transfer-action{position:fixed;left:14px;right:14px;bottom:max(14px,env(safe-area-inset-bottom));z-index:40;display:flex;align-items:center;justify-content:space-between;background:var(--st-bg);border:1px solid var(--st-line);padding:10px 12px;border-radius:12px;box-shadow:0 5px 28px #17232e24}.mobile-selection-link{display:flex;align-items:flex-start;flex-direction:column;gap:3px;font-size:12px}.mobile-selection-link span{font-size:10px;color:var(--st-muted)}.size-add,.all-size{min-height:34px;min-width:30px}.quantity-control{height:36px}.quantity-control button{height:35px;min-width:32px}.quantity-control input{width:38px}.selected-line .remove{min-height:36px}.selection-panel{scroll-margin-top:18px}}
</style>
