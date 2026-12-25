<script setup lang="ts">
import { ref, nextTick, computed, onMounted, onUnmounted } from 'vue'

interface Message {
  role: 'user' | 'assistant'
  content: string
  images?: { url: string; mimeType: string; name?: string; data?: string }[]
  status?: string
  interactionId?: string
  beforeSha?: string
  afterSha?: string
  codeChanged?: boolean
  canUndo?: boolean
  piLeafId?: string
  undone?: boolean
}

interface AgentSessionSummary {
  conversationId: string
  title: string
  status: string
  stage: string
  messageCount: number
  updatedAt: string
}

interface TimingEvent {
  key: string
  label: string
  detail?: string | null
  startedAt: number
  endedAt: number | null
  durationMs: number | null
  status: 'running' | 'done' | 'error'
}

interface TimingReport {
  version: number
  interactionId: string | null
  startedAt: number
  completedAt: number | null
  totalMs: number
  events: TimingEvent[]
}

type StorefrontRunMode = 'normal' | 'plan' | 'refine-plan' | 'execute-plan' | 'cancel-plan'

interface PlanState {
  phase: 'off' | 'planning' | 'ready' | 'executing'
  automatic: boolean
  steps: { step: number; text: string; completed: boolean }[]
  completed: number
  total: number
}

interface AgentSessionData {
  conversationId: string
  status: string
  stage: string
  messages: Message[]
  timingReport?: TimingReport | null
  planState?: PlanState | null
}

interface QueuedMessage {
  id: string
  content: string
  createdAt: string
  images?: { url: string; mimeType: string; name?: string }[]
}

type ComposerImage = { url: string; mimeType: string; name?: string; data?: string }

const props = defineProps<{
  modelValue?: boolean
  pageSlug: string
  pageConfig: { sections: Record<string, any>; order: string[] } | null
  /** Element picked in the live preview, forwarded as edit context. */
  selectedElement?: {
    label: string
    tag: string
    id: string
    classes: string[]
    text: string
    selector: string
    componentName?: string
    sourceFile: string
    componentHierarchy?: { name: string; sourceFile: string }[]
    attrs: Record<string, string>
    rect?: { top: number; left: number; width: number; height: number }
    ancestors?: { label: string; selector: string }[]
    route: string
  } | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  updateConfig: [config: any]
  previewUpdated: []
  workspaceSession: [conversationId: string | null, busy: boolean]
  clearSelection: []
}>()

const isOpen = computed({
  get: () => props.modelValue ?? false,
  set: (val) => emit('update:modelValue', val),
})

function close() { isOpen.value = false }

const editorUrl = (useRuntimeConfig().public.storefrontEditorUrl as string || '').replace(/\/$/, '')

// Edit-session container (Cloud Run) — prompts go to its agent CLI, which
// streams back small status updates and pushes code changes to GitHub.
// ─── State ────────────────────────────────────────────────────────────────────

const input = ref('')
const loading = ref(false)
const savingInBackground = ref(false)
const agentWorking = computed(() => loading.value && !savingInBackground.value)
const messages = ref<Message[]>([])
const scrollRef = ref<HTMLElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const pendingImages = ref<ComposerImage[]>([])
const toolActivity = ref('')   // e.g. "Reading hero-banner source..."
const streamingIdx = ref(-1)   // index of the currently-streaming assistant message
const conversationId = ref('')
watch([conversationId, loading], ([id, busy], [previousId]) => {
  if (busy && id) emit('workspaceSession', id, true)
  else if (id !== previousId) emit('workspaceSession', null, false)
  else if (id) emit('workspaceSession', id, false)
})
const sessions = ref<AgentSessionSummary[]>([])
const showSessions = ref(false)
const loadingSessions = ref(false)
const openingSessionId = ref('')
const timingReport = ref<TimingReport | null>(null)
const planState = ref<PlanState | null>(null)
const planRequested = ref(false)
const refineRequested = ref(false)
const stopRequested = ref(false)
const undoingId = ref('')
const forkingId = ref('')
const queuedMessages = ref<QueuedMessage[]>([])
const queueEditDraft = ref<{ id: string; beforeId?: string; afterId?: string } | null>(null)
const draggedQueueId = ref('')
const queueBusy = ref(false)

function publicAgentText(value: unknown) {
  return String(value ?? '').replace(/\bpi\b/gi, 'AI agent')
}

const activePlan = computed(() => planState.value?.phase !== 'off' ? planState.value : null)
const inputPlaceholder = computed(() => refineRequested.value
  ? 'Describe what should change in the plan…'
  : planRequested.value
    ? 'Describe the task the AI agent should plan without editing…'
    : 'Ask AI or paste a screenshot…')

const stageLabels: Record<string, string> = {
  idle: 'Ready', queued: 'Waiting for an editing container...',
  planning: 'Inspecting the storefront and preparing a plan...',
  waiting_for_container: 'All editing containers are busy; waiting for the oldest available slot...',
  creating_environment: 'Creating preview container...',
  resuming_environment: 'Resuming preview container...',
  // Reported whenever the interaction has no steps yet, which covers real work
  // in progress as well as container start-up — so the label must not claim setup.
  preparing_environment: 'Working on your storefront...',
  waiting_for_agent_status: 'The AI agent is still working; reconnecting status...',
  thinking: 'Planning the change...', running_code: 'Running code in the preview workspace...',
  working_files: 'Reading or updating storefront files...', code_failed: 'A workspace command failed; agent is recovering...',
  using_tool: 'Using an agent tool...', tool_failed: 'A tool failed; agent is recovering...',
  finalizing: 'Preparing the result...', saving_code: 'Saving storefront changes...',
  saving_in_background: 'Saving in the background',
  saving_session: 'Saving the conversation...', deploying_preview: 'Deploying the updated preview...',
  publishing_live: 'Publishing your changes to the live store...',
  in_progress: 'The AI agent is working...',
  requires_action: 'The agent needs additional input.', completed: 'Completed',
  incomplete: 'Stopped before completion', budget_exceeded: 'Token budget exceeded',
  failed: 'Failed', cancelled: 'Cancelled', canceled: 'Cancelled',
  stopping: 'Stopping task and restoring changes...',
}

function showStage(stage?: string, status?: string) {
  toolActivity.value = stageLabels[stage || ''] || stageLabels[status || ''] || `AI agent: ${stage || status || 'working'}`
}

// Runs regularly take many minutes with no visible stage change, so show elapsed
// time — without it a long run is indistinguishable from a hung one.
const elapsedSeconds = ref(0)
let elapsedTimer: ReturnType<typeof setInterval> | null = null

