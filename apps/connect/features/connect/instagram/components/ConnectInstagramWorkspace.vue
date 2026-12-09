<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount, watch } from 'vue'
const scope = useCompanyScope(), route = useRoute(), companyId = scope.companyId.value
const state = ref<any>(null), loading = ref(true), busy = ref(false), error = ref(''), notice = ref('')
const tab = ref(route.query.tab === 'Settings' ? 'Settings' : 'Overview'), conversations = ref<any[]>([]), after = ref<string | null>(null)
const selected = ref<any>(null), thread = ref<any>(null), text = ref(''), attemptId = ref('')
let disposed = false
const connection = computed(() => state.value?.connection)
const connected = computed(() => !!connection.value?.active)
const expired = computed(() => connected.value && new Date(connection.value.expiresAt).getTime() <= Date.now())
const api = (action: string, method: any = 'GET', body?: any, query?: any): Promise<any> => $fetch(`/api/connect/instagram/${action}`, {
  method, body, query, headers: { 'x-company-id': companyId }, credentials: 'include', retry: 0,
})
watch(busy, value => { scope.busy.value = value })
async function run(work: () => Promise<void>) {
  if (busy.value) return
  busy.value = true; error.value = ''; notice.value = ''
  try { await work() } catch (failure: any) { if (!disposed) error.value = failure?.data?.statusMessage || failure?.statusMessage || failure?.message || 'Instagram request failed' }
  finally { busy.value = false }
}
async function refreshStatus() { const result = await api('status'); if (!disposed) state.value = result }
async function connect() {
  const result = await api('start', 'POST', {})
  if (!disposed) await navigateTo(result.url, { external: true })
}
async function loadConversations(more = false) {
  const result = await api('conversations', 'GET', undefined, more && after.value ? { after: after.value } : {})
  if (disposed) return
  conversations.value = more ? [...conversations.value, ...result.data] : result.data
  after.value = result.after
}
async function openInbox() { tab.value = 'Inbox'; if (connected.value && !expired.value) await loadConversations() }
function recipient(item: any) { return item?.participants?.length === 1 ? item.participants[0] : null }
async function loadThread() {
  const person = recipient(selected.value)
  if (!person) throw new Error('This conversation is not available for individual replies')
  const result = await api('messages', 'GET', undefined, { conversationId: selected.value.id, recipientId: person.id })
  if (!disposed) thread.value = result
}
async function selectConversation(item: any) {
  selected.value = item; thread.value = null; text.value = ''; attemptId.value = ''
  await loadThread()
}
async function sendReply() {
  if (!text.value.trim() || attemptId.value || !thread.value?.canReply) return
  attemptId.value = crypto.randomUUID()
  const result = await api('reply', 'POST', { requestId: attemptId.value, conversationId: selected.value.id, recipientId: recipient(selected.value).id, text: text.value })
  if (disposed) return
  notice.value = result.status === 'ACCEPTED' ? 'Instagram accepted your reply.'
    : result.status === 'FAILED' ? 'Instagram rejected this reply. Check the conversation before starting another message.'
    : 'Instagram has not confirmed this reply. Refresh the conversation and check before starting another message.'
  await loadThread()
}
function newReply() { attemptId.value = ''; text.value = ''; notice.value = '' }
async function refreshAuthorization() { await api('refresh', 'POST', {}); await refreshStatus(); notice.value = 'Instagram authorization refreshed.' }
async function subscribeWebhooks() { await api('subscribe', 'POST', {}); await refreshStatus(); notice.value = 'Instagram enabled messaging notifications for this account. Verify the callback and select messages and messaging_seen in Meta.' }
async function disconnect() {
  if (!window.confirm('Disconnect this company’s Instagram account?')) return
  await api('disconnect', 'POST', {}); selected.value = null; thread.value = null; conversations.value = []; text.value = ''; attemptId.value = ''
  await refreshStatus(); tab.value = 'Overview'; notice.value = 'Instagram disconnected.'
}
function date(value: string) { return value ? new Date(value).toLocaleString() : '' }
onMounted(async () => {
  await run(refreshStatus)
  loading.value = false
  const outcome = route.query.instagram
  if (outcome === 'connected') notice.value = 'Instagram connected. Open the inbox to view customer conversations.'
  if (outcome === 'cancelled') notice.value = 'Instagram connection was cancelled. You can try again.'
  if (outcome === 'failed') error.value = 'Instagram could not finish connecting. Check setup and permissions, then try again.'
  if (outcome) {
    const query = { ...route.query }; delete query.instagram
    await navigateTo({ path: '/connect/instagram', query }, { replace: true })
  }
})
onBeforeUnmount(() => { disposed = true; scope.busy.value = false; text.value = '' })
</script>