const elapsedLabel = computed(() => {
  const seconds = elapsedSeconds.value
  if (!seconds) return ''
  const minutes = Math.floor(seconds / 60)
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`
})

function formatDuration(ms: number) {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`
  const seconds = Math.round(ms / 100) / 10
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)} s`
  const minutes = Math.floor(seconds / 60)
  const remainder = Math.round(seconds % 60)
  return `${minutes}m ${remainder}s`
}

const timingEvents = computed(() => {
  // elapsedSeconds keeps running rows repainting once a second.
  void elapsedSeconds.value
  const now = Date.now()
  return (timingReport.value?.events || []).map(event => ({
    ...event,
    label: publicAgentText(event.label),
    detail: publicAgentText(event.detail),
    displayDuration: formatDuration(event.durationMs ?? Math.max(0, now - event.startedAt)),
  }))
})

const timingTotal = computed(() => {
  void elapsedSeconds.value
  const report = timingReport.value
  if (!report) return ''
  return formatDuration(report.completedAt
    ? report.completedAt - report.startedAt
    : Date.now() - report.startedAt)
})

function startElapsed() {
  const startedAt = Date.now()
  elapsedSeconds.value = 0
  if (elapsedTimer) clearInterval(elapsedTimer)
  elapsedTimer = setInterval(() => {
    elapsedSeconds.value = Math.floor((Date.now() - startedAt) / 1000)
  }, 1000)
}

function stopElapsed() {
  if (elapsedTimer) clearInterval(elapsedTimer)
  elapsedTimer = null
  elapsedSeconds.value = 0
}

onUnmounted(stopElapsed)

async function loadSessions() {
  loadingSessions.value = true
  try {
    const result = await $fetch<{ sessions: AgentSessionSummary[] }>('/api/ecommerce-cms/storefront-agent/sessions')
    sessions.value = result.sessions
  } finally {
    loadingSessions.value = false
  }
}

async function loadQueuedMessages() {
  try {
    const result = await $fetch<{ messages: QueuedMessage[] }>('/api/ecommerce-cms/storefront-agent/queue', {
      query: { conversationId: conversationId.value },
    })
    queuedMessages.value = result.messages || []
  } catch (error: any) {
    if (Number(error?.statusCode || error?.status || error?.data?.statusCode) !== 404) throw error
    queuedMessages.value = []
  }
}

async function queueMessage() {
  const content = input.value.trim()
  if ((!content && !pendingImages.value.length) || queueBusy.value) return
  queueBusy.value = true
  let queued = false
  try {
    const localImages = pendingImages.value.filter(image => image.data)
    const existingImages = pendingImages.value.filter(image => !image.data)
    const uploaded = localImages.length
      ? await $fetch<{ uploaded: QueuedMessage['images'] }>('/api/ecommerce-cms/storefront-agent/media', {
          method: 'POST', body: {
            conversationId: conversationId.value,
            images: localImages.map(image => ({ data: image.data, mimeType: image.mimeType, name: image.name })),
          },
        })
      : { uploaded: [] }
    const images = [...existingImages.map(({ url, mimeType, name }) => ({ url, mimeType, name })), ...(uploaded.uploaded || [])]
    const draft = queueEditDraft.value
    await $fetch<QueuedMessage>('/api/ecommerce-cms/storefront-agent/queue', {
      method: 'POST', body: {
        conversationId: conversationId.value, content: content || '(see attached image)', images,
        id: draft?.id, beforeId: draft?.beforeId, afterId: draft?.afterId,
      },
    })
    await loadQueuedMessages()
    input.value = ''
    pendingImages.value.forEach(image => { if (image.data) URL.revokeObjectURL(image.url) })
    pendingImages.value = []
    queueEditDraft.value = null
    queued = true
  } finally {
    queueBusy.value = false
    if (queued && !loading.value && !stopRequested.value) void runNextQueuedMessage()
  }
}

async function steerMessage() {
  const content = input.value.trim()
  if (!content || queueBusy.value) return
  queueBusy.value = true
  try {
    await $fetch('/api/ecommerce-cms/storefront-agent/steer', {
      method: 'POST', body: { conversationId: conversationId.value, content },
    })
    messages.value.push({ role: 'user', content })
    input.value = ''
    toolActivity.value = 'Additional guidance sent to the running task...'
    await scrollToBottom()
  } finally { queueBusy.value = false }
}

async function beginQueueEdit(message: QueuedMessage) {
  if (queueBusy.value) return
  const index = queuedMessages.value.findIndex(item => item.id === message.id)
  const beforeId = index > 0 ? queuedMessages.value[index - 1]?.id : undefined
  const afterId = index >= 0 ? queuedMessages.value[index + 1]?.id : undefined
  queueBusy.value = true
  try {
    await $fetch(`/api/ecommerce-cms/storefront-agent/queue/${message.id}`, {
      method: 'DELETE', query: { conversationId: conversationId.value },
    })
    queuedMessages.value = queuedMessages.value.filter(item => item.id !== message.id)
    input.value = message.content === '(see attached image)' ? '' : message.content
    pendingImages.value = (message.images || []).map(image => ({ ...image }))
    queueEditDraft.value = { id: message.id, beforeId, afterId }
  } finally { queueBusy.value = false }
}

async function removeQueuedMessage(message: QueuedMessage) {
  await $fetch(`/api/ecommerce-cms/storefront-agent/queue/${message.id}`, {
    method: 'DELETE', query: { conversationId: conversationId.value },
  })
  queuedMessages.value = queuedMessages.value.filter(item => item.id !== message.id)
}

async function steerQueuedMessage(message: QueuedMessage) {
  if (queueBusy.value) return
  queueBusy.value = true
  try {
    const imageContext = message.images?.length
      ? `\n\nAttached images:\n${message.images.map(image => `- ${image.url}`).join('\n')}`
      : ''
    await $fetch('/api/ecommerce-cms/storefront-agent/steer', {
      method: 'POST', body: { conversationId: conversationId.value, content: `${message.content}${imageContext}` },
    })
    await removeQueuedMessage(message)
    messages.value.push({ role: 'user', content: message.content, images: message.images })
    toolActivity.value = 'Queued prompt added to the running task...'
  } finally { queueBusy.value = false }
}

function queueDragStart(message: QueuedMessage) { draggedQueueId.value = message.id }
async function queueDrop(target: QueuedMessage) {
  const sourceId = draggedQueueId.value
  draggedQueueId.value = ''
  if (!sourceId || sourceId === target.id) return
  const previous = [...queuedMessages.value]
  const sourceIndex = queuedMessages.value.findIndex(item => item.id === sourceId)
  const targetIndex = queuedMessages.value.findIndex(item => item.id === target.id)
  if (sourceIndex < 0 || targetIndex < 0) return
  const [moved] = queuedMessages.value.splice(sourceIndex, 1)
  queuedMessages.value.splice(queuedMessages.value.findIndex(item => item.id === target.id), 0, moved)
  try {
    await $fetch('/api/ecommerce-cms/storefront-agent/queue/reorder', {
      method: 'PUT', body: { conversationId: conversationId.value, ids: queuedMessages.value.map(item => item.id) },
    })
  } catch (error) {
    queuedMessages.value = previous
    await loadQueuedMessages()
    throw error
  }
}

async function runNextQueuedMessage() {
  await loadQueuedMessages()
  const next = queuedMessages.value[0]
  if (!next || loading.value || queueBusy.value || stopRequested.value) return
  await send(undefined, next.content, next.id, next.images)
}

// ─── Memory ───────────────────────────────────────────────────────────────────

const DEFAULT_MEMORY = {
  theme: { primaryColor: '', accentColor: '', fontFamily: '', borderRadius: '', style: '' },
  brand: { name: '', tagline: '', tone: '', targetAudience: '', industry: '' },
  pages: {},
  sections: {},
  ideas: [],
  architecture: '',
  notes: '',
}

const memory = ref<Record<string, any>>({ ...DEFAULT_MEMORY })
const showMemory = ref(false)
const isSavingMemory = ref(false)
const memoryText = ref('')

async function loadMemory() {
  try {
    const res = await $fetch<{ content: Record<string, any> }>('/api/ecommerce-cms/storefront-memory')
    memory.value = res?.content ?? DEFAULT_MEMORY
  } catch {
    memory.value = { ...DEFAULT_MEMORY }
  }
}

async function saveMemory() {
  isSavingMemory.value = true
  try {
    let parsed: Record<string, any>
    try { parsed = JSON.parse(memoryText.value) }
    catch { useToast().add({ title: 'Invalid JSON', color: 'red' }); return }
    await $fetch('/api/ecommerce-cms/storefront-memory', { method: 'PUT', body: { content: parsed } })
    memory.value = parsed
    showMemory.value = false
    useToast().add({ title: 'Memory saved', color: 'green' })
  } catch {
    useToast().add({ title: 'Failed to save memory', color: 'red' })
  } finally {
    isSavingMemory.value = false
  }
}

function openMemory() {
  memoryText.value = JSON.stringify(memory.value, null, 2)
  showMemory.value = true
}

onMounted(() => {
  conversationId.value = crypto.randomUUID()
  loadMemory()
  loadSessions()
})

// ─── Patch parsing ────────────────────────────────────────────────────────────

// Properly extract nested JSON by counting braces (regex stops at first })
function extractBlock(text: string, marker: string): { json: any; start: number; end: number } | null {
  const m = text.match(new RegExp(`\\/\\/\\s*${marker}\\s*\\n`))
  if (!m || m.index === undefined) return null
  const jsonStart = m.index + m[0].length
  if (text[jsonStart] !== '{') return null
  let depth = 0, inStr = false, esc = false
  for (let i = jsonStart; i < text.length; i++) {
    const c = text[i]
    if (esc) { esc = false; continue }
    if (c === '\\' && inStr) { esc = true; continue }
    if (c === '"') { inStr = !inStr; continue }
    if (inStr) continue
    if (c === '{') depth++
    else if (c === '}' && --depth === 0) {
      try { return { json: JSON.parse(text.slice(jsonStart, i + 1)), start: m.index, end: i + 1 } }
      catch { return null }
    }
  }
  return null
}

function parsePatch(text: string): any | null {
  return extractBlock(text, '@@CONFIG_PATCH')?.json ?? null
}

function parseMemoryUpdate(text: string): Record<string, any> | null {
  return extractBlock(text, '@@MEMORY_UPDATE')?.json ?? null
}

function stripBlocks(text: string): string {
  let out = text
  for (const marker of ['@@CONFIG_PATCH', '@@MEMORY_UPDATE']) {
    const block = extractBlock(out, marker)
    if (!block) continue
    // Also strip surrounding markdown code fence if the AI wrapped it in ```
    const before = out.slice(0, block.start)
    const fenceMatch = before.match(/```[a-z]*\n$/)
    let removeStart = block.start
    let removeEnd = block.end
    if (fenceMatch) {
      removeStart = block.start - fenceMatch[0].length
      const afterClose = out.slice(block.end).match(/^\n?```/)
      if (afterClose) removeEnd = block.end + afterClose[0].length
    }
    out = out.slice(0, removeStart) + out.slice(removeEnd)
  }
  return out.trim()
}

function applyMemoryUpdate(update: Record<string, any>) {
  const next = JSON.parse(JSON.stringify(memory.value))
  for (const [dotKey, val] of Object.entries(update)) {
    const parts = dotKey.split('.')
    let cur: any = next
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]]) cur[parts[i]] = {}
      cur = cur[parts[i]]
    }
    cur[parts[parts.length - 1]] = val
  }
  memory.value = next
  $fetch('/api/ecommerce-cms/storefront-memory', { method: 'PUT', body: { content: next } }).catch(() => {})
}

// ─── Image handling ───────────────────────────────────────────────────────────

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve((reader.result as string).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

async function addImageFile(file: File) {
  if (!file.type.startsWith('image/')) return
  if (pendingImages.value.length >= 4) return
  const data = await blobToBase64(file)
  const url = URL.createObjectURL(file)
  pendingImages.value.push({ url, mimeType: file.type, name: file.name, data })
}

function openFilePicker() { fileInputRef.value?.click() }

async function onFileSelected(e: Event) {
  const files = (e.target as HTMLInputElement).files
  if (!files?.length) return
  for (const file of Array.from(files)) await addImageFile(file)
  if (fileInputRef.value) fileInputRef.value.value = ''
}

function removePendingImage(index: number) {
  URL.revokeObjectURL(pendingImages.value[index].url)
  pendingImages.value.splice(index, 1)
}

function handlePaste(e: ClipboardEvent) {
  const items = Array.from(e.clipboardData?.items ?? [])
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) addImageFile(file)
    }
  }
}

onUnmounted(() => {
  pendingImages.value.forEach(img => URL.revokeObjectURL(img.url))
})

// ─── Selected-element context ─────────────────────────────────────────────────

// Turns the preview selection into something the agent can actually act on:
// prod builds strip Vue's __file, so the class list is the reliable way for it
// to locate the element in source.
const elementContext = computed(() => {
  const el = props.selectedElement
  if (!el) return ''
  const lines = [
    `- rendered as: <${el.tag}>${el.classes?.length ? ` class="${el.classes.join(' ')}"` : ''}`,
    `- css selector: ${el.selector}`,
    `- on route: ${el.route}`,
  ]
  if (el.id) lines.push(`- id: ${el.id}`)
  if (el.text) lines.push(`- visible text: "${el.text}"`)
  if (el.componentName) lines.push(`- component: ${el.componentName}`)
  for (const [key, val] of Object.entries(el.attrs ?? {})) lines.push(`- ${key}: ${val}`)
  if (el.sourceFile) lines.push(`- source component: ${el.sourceFile}`)
  else if (el.classes?.length) lines.push(`- locate it in source by searching for the class "${el.classes[0]}"`)
  if (el.componentHierarchy?.length) {
    lines.push(`- component hierarchy: ${el.componentHierarchy.map(item => `${item.name} (${item.sourceFile})`).join(' > ')}`)
  }
  if (el.rect) {
    lines.push(`- viewport placement: x=${Math.round(el.rect.left)}, y=${Math.round(el.rect.top)}, width=${Math.round(el.rect.width)}, height=${Math.round(el.rect.height)}`)
  }
  if (el.ancestors?.length) lines.push(`- DOM ancestors: ${el.ancestors.map(item => item.label).join(' > ')}`)

  // Data only — how to interpret and scope this block lives in the agent's
  // system instructions, so it is stated once instead of on every message.
  return [
    '## Selected element',
    ...lines,
    '',
  ].join('\n')
})

// ─── Model picker ─────────────────────────────────────────────────────────────

// Which AI runs the edit. The list comes from the sandbox so adding a model is
// a change in one place; if that call fails we fall back to an empty list and
// the picker simply hides — sending must never depend on it.
const models = ref<{ key: string; label: string; note: string; family: string; supportsImages?: boolean }[]>([])
const selectedModel = ref<string>('')
const modelConfigurationRequired = ref(false)
const modelConfigurationMessage = ref('')
const selectedModelLabel = computed(() => models.value.find(model => model.key === selectedModel.value)?.label || 'Model')