<template>
  <section class="instagram-workspace max-w-6xl mx-auto space-y-6">
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div class="flex items-center gap-3">
        <span class="rounded-2xl bg-pink-100 text-pink-700 p-3"><UIcon name="i-heroicons-camera" class="h-7 w-7" /></span>
        <div><h1 class="text-xl font-semibold">Instagram</h1><p class="text-sm text-gray-500">Keep your shop’s Instagram conversations together.</p></div>
      </div>
      <UBadge :color="connected && !expired ? 'green' : 'gray'" variant="soft">{{ expired ? 'Authorization expired' : connected ? 'Connected' : 'Not connected' }}</UBadge>
    </header>
    <p v-if="loading" role="status" class="text-sm text-gray-500">Loading Instagram connection…</p>
    <template v-else>
      <p v-if="error" role="alert" class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{{ error }}</p>
      <p v-if="notice" role="status" class="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{{ notice }}</p>
      <div v-if="!state?.configured || !state?.schemaReady" class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p class="font-medium">Instagram setup is in progress</p>
        <p class="mt-1">Your Markit operator needs to finish {{ !state?.configured && !state?.schemaReady ? 'account connection and database setup' : !state?.schemaReady ? 'database setup' : 'account connection setup' }} before you can connect.</p>
      </div>
      <nav class="flex gap-2 border-b border-gray-200 pb-2" aria-label="Instagram sections">
        <UButton v-for="item in ['Overview','Inbox','Settings']" :key="item" :variant="tab === item ? 'soft' : 'ghost'" :disabled="busy" :aria-current="tab === item ? 'page' : undefined" @click="item === 'Inbox' ? run(openInbox) : tab = item">{{ item }}</UButton>
      </nav>
      <section v-if="tab === 'Overview'" class="rounded-2xl border border-gray-200 p-6 space-y-5">
        <div><h2 class="text-lg font-semibold">{{ connected ? `@${connection.username}` : 'Connect your Instagram account' }}</h2>
          <p class="mt-2 max-w-2xl text-sm text-gray-500">Connect a Business or Creator account to read customer DMs and reply from Markit. Each company connects its own account.</p></div>
        <p v-if="connected" class="text-sm text-gray-500">Authorization expires {{ date(connection.expiresAt) }}.</p>
        <div class="flex flex-wrap gap-3">
          <UButton icon="i-heroicons-link" :disabled="busy || !state?.configured || !state?.schemaReady" @click="run(connect)">{{ connected ? 'Reconnect Instagram' : 'Connect Instagram' }}</UButton>
          <UButton v-if="connected" variant="soft" :disabled="busy || expired" @click="run(openInbox)">Open inbox</UButton>
        </div>
        <p class="text-xs text-gray-500">Sign in securely on Instagram and approve access. Markit never receives your Instagram password.</p>
      </section>
      <section v-else-if="tab === 'Inbox'" class="space-y-4">
        <div class="flex items-center justify-between gap-3"><div><h2 class="font-semibold">Customer inbox</h2><p class="text-sm text-gray-500">Refresh to check for new messages. Open a conversation to reply.</p></div><UButton variant="soft" :disabled="busy || !connected || expired" @click="run(async () => { await loadConversations(); if (selected) await loadThread() })">Refresh inbox</UButton></div>
        <p v-if="!connected || expired" class="rounded-xl border border-gray-200 p-8 text-center text-sm text-gray-500">{{ expired ? 'Reconnect Instagram to continue.' : 'Connect Instagram to view customer conversations.' }}</p>
        <div v-else class="instagram-inbox rounded-2xl border border-gray-200 overflow-hidden">
          <aside class="border-b md:border-b-0 md:border-r border-gray-200 p-3 space-y-2" aria-label="Conversations">
            <p v-if="!conversations.length" class="p-4 text-sm text-gray-500">No conversations found. Ask a customer to send your Instagram account a message, then refresh.</p>
            <button v-for="item in conversations" :key="item.id" class="w-full rounded-xl p-3 text-left hover:bg-gray-50" :class="selected?.id === item.id ? 'bg-pink-50' : ''" :disabled="busy" :aria-pressed="selected?.id === item.id" @click="run(() => selectConversation(item))">
              <span class="block font-medium text-sm">{{ recipient(item)?.username ? `@${recipient(item).username}` : 'Instagram conversation' }}</span><span class="text-xs text-gray-500">{{ date(item.updatedAt) }}</span>
            </button>
            <UButton v-if="after" variant="ghost" :disabled="busy" @click="run(() => loadConversations(true))">Load more</UButton>
          </aside>
          <div class="p-4 sm:p-6 min-w-0">
            <p v-if="!selected" class="py-16 text-center text-sm text-gray-500">Choose a customer conversation.</p>
            <template v-else>
              <h3 class="font-semibold">{{ recipient(selected)?.username ? `@${recipient(selected).username}` : 'Customer conversation' }}</h3>
              <div class="my-5 space-y-3 max-h-96 overflow-y-auto" aria-label="Messages" aria-live="polite">
                <p v-if="thread && !thread.data.length" class="text-sm text-gray-500">No recent messages are available.</p>
                <article v-for="message in [...(thread?.data || [])].reverse()" :key="message.id" class="rounded-xl p-3 max-w-[90%]" :class="message.direction === 'outbound' ? 'ml-auto bg-pink-50' : 'bg-gray-100'">
                  <p class="whitespace-pre-wrap break-words text-sm">{{ message.text || 'Attachment or shared content — view in Instagram.' }}</p><time class="block mt-1 text-xs text-gray-500">{{ date(message.createdAt) }}</time>
                </article>
              </div>
              <p class="text-xs text-gray-500 mb-3">{{ thread?.canReply ? 'Reply within 24 hours of the customer’s message.' : 'The reply window is closed or cannot be verified. Ask the customer to message you again.' }}</p>
              <form class="space-y-3" @submit.prevent="run(sendReply)">
                <label class="block text-sm font-medium">Reply<textarea v-model="text" rows="3" maxlength="1000" class="mt-2 block w-full rounded-xl border border-gray-300 bg-transparent p-3 text-sm" :disabled="busy || !thread?.canReply || !!attemptId" placeholder="Write a reply…" /></label>
                <UButton type="submit" :disabled="busy || !thread?.canReply || !text.trim() || !!attemptId">Send reply</UButton>
                <UButton v-if="attemptId" type="button" variant="ghost" :disabled="busy" @click="newReply">Start another message</UButton>
              </form>
            </template>
          </div>
        </div>
      </section>
      <section v-else class="rounded-2xl border border-gray-200 p-6 space-y-5">
        <div><h2 class="font-semibold">Account settings</h2><p class="mt-2 text-sm text-gray-500">{{ connected ? `Connected as @${connection.username}.` : 'No Instagram account connected.' }}</p></div>
        <template v-if="connected">
          <div class="rounded-xl border border-gray-200 p-4 space-y-3">
            <h3 class="font-medium">Messaging notifications</h3>
            <p class="text-sm text-gray-500">{{ state?.webhook?.lastReceivedAt ? `Last notification received ${date(state.webhook.lastReceivedAt)}.` : 'No messaging notifications recorded yet.' }}</p>
            <p class="text-xs text-gray-500">Your Markit operator must verify the webhook in Meta first. Then enable notifications for this Instagram account.</p>
            <div class="flex flex-wrap gap-3"><UButton variant="soft" :disabled="busy || expired || !state?.webhook?.configured" @click="run(subscribeWebhooks)">Enable messaging notifications</UButton><UButton variant="ghost" :disabled="busy" @click="run(refreshStatus)">Refresh notification status</UButton></div>
          </div>
          <dl class="text-sm space-y-2"><div><dt class="text-gray-500">Authorization expires</dt><dd>{{ date(connection.expiresAt) }}</dd></div><div><dt class="text-gray-500">Authorization last updated</dt><dd>{{ date(connection.refreshedAt) }}</dd></div></dl>
          <div class="flex flex-wrap gap-3"><UButton variant="soft" :disabled="busy || expired" @click="run(refreshAuthorization)">Refresh authorization</UButton><UButton variant="soft" color="red" :disabled="busy" @click="run(disconnect)">Disconnect Instagram</UButton></div>
          <p class="text-xs text-gray-500">Authorization can be refreshed after 24 hours. If it expires, reconnect your account. Disconnecting removes Markit’s saved credential; you can also remove access in Instagram’s website permissions.</p>
        </template>
      </section>
    </template>
  </section>
</template>

<style scoped>
.instagram-inbox { display: grid; grid-template-columns: 1fr; min-height: 26rem; }
@media (min-width: 768px) { .instagram-inbox { grid-template-columns: minmax(14rem, 30%) minmax(0, 1fr); } }
</style>