onMounted(async () => {
  try {
    const res = await $fetch<{
      default: string
      configurationRequired?: boolean
      configurationMessage?: string | null
      models: { key: string; label: string; note: string; family: string; supportsImages?: boolean }[]
    }>('/api/ecommerce-cms/storefront-agent/models')
    models.value = res.models ?? []
    modelConfigurationRequired.value = res.configurationRequired === true
    modelConfigurationMessage.value = res.configurationMessage || ''
    // Server-side stickiness still applies: leaving this as the default and not
    // sending it means the backend reuses whatever the seller picked before.
    selectedModel.value = res.default ?? ''
  } catch {
    models.value = []
  }
})

// ─── Send ─────────────────────────────────────────────────────────────────────

async function scrollToBottom() {
  await nextTick()
  if (scrollRef.value) scrollRef.value.scrollTop = scrollRef.value.scrollHeight
}

async function sendLegacy() {
  const text = input.value.trim()
  const images = pendingImages.value.length ? [...pendingImages.value] : undefined
  if (!text && !images) return
  if (loading.value) return

  const userMsg: Message = { role: 'user', content: text || '(see attached image)', images }
  messages.value.push(userMsg)
  input.value = ''
  pendingImages.value = []
  loading.value = true
  toolActivity.value = ''
  await scrollToBottom()

  // Add empty assistant message slot — text streams into it
  messages.value.push({ role: 'assistant', content: '' })
  streamingIdx.value = messages.value.length - 1

  let fullText = ''

  try {
    const resp = await fetch(`${editorUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: messages.value.slice(0, -1).concat({
          role: 'user',
          content: userMsg.content,
        }),
        pageSlug: props.pageSlug,
      }),
    })

    if (!resp.ok) throw new Error(`Server error ${resp.status}`)
    if (!resp.body) throw new Error('No response body')

    const reader = resp.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        let evt: any
        try { evt = JSON.parse(line.slice(6)) } catch { continue }

        if (evt.type === 'status') {
          console.log('[AI status]', evt.text)
          toolActivity.value = evt.text
        } else if (evt.type === 'intent') {
          console.log('[AI intent]', evt)
          toolActivity.value = `${evt.action} → ${evt.target}`
        } else if (evt.type === 'triage') {
          toolActivity.value = `Identified: ${evt.targetTypes?.join(', ') || 'page'}`
        } else if (evt.type === 'tool_call') {
          const argStr = Object.entries(evt.args ?? {}).map(([k, v]) => `${k}: "${v}"`).join(', ')
          toolActivity.value = `${evt.name}(${argStr})`
        } else if (evt.type === 'tool_result') {
          toolActivity.value = `${evt.name} ✓`
        } else if (evt.type === 'text') {
          fullText += evt.chunk
          messages.value[streamingIdx.value].content = stripBlocks(fullText)
          await scrollToBottom()
        } else if (evt.type === 'patch') {
          console.log('[AI patch]', evt.patch)
          console.log('[AI patch] newConfig sections:', Object.keys(evt.newConfig?.sections ?? {}))
          if (evt.newConfig) emit('updateConfig', evt.newConfig)
          else console.warn('[AI patch] newConfig missing!')
        } else if (evt.type === 'memory') {
          applyMemoryUpdate(evt.update)
        } else if (evt.type === 'done') {
          messages.value[streamingIdx.value].content = stripBlocks(fullText)
          toolActivity.value = ''
        }
      }
    }
  } catch (err: any) {
    const msg = err?.message || 'Something went wrong.'
    messages.value[streamingIdx.value].content = `**Error:** ${msg}`
  } finally {
    loading.value = false
    toolActivity.value = ''
    streamingIdx.value = -1
    await scrollToBottom()
  }
}

async function pollCurrentInteraction() {
  const startedAt = Date.now()
  let consecutiveStatusFailures = 0
  while (Date.now() - startedAt < 62 * 60 * 1000) {
    await new Promise(resolve => setTimeout(resolve, 2500))
    let result: {
      status: string
      stage: string
      reply: string | null
      error: string | null
      previewDeploymentStarted: boolean
      productionDeploymentStarted: boolean
      timingReport?: TimingReport | null
      runMode?: StorefrontRunMode
      planState?: PlanState | null
      interactionId?: string
      beforeSha?: string | null
      afterSha?: string | null
      codeChanged?: boolean
      canUndo?: boolean
      piLeafId?: string | null
    }
    try {
      result = await $fetch<typeof result>('/api/ecommerce-cms/storefront-agent/status', {
        query: { conversationId: conversationId.value },
      })
      consecutiveStatusFailures = 0
    } catch (error: any) {
      const statusCode = Number(error?.statusCode || error?.status || error?.response?.status || error?.data?.statusCode)
      const rolloutOrTransientFailure = statusCode === 404 || statusCode === 429 || statusCode >= 500
      if (rolloutOrTransientFailure && consecutiveStatusFailures < 5) {
        consecutiveStatusFailures += 1
        toolActivity.value = 'Reconnecting to storefront agent...'
        continue
      }
      throw error
    }
    if (stopRequested.value) return
    showStage(result.stage, result.status)
    if (result.timingReport) timingReport.value = result.timingReport
    if (result.planState !== undefined) planState.value = result.planState?.phase === 'off' ? null : result.planState

    if (result.stage === 'saving_in_background') {
      savingInBackground.value = true
      const reply = messages.value[streamingIdx.value]
      if (reply && result.reply && reply.content !== result.reply) {
        reply.content = result.reply
        void scrollToBottom()
      }
      continue
    }

    if (result.status === 'completed') {
      Object.assign(messages.value[streamingIdx.value], {
        content: result.reply || 'The storefront request finished.',
        status: result.status,
        interactionId: result.interactionId,
        beforeSha: result.beforeSha || undefined,
        afterSha: result.afterSha || undefined,
        codeChanged: result.codeChanged === true,
        canUndo: result.canUndo === true,
        piLeafId: result.piLeafId || undefined,
      })
      if (result.previewDeploymentStarted) emit('previewUpdated')
      return
    }
    if (['incomplete', 'budget_exceeded'].includes(result.status)) {
      messages.value[streamingIdx.value].content = `**Not completed:** ${result.reply || 'The agent stopped before making the requested change.'}`
      if (result.previewDeploymentStarted) emit('previewUpdated')
      return
    }
    if (result.status === 'requires_action') {
      throw new Error('The AI agent paused because it requires additional input or tool approval.')
    }
    if (['failed', 'cancelled', 'canceled'].includes(result.status)) {
      throw new Error(result.error || 'The storefront request failed.')
    }
  }
  throw new Error('The storefront request is still running. You can reopen this session from Recent chats.')
}

async function send(requestedMode?: StorefrontRunMode, actionText?: string, queuedMessageId?: string, queuedImages?: QueuedMessage['images']) {
  const runMode = requestedMode || (refineRequested.value ? 'refine-plan' : planRequested.value ? 'plan' : undefined)
  const text = actionText || input.value.trim()
  const images = !queuedMessageId && pendingImages.value.length ? [...pendingImages.value] : undefined
  const existingImages = queuedImages?.length ? queuedImages : undefined
  if ((!text && !images && !existingImages) || loading.value || modelConfigurationRequired.value) return

  const userMsg: Message = { role: 'user', content: text || '(see attached image)', images: existingImages || images }
  messages.value.push(userMsg)
  if (!queuedMessageId) input.value = ''
  planRequested.value = false
  refineRequested.value = false
  if (!queuedMessageId) pendingImages.value = []
  loading.value = true
  stopRequested.value = false
  toolActivity.value = 'Starting storefront agent...'
  timingReport.value = null
  startElapsed()
  messages.value.push({ role: 'assistant', content: '' })
  streamingIdx.value = messages.value.length - 1
  await scrollToBottom()

  let pollFinished = false
  try {
    const started = await $fetch<{
      status: string
      stage: string
      timingReport?: TimingReport | null
      uploaded?: { url: string; mimeType: string; name?: string }[]
    }>('/api/ecommerce-cms/storefront-agent/chat', {
      method: 'POST',
      body: {
        conversationId: conversationId.value,
        prompt: `Current editor page: ${props.pageSlug}\n\n${elementContext.value}\n${userMsg.content}`,
        displayPrompt: userMsg.content,
        model: selectedModel.value || undefined,
        runMode,
        images: images?.map(image => ({ mimeType: image.mimeType, data: image.data, name: image.name })),
        existingImages,
      },
    })
    if (started.uploaded?.length) {
      userMsg.images = started.uploaded
      images?.forEach(image => URL.revokeObjectURL(image.url))
    }
    if (queuedMessageId) {
      await $fetch(`/api/ecommerce-cms/storefront-agent/queue/${queuedMessageId}`, {
        method: 'DELETE', query: { conversationId: conversationId.value },
      })
      queuedMessages.value = queuedMessages.value.filter(item => item.id !== queuedMessageId)
    }
    showStage(started.stage, started.status)
    if (started.timingReport) timingReport.value = started.timingReport
    await pollCurrentInteraction()
    pollFinished = true
  } catch (err: any) {
    const message = err?.data?.statusMessage || err?.data?.message || err?.message || 'Something went wrong.'
    messages.value[streamingIdx.value].content = `**Error:** ${message}`
  } finally {
    loading.value = false
    savingInBackground.value = false
    toolActivity.value = ''
    streamingIdx.value = -1
    stopElapsed()
    loadSessions()
    await scrollToBottom()
    if (pollFinished && !stopRequested.value) setTimeout(() => { runNextQueuedMessage() }, 0)
  }
}

async function stopTask() {
  if (!agentWorking.value || stopRequested.value) return
  stopRequested.value = true
  toolActivity.value = stageLabels.stopping
  try {
    const stopped = await $fetch<{ reply: string; interactionId?: string }>(
      '/api/ecommerce-cms/storefront-agent/stop',
      { method: 'POST', body: { conversationId: conversationId.value } },
    )
    const index = streamingIdx.value
    if (index >= 0) {
      Object.assign(messages.value[index], {
        content: stopped.reply || 'Task stopped and its changes were discarded.',
        status: 'cancelled',
        interactionId: stopped.interactionId,
        codeChanged: false,
        canUndo: false,
      })
    }
  } catch (err: any) {
    stopRequested.value = false
    useToast().add({
      title: 'Could not stop task',
      description: publicAgentText(err?.data?.statusMessage || err?.data?.message || err?.message || 'Please try again.'),
      color: 'red',
    })
    return
  }
  loading.value = false
  toolActivity.value = ''
  streamingIdx.value = -1
  stopElapsed()
  loadSessions()
  await scrollToBottom()
}

async function undoTask(message: Message) {
  if (!message.interactionId || !message.canUndo || loading.value || undoingId.value) return
  undoingId.value = message.interactionId
  try {
    const result = await $fetch<{ previewDeploymentStarted?: boolean }>(
      '/api/ecommerce-cms/storefront-agent/undo',
      { method: 'POST', body: { conversationId: conversationId.value, interactionId: message.interactionId } },
    )
    message.canUndo = false
    message.undone = true
    if (result.previewDeploymentStarted) emit('previewUpdated')
    useToast().add({ title: 'Task undone', description: 'The inverse change was pushed to the preview branch.' })
  } catch (err: any) {
    useToast().add({
      title: 'Undo could not be applied',
      description: publicAgentText(err?.data?.statusMessage || err?.data?.message || err?.message || 'The newer code conflicts with this task.'),
      color: 'red',
    })
  } finally {
    undoingId.value = ''
  }
}

async function forkChat(message: Message) {
  if (!message.interactionId || !message.piLeafId || loading.value || forkingId.value) return
  forkingId.value = message.interactionId
  const targetConversationId = crypto.randomUUID()
  try {
    const forked = await $fetch<AgentSessionData>('/api/ecommerce-cms/storefront-agent/fork', {
      method: 'POST',
      body: {
        sourceConversationId: conversationId.value,
        conversationId: targetConversationId,
        interactionId: message.interactionId,
      },
    })
    conversationId.value = forked.conversationId
    messages.value = Array.isArray(forked.messages) ? forked.messages.map(item => ({ ...item })) : []
    timingReport.value = null
    planState.value = forked.planState?.phase === 'off' ? null : forked.planState || null
    useToast().add({ title: 'Forked into a new chat', description: 'The earlier messages and AI context were copied.' })
    loadSessions()
    await scrollToBottom()
  } catch (err: any) {
    useToast().add({
      title: 'Could not fork chat',
      description: publicAgentText(err?.data?.statusMessage || err?.data?.message || err?.message || 'Please try again.'),
      color: 'red',
    })
  } finally {
    forkingId.value = ''
  }
}

function togglePlanMode() {
  if (loading.value) return
  refineRequested.value = false
  planRequested.value = !planRequested.value
}

function refinePlan() {
  if (loading.value) return
  planRequested.value = false
  refineRequested.value = true
}

function executePlan() {
  send('execute-plan', 'Execute the approved plan.')
}

function cancelPlan() {
  send('cancel-plan', 'Cancel the current plan.')
}

function handleKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    if (loading.value || queueEditDraft.value) queueMessage()
    else send()
  }
}

function newChat() {
  messages.value = []
  input.value = ''
  pendingImages.value.forEach(img => URL.revokeObjectURL(img.url))
  pendingImages.value = []
  timingReport.value = null
  planState.value = null
  planRequested.value = false
  refineRequested.value = false
  conversationId.value = crypto.randomUUID()
  queuedMessages.value = []
  showSessions.value = false
}

async function openSession(item: AgentSessionSummary) {
  if (loading.value) return
  openingSessionId.value = item.conversationId
  let session: AgentSessionData
  try {
    session = await $fetch<AgentSessionData>('/api/ecommerce-cms/storefront-agent/session', {
      query: { conversationId: item.conversationId },
    })
  } catch (err: any) {
    useToast().add({
      title: 'Could not open chat',
      description: publicAgentText(err?.data?.statusMessage || err?.message || 'Session loading failed.'),
      color: 'red',
    })
    return
  } finally {
    openingSessionId.value = ''
  }
  conversationId.value = session.conversationId
  await loadQueuedMessages()
  messages.value = Array.isArray(session.messages)
    ? session.messages.map(message => ({ ...message }))
    : []
  timingReport.value = session.timingReport || null
  planState.value = session.planState?.phase === 'off' ? null : session.planState || null
  planRequested.value = false
  refineRequested.value = false
  showSessions.value = false
  if (['queued', 'in_progress'].includes(session.status)) {
    loading.value = true
    savingInBackground.value = session.stage === 'saving_in_background'
    messages.value.push({ role: 'assistant', content: '' })
    streamingIdx.value = messages.value.length - 1
    showStage(session.stage, session.status)
    let pollFinished = false
    try { await pollCurrentInteraction(); pollFinished = true }
    catch (err: any) { messages.value[streamingIdx.value].content = `**Error:** ${err?.message || 'Unable to resume session.'}` }
    finally {
      loading.value = false
      savingInBackground.value = false
      toolActivity.value = ''
      streamingIdx.value = -1
      loadSessions()
      if (pollFinished && !stopRequested.value) void runNextQueuedMessage()
    }
  }
  await scrollToBottom()
}
</script>

<template>
  <Transition name="panel">
    <div v-if="isOpen" class="ai-panel">
        <!-- Header -->
        <div class="ai-header">
          <div class="flex items-center gap-2">
            <div class="w-2 h-2 rounded-full bg-green-500" />
            <span class="text-sm font-semibold text-gray-900 dark:text-white">Storefront AI</span>
          </div>
          <div class="flex items-center gap-1">
            <UButton icon="i-heroicons-clock" size="xs" variant="ghost" color="gray" title="Recent chats" @click="showSessions = true; loadSessions()" />
            <UButton icon="i-heroicons-brain" size="xs" variant="ghost" color="gray" title="Edit memory" @click="openMemory" />
            <UButton icon="i-heroicons-plus" size="xs" variant="ghost" color="gray" title="New chat" @click="newChat" />
            <UButton icon="i-heroicons-x-mark" size="xs" variant="ghost" color="gray" title="Close" @click="close" />
          </div>
        </div>

        <!-- Messages -->
        <div ref="scrollRef" class="ai-messages">
          <div v-if="!messages.length" class="ai-empty">
            <div class="text-3xl mb-2">✨</div>
            <p class="text-sm text-gray-500 dark:text-gray-400 text-center">Ask AI to design or edit this page.</p>
            <p class="text-xs text-gray-400 dark:text-gray-500 text-center mt-1">Paste a screenshot to recreate a design.</p>
          </div>

          <template v-for="(msg, i) in messages" :key="i">
            <AiChatMessage :role="msg.role" :content="publicAgentText(msg.content)" />
            <div v-if="msg.images?.length && msg.role === 'user'" class="flex justify-end gap-1 px-9 -mt-2">
              <a v-for="(img, j) in msg.images" :key="j" :href="img.url" target="_blank" rel="noopener noreferrer">
                <img :src="img.url" :alt="img.name || 'Storefront chat image'" class="h-20 max-w-48 rounded-lg object-cover border border-gray-200 dark:border-gray-700" />
              </a>
            </div>
            <div v-if="msg.role === 'assistant' && msg.interactionId && msg.content" class="reply-actions">
              <button
                v-if="msg.canUndo"
                type="button"
                class="reply-action"
                :disabled="loading || !!undoingId"
                title="Create an inverse Git commit for this task"
                @click="undoTask(msg)"
              >
                <UIcon name="i-heroicons-arrow-uturn-left" />
                <span>{{ undoingId === msg.interactionId ? 'Undoing...' : 'Undo' }}</span>
              </button>
              <span v-else-if="msg.undone" class="reply-action reply-action--done">
                <UIcon name="i-heroicons-check" /> Undone
              </span>
              <button
                v-if="msg.piLeafId"
                type="button"
                class="reply-action"
                :disabled="loading || !!forkingId"
                title="Start a new chat from this reply"
                @click="forkChat(msg)"
              >
                <UIcon name="i-heroicons-arrow-path-rounded-square" />
                <span>{{ forkingId === msg.interactionId ? 'Forking...' : 'Fork chat' }}</span>
              </button>
            </div>
          </template>

          <!-- Tool activity strip (shown while streaming) -->
          <div v-if="toolActivity" class="tool-activity">
            <span class="tool-dot" />
            <span class="tool-label">{{ publicAgentText(toolActivity) }}</span>
            <span v-if="elapsedLabel" class="tool-elapsed">{{ elapsedLabel }}</span>
          </div>

          <details v-if="timingReport" class="timing-report" open>
            <summary class="timing-summary">
              <span>Time report</span>
              <span class="timing-total">{{ timingTotal }}</span>
            </summary>
            <div class="timing-list">
              <div v-for="event in timingEvents" :key="event.key" class="timing-row">
                <span class="timing-status" :class="`timing-status--${event.status}`" />
                <span class="timing-copy">
                  <span class="timing-label">{{ event.label }}</span>
                  <span v-if="event.detail" class="timing-detail">{{ event.detail }}</span>
                </span>
                <span class="timing-duration">{{ event.displayDuration }}</span>
              </div>
            </div>
          </details>

          <section v-if="activePlan" class="plan-card">
            <div class="plan-card__header">
              <div>
                <span class="plan-card__title">{{ activePlan.phase === 'executing' ? 'Executing plan' : activePlan.phase === 'ready' ? 'Plan ready' : 'Preparing plan' }}</span>
                <span v-if="activePlan.automatic" class="plan-card__badge">Automatic</span>
              </div>
              <span v-if="activePlan.total" class="plan-card__progress">{{ activePlan.completed }}/{{ activePlan.total }}</span>
            </div>
            <ol v-if="activePlan.steps.length" class="plan-steps">
              <li v-for="step in activePlan.steps" :key="step.step" :class="{ 'plan-step--done': step.completed }">
                <span class="plan-step__number">{{ step.step }}</span>
                <span>{{ step.text }}</span>
              </li>
            </ol>
            <p v-else class="plan-card__hint">The AI agent is inspecting the storefront. No files can be changed in this mode.</p>
            <div class="plan-card__actions">
              <UButton v-if="activePlan.phase === 'ready'" size="xs" icon="i-heroicons-play" @click="executePlan">Execute</UButton>
              <UButton v-if="activePlan.phase === 'ready'" size="xs" color="gray" variant="soft" icon="i-heroicons-pencil-square" @click="refinePlan">Refine</UButton>
              <UButton v-if="activePlan.phase !== 'executing'" size="xs" color="gray" variant="ghost" @click="cancelPlan">Cancel</UButton>
            </div>
          </section>
        </div>

        <div v-if="queuedMessages.length" class="message-queue">
          <div
            v-for="queued in queuedMessages"
            :key="queued.id"
            class="message-queue__item"
            draggable="true"
            :class="{ 'message-queue__item--dragging': draggedQueueId === queued.id }"
            @dragstart="queueDragStart(queued)"
            @dragover.prevent
            @drop.prevent="queueDrop(queued)"
          >
            <UIcon name="i-heroicons-bars-2" class="message-queue__handle" title="Drag to reorder" />
            <span class="message-queue__text">{{ queued.content }}</span>
            <span v-if="queued.images?.length" class="message-queue__images">
              <UIcon name="i-heroicons-photo" /> {{ queued.images.length }}
            </span>
            <button title="Steer the running task with this prompt" @click="steerQueuedMessage(queued)">
              <UIcon name="i-heroicons-arrow-turn-down-right" />
              <span>Steer</span>
            </button>
            <button title="Remove from queue" @click="removeQueuedMessage(queued)">
              <UIcon name="i-heroicons-trash" />
            </button>
            <button title="Edit queued prompt" @click="beginQueueEdit(queued)">
              <UIcon name="i-heroicons-pencil-square" />
            </button>
          </div>
        </div>

        <!-- Selected element context -->
        <div v-if="selectedElement" class="sel-chip">
          <UIcon name="i-heroicons-cursor-arrow-rays" class="sel-chip-icon" />
          <span class="sel-chip-label">{{ selectedElement.label }}</span>
          <span v-if="selectedElement.text" class="sel-chip-text">{{ selectedElement.text }}</span>
          <button
            class="sel-chip-clear"
            title="Clear selection — the next message will not be scoped to this element"
            @click="emit('clearSelection')"
          >✕</button>
        </div>

        <!-- Input -->
        <div class="composer">
          <div v-if="queueEditDraft" class="composer-editing">
            <UIcon name="i-heroicons-pencil-square" /> Editing queued prompt
          </div>
          <div v-if="pendingImages.length" class="composer-images">
            <div v-for="(img, j) in pendingImages" :key="img.url" class="composer-image">
              <img :src="img.url" />
              <button title="Remove image" @click="removePendingImage(j)">✕</button>
            </div>
          </div>
          <UTextarea
            v-model="input"
            :placeholder="inputPlaceholder"
            :rows="2"
            autoresize
            :maxrows="6"
            class="composer-textarea"
            :ui="{ base: 'composer-textarea__input' }"
            :disabled="false"
            @keydown="handleKey"
            @paste.native="handlePaste"
          />
          <p v-if="modelConfigurationRequired" class="px-3 py-2 text-sm">
            <span v-if="modelConfigurationMessage">{{ modelConfigurationMessage }}</span>
            <span v-else>Add an AI model in <NuxtLink to="/ai/models" class="underline">AI settings</NuxtLink> before editing.</span>
          </p>
          <div class="composer-toolbar">
            <div class="composer-toolbar__left">
              <input ref="fileInputRef" type="file" multiple accept="image/*" class="hidden" @change="onFileSelected" />
              <UButton icon="i-heroicons-photo" color="gray" variant="ghost" size="sm" title="Attach image" @click="openFilePicker" />
              <button
                type="button"
                class="plan-toggle"
                :class="{ 'plan-toggle--active': planRequested || refineRequested }"
                :disabled="loading"
                title="Plan with read-only tools before editing"
                @click="togglePlanMode"
              >
                <UIcon name="i-heroicons-clipboard-document-list" />
                <span>{{ refineRequested ? 'Refining' : planRequested ? 'Plan on' : 'Plan' }}</span>
              </button>
              <label v-if="models.length" class="model-picker" title="Choose model">
                <span>{{ selectedModelLabel }}</span>
                <UIcon name="i-heroicons-chevron-down" />
                <select v-model="selectedModel" :disabled="loading">
                  <option v-for="m in models" :key="m.key" :value="m.key">{{ m.label }}{{ m.supportsImages ? ' · Vision' : '' }} — {{ m.note }}</option>
                </select>
              </label>
            </div>
            <div class="composer-toolbar__right">
              <UButton v-if="agentWorking" icon="i-heroicons-stop" color="red" variant="soft" size="sm" :loading="stopRequested" title="Stop current task" @click="stopTask" />
              <UButton
                :icon="queueEditDraft ? 'i-heroicons-check' : agentWorking ? 'i-heroicons-arrow-turn-down-left' : 'i-heroicons-arrow-up'"
                color="primary"
                size="sm"
                :loading="queueBusy"
                :disabled="modelConfigurationRequired || (!input.trim() && !pendingImages.length)"
                :title="queueEditDraft ? 'Save queued prompt' : agentWorking ? 'Run after current task' : 'Send'"
                @click="loading || queueEditDraft ? queueMessage() : send()"
              />
            </div>
          </div>
        </div>
      </div>
  </Transition>

  <!-- Memory modal -->
  <UModal v-model="showMemory">
    <UCard>
      <template #header><h3 class="font-semibold">Storefront Memory</h3></template>
      <p class="text-xs text-gray-400 mb-3">Injected into every AI prompt so it knows your brand, theme, and goals.</p>
      <textarea v-model="memoryText" class="w-full h-96 font-mono text-xs bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3 text-gray-800 dark:text-gray-100 outline-none resize-y" spellcheck="false" />
      <template #footer>
        <div class="flex gap-2 justify-end">
          <UButton variant="ghost" @click="showMemory = false">Cancel</UButton>
          <UButton :loading="isSavingMemory" @click="saveMemory">Save memory</UButton>
        </div>
      </template>
    </UCard>
  </UModal>

  <UModal v-model="showSessions">
    <UCard>
      <template #header><h3 class="font-semibold">Recent storefront chats</h3></template>
      <div v-if="loadingSessions" class="text-sm text-gray-500 py-6 text-center">Loading sessions...</div>
      <div v-else-if="!sessions.length" class="text-sm text-gray-500 py-6 text-center">No previous chats yet.</div>
      <div v-else class="session-list">
        <button v-for="session in sessions" :key="session.conversationId" class="session-row" :disabled="!!openingSessionId" @click="openSession(session)">
          <span class="session-title">{{ session.title }}</span>
          <span class="session-meta">
            {{ publicAgentText(stageLabels[session.stage] || stageLabels[session.status] || session.status) }}
            · {{ session.messageCount }} messages
            <template v-if="openingSessionId === session.conversationId"> · Opening...</template>
          </span>
        </button>
      </div>
    </UCard>
  </UModal>
</template>

<style scoped>
.ai-panel {
  width: 360px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--ui-bg, #fff);
  border-left: 1px solid var(--ui-border, #e5e7eb);
  overflow: hidden;
}

.ai-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ui-border, #e5e7eb);
  flex-shrink: 0;
}

.reply-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: -6px 36px 8px;
}

.reply-action {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 6px;
  border-radius: 6px;
  color: var(--ui-text-muted, #6b7280);
  font-size: 11px;
}

.reply-action:hover:not(:disabled) { background: var(--ui-bg-elevated, #f3f4f6); color: var(--ui-text, #111827); }
.reply-action:disabled { opacity: .5; cursor: not-allowed; }
.reply-action--done { color: #16a34a; }

.ai-messages {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 8px;
}

.ai-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.message-queue {
  flex-shrink: 0;
  margin: 0 10px 6px;
  padding: 7px;
  border: 1px solid var(--ui-border, #e5e7eb);
  border-radius: 8px;
  background: var(--ui-bg-elevated, #f9fafb);
}
.message-queue__item { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 11px; transition: opacity .15s, background .15s; }
.message-queue__item + .message-queue__item { margin-top: 4px; }
.message-queue__item--dragging { opacity: .45; }
.message-queue__handle { width: 13px; height: 13px; flex: 0 0 auto; color: var(--ui-text-muted, #9ca3af); cursor: grab; }
.message-queue__handle:active { cursor: grabbing; }
.message-queue__text { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.message-queue__images { display: inline-flex; align-items: center; gap: 2px; color: var(--ui-text-muted, #6b7280); font-size: 10px; }
.message-queue__images svg { width: 12px; height: 12px; }
.message-queue__item button { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; padding: 2px; color: var(--ui-text-muted, #6b7280); }
.message-queue__item button svg { width: 13px; height: 13px; }
.message-queue__item button:hover { color: var(--ui-text, #111827); }

/* Model picker. Deliberately quieter than the selection chip - the chip is
   about what you're changing, this is a setting you rarely touch. */
.model-picker { position: relative; display: inline-flex; align-items: center; gap: 3px; max-width: 112px; padding: 4px 5px; color: var(--ui-text-muted, #6b7280); font-size: 10px; cursor: pointer; }
.model-picker span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.model-picker svg { width: 11px; height: 11px; flex: 0 0 auto; }
.model-picker select { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.model-picker select:disabled { cursor: default; }

.sel-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  margin: 0 10px 6px;
  padding: 5px 9px;
  border: 1px solid rgba(249, 115, 22, 0.35);
  background: rgba(249, 115, 22, 0.09);
  border-radius: 8px;
  font-size: 11px;
  min-width: 0;
}
.sel-chip-icon { width: 13px; height: 13px; color: #f97316; flex-shrink: 0; }
.sel-chip-label {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-weight: 700;
  color: #c2410c;
  flex-shrink: 0;
}
.dark .sel-chip-label { color: #fdba74; }
.sel-chip-text {
  color: var(--ui-text-muted, #6b7280);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sel-chip-clear {
  margin-left: auto;
  flex-shrink: 0;
  padding: 0 2px;
  line-height: 1;
  color: #c2410c;
  opacity: 0.6;
}
.sel-chip-clear:hover { opacity: 1; }
.dark .sel-chip-clear { color: #fdba74; }

.composer {
  flex-shrink: 0;
  margin: 0 8px 8px;
  padding: 7px;
  border: 1px solid var(--ui-border, #d1d5db);
  border-radius: 15px;
  background: var(--ui-bg, #fff);
  box-shadow: 0 1px 2px rgba(0,0,0,.03);
}
.dark .composer { background: var(--ui-bg, #111827); }
.composer-editing { display: flex; align-items: center; gap: 4px; padding: 1px 4px 5px; color: #2563eb; font-size: 10px; }
.composer-editing svg { width: 12px; height: 12px; }
.composer-images { display: flex; gap: 7px; padding: 2px 3px 7px; overflow-x: auto; }
.composer-image { position: relative; flex: 0 0 auto; }
.composer-image img { width: 54px; height: 54px; border-radius: 8px; object-fit: cover; }
.composer-image button { position: absolute; top: -5px; right: -5px; display: grid; place-items: center; width: 17px; height: 17px; border-radius: 999px; background: #ef4444; color: white; font-size: 9px; }
.composer-textarea { width: 100%; }
.composer-textarea :deep(textarea), .composer-textarea__input { border: 0 !important; box-shadow: none !important; background: transparent !important; padding: 4px 5px !important; resize: none; }
.composer-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 4px; }
.composer-toolbar__left, .composer-toolbar__right { display: flex; align-items: center; gap: 3px; min-width: 0; }

.plan-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 7px;
  border-radius: 6px;
  color: #2563eb;
  background: rgba(37, 99, 235, .09);
  font-size: 11px;
  line-height: 1.2;
}
.plan-toggle svg { width: 13px; height: 13px; }
.plan-toggle:hover:not(:disabled) { background: rgba(37, 99, 235, .15); }
.plan-toggle:disabled { opacity: 0.45; }
.plan-toggle--active { background: rgba(37, 99, 235, .2); color: #1d4ed8; }
.dark .plan-toggle, .dark .plan-toggle--active { color: #93c5fd; }

.plan-card {
  margin: 0 4px;
  padding: 10px;
  border: 1px solid rgba(249, 115, 22, 0.3);
  border-radius: 10px;
  background: rgba(249, 115, 22, 0.06);
}
.plan-card__header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.plan-card__title { font-size: 12px; font-weight: 700; color: var(--ui-text, #374151); }
.plan-card__badge {
  margin-left: 6px;
  padding: 2px 5px;
  border-radius: 999px;
  background: rgba(249, 115, 22, 0.16);
  color: #c2410c;
  font-size: 9px;
  text-transform: uppercase;
}
.plan-card__progress { font-size: 10px; color: var(--ui-text-muted, #6b7280); }
.plan-card__hint { margin-top: 7px; font-size: 11px; color: var(--ui-text-muted, #6b7280); }
.plan-steps { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
.plan-steps li { display: flex; align-items: flex-start; gap: 6px; font-size: 11px; color: var(--ui-text, #374151); }
.plan-step__number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 17px;
  height: 17px;
  border-radius: 50%;
  background: rgba(249, 115, 22, 0.14);
  color: #c2410c;
  font-size: 9px;
  font-weight: 700;
}
.plan-step--done { opacity: 0.58; text-decoration: line-through; }
.plan-card__actions { display: flex; align-items: center; gap: 6px; margin-top: 9px; }
.dark .plan-card__title, .dark .plan-steps li { color: #e5e7eb; }

.tool-activity {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 10px;
  margin: 0 4px;
  background: var(--ui-bg-elevated, #f3f4f6);
  border-radius: 8px;
  font-size: 11px;
  color: var(--ui-text-muted, #6b7280);
  flex-shrink: 0;
}
.dark .tool-activity { background: #1f2937; color: #9ca3af; }
.tool-dot {
  width: 6px; height: 6px;
  border-radius: 50%;
  background: #3b82f6;
  animation: pulse 1s ease-in-out infinite;
  flex-shrink: 0;
}
.tool-label { font-family: ui-monospace, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tool-elapsed {
  margin-left: auto; flex-shrink: 0; padding-left: 8px;
  font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums;
  opacity: 0.55;
}
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }

.timing-report {
  margin: 0 4px;
  border: 1px solid var(--ui-border, #e5e7eb);
  border-radius: 8px;
  background: var(--ui-bg, #fff);
  font-size: 11px;
}
.timing-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 9px;
  cursor: pointer;
  font-weight: 600;
  color: var(--ui-text-muted, #6b7280);
}
.timing-total, .timing-duration {
  font-family: ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
}
.timing-list { border-top: 1px solid var(--ui-border, #e5e7eb); padding: 4px 0; }
.timing-row { display: flex; align-items: flex-start; gap: 7px; padding: 5px 9px; }
.timing-status { width: 7px; height: 7px; margin-top: 3px; border-radius: 50%; flex: 0 0 auto; background: #22c55e; }
.timing-status--running { background: #3b82f6; animation: pulse 1s ease-in-out infinite; }
.timing-status--error { background: #ef4444; }
.timing-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; }
.timing-label { color: var(--ui-text, #374151); }
.timing-detail { color: var(--ui-text-muted, #9ca3af); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.timing-duration { color: var(--ui-text-muted, #6b7280); flex: 0 0 auto; }
.dark .timing-report { background: #111827; border-color: #374151; }
.dark .timing-label { color: #d1d5db; }

.session-list { display: flex; flex-direction: column; gap: 6px; }
.session-row {
  display: flex; flex-direction: column; gap: 3px; width: 100%; padding: 10px 12px;
  text-align: left; border: 1px solid var(--ui-border, #e5e7eb); border-radius: 8px;
  background: var(--ui-bg, #fff); cursor: pointer;
}
.session-row:hover { background: var(--ui-bg-elevated, #f8fafc); }
.session-title { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.session-meta { font-size: 11px; color: var(--ui-text-muted, #6b7280); }

/* Slide in — animate width so the iframe shrinks smoothly */
.panel-enter-active,
.panel-leave-active {
  transition: width 0.22s cubic-bezier(0.4, 0, 0.2, 1),
              opacity 0.18s ease;
  overflow: hidden;
}
.panel-enter-from,
.panel-leave-to {
  width: 0 !important;
  opacity: 0;
}
</style>
