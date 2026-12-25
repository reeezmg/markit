<script setup lang="ts">
import { ArrowLeft, ArrowRight, ArrowUp, Check, ChevronRight, Pencil, Plus, X } from 'lucide-vue-next'
import { computed, nextTick, reactive, ref } from 'vue'
import MarkitBotAvatar from './MarkitBotAvatar.vue'

const roles = {
  assistant: {
    label: 'Store assistant', name: 'Pip', color: '#bc956a',
    detail: 'A generalist for the day-to-day questions in your store.',
    greeting: 'I’m your store assistant. I can help you plan the day and think through what needs attention.',
    prompts: ['Plan my day', 'Summarize what needs attention', 'Draft a store update'],
  },
  designer: {
    label: 'Storefront designer', name: 'Pixel', color: '#81a5bd',
    detail: 'A creative partner for storefront pages, themes and content.',
    greeting: 'I’m your storefront designer. We can sketch out a new page, refresh your homepage or try a different look.',
    prompts: ['Refresh my homepage', 'Plan a new collection page', 'Explore a new color palette'],
  },
  inventory: {
    label: 'Inventory helper', name: 'Sprout', color: '#83ad9b',
    detail: 'A stockroom companion for stock checks and reorder planning.',
    greeting: 'I’m your inventory helper. I can help you organize stock checks and plan what to reorder.',
    prompts: ['Plan a stock check', 'Make a reorder checklist', 'Review slow-moving products'],
  },
} as const

type Role = keyof typeof roles
type Eyes = 'dot' | 'bar' | 'dash'
type Face = 'visor' | 'capsule' | 'bevel'
interface Profile {
  role: Role
  name: string
  purpose: string
  color: string
  eyes: Eyes
  face: Face
}
interface Bot extends Profile {
  id: number
  messages: string[]
  pendingMessage: string
}

const starterRoles: Role[] = ['assistant', 'designer', 'inventory']
const shellColors = [
  { name: 'Kraft', value: roles.assistant.color }, { name: 'Slate blue', value: roles.designer.color },
  { name: 'Sage', value: roles.inventory.color }, { name: 'Clay', value: '#bf917d' },
  { name: 'Rose', value: '#b8899b' }, { name: 'Sand', value: '#c5aa82' },
]
const eyeStyles = [
  { name: 'Dot', value: 'dot' }, { name: 'Bar', value: 'bar' }, { name: 'Dash', value: 'dash' },
] as const
const faceStyles = [
  { name: 'Visor', value: 'visor' }, { name: 'Capsule', value: 'capsule' }, { name: 'Bevel', value: 'bevel' },
] as const

function defaultProfile(role: Role): Profile {
  const { name, color } = roles[role]
  return {
    role, name, color, purpose: '',
    eyes: role === 'designer' ? 'bar' : role === 'inventory' ? 'dash' : 'dot',
    face: role === 'inventory' ? 'bevel' : 'visor',
  }
}

const bots = ref<Bot[]>(starterRoles.map((role, id) => ({
  ...defaultProfile(role), id, messages: [], pendingMessage: '',
})))
const activeId = ref(0)
const active = computed(() => bots.value.find(bot => bot.id === activeId.value)!)
const activeRole = computed(() => roles[active.value.role])
const showRoster = ref(true)
const thread = ref<HTMLElement>()
const composerInput = ref<HTMLInputElement>()
const mobileBack = ref<HTMLButtonElement>()
const rosterTitle = ref<HTMLElement>()
const conversationTitle = ref<HTMLElement>()
const dialog = ref<HTMLDialogElement>()
const dialogHeading = ref<HTMLElement>()
const step = ref<'role' | 'profile'>('role')
const chosenRole = ref<Role | null>(null)
const editing = ref(false)
const resumeDraft = ref(false)
const draft = reactive(defaultProfile('assistant'))
const previewAngle = ref(-28)

async function selectBot(id: number, created = false) {
  activeId.value = id
  showRoster.value = false
  await nextTick()
  if (thread.value) thread.value.scrollTop = active.value.messages.length ? thread.value.scrollHeight : 0
  if (created || mobileBack.value?.offsetWidth) conversationTitle.value?.focus({ preventScroll: true })
}

async function returnToRoster() {
  showRoster.value = true
  await nextTick()
  rosterTitle.value?.focus()
}

function usePrompt(prompt: string) {
  active.value.pendingMessage = prompt
  composerInput.value?.focus()
}

async function send() {
  const message = active.value.pendingMessage.trim()
  if (!message) return
  active.value.messages.push(message)
  active.value.pendingMessage = ''
  composerInput.value?.focus({ preventScroll: true })
  await nextTick()
  if (thread.value) thread.value.scrollTop = thread.value.scrollHeight
}

async function openCreator(event: MouseEvent) {
  editing.value = false
  chosenRole.value = null
  resumeDraft.value = false
  step.value = 'role'
  const trigger = event.currentTarget as HTMLButtonElement
  trigger.focus({ preventScroll: true })
  dialog.value?.showModal()
  await nextTick()
  dialogHeading.value?.focus()
}

async function openEditor(event: MouseEvent) {
  const { role, name, purpose, color, eyes, face } = active.value
  Object.assign(draft, { role, name, purpose, color, eyes, face })
  previewAngle.value = -28
  editing.value = true
  step.value = 'profile'
  const trigger = event.currentTarget as HTMLButtonElement
  trigger.focus({ preventScroll: true })
  dialog.value?.showModal()
  await nextTick()
  dialogHeading.value?.focus({ preventScroll: true })
}

async function customize() {
  if (!chosenRole.value) return
  if (chosenRole.value !== draft.role || !resumeDraft.value) {
    Object.assign(draft, defaultProfile(chosenRole.value))
  }
  resumeDraft.value = false
  previewAngle.value = -28
  step.value = 'profile'
  await nextTick()
  dialogHeading.value?.focus({ preventScroll: true })
}

async function back() {
  resumeDraft.value = true
  step.value = 'role'
  await nextTick()
  dialogHeading.value?.focus()
}

function saveProfile() {
  const name = draft.name.trim()
  if (!name) return
  const profile = { ...draft, name, purpose: draft.purpose.trim() }
  if (editing.value) {
    Object.assign(active.value, profile)
  } else {
    const id = bots.value.length
    bots.value.push({ ...profile, id, messages: [], pendingMessage: '' })
    selectBot(id, true)
  }
  dialog.value?.close()
}
</script>

<template>
  <div class="bots-workspace" :class="{ 'view-roster': showRoster }">
    <aside class="bot-roster" aria-label="Bot profiles">
      <header class="roster-header">
        <h1 ref="rosterTitle" tabindex="-1">Markit Bots</h1>
        <button type="button" class="new-bot" @click="openCreator"><Plus :size="17" /> New bot</button>
      </header>

      <div class="roster-list">
        <button
          v-for="bot in bots" :key="bot.id" type="button" class="bot-row"
          :class="{ selected: bot.id === activeId }" :aria-pressed="bot.id === activeId"
          @click="selectBot(bot.id)"
        >
          <span class="bot-tile" :style="{ '--bot-color': bot.color }">
            <MarkitBotAvatar :color="bot.color" :eyes="bot.eyes" :face="bot.face" />
          </span>
          <span class="bot-label"><strong>{{ bot.name }}</strong><small>{{ roles[bot.role].label }}</small></span>
          <ChevronRight :size="15" class="row-arrow" />
        </button>
      </div>
    </aside>

    <section class="bot-conversation" aria-label="Conversation preview">
      <header class="conversation-header">
        <button ref="mobileBack" type="button" class="icon-button mobile-back" aria-label="Back to bots" @click="returnToRoster"><ArrowLeft :size="19" /></button>
        <span class="bot-tile header-tile" :style="{ '--bot-color': active.color }">
          <MarkitBotAvatar :color="active.color" :eyes="active.eyes" :face="active.face" />
        </span>
        <div class="conversation-title">
          <h2 ref="conversationTitle" tabindex="-1">{{ active.name }}</h2>
          <p>{{ activeRole.label }}</p>
        </div>
        <button type="button" class="icon-button profile-button" aria-label="Edit bot profile" title="Edit bot profile" @click="openEditor"><Pencil :size="16" /> <span>Edit profile</span></button>
      </header>

      <div ref="thread" class="thread">
        <div class="thread-inner">
          <p class="thread-label">Conversation preview</p>
          <div class="bot-message">
            <MarkitBotAvatar :color="active.color" :eyes="active.eyes" :face="active.face" />
            <div>
              <p class="message-author">{{ active.name }}</p>
              <div class="bubble">
                <p>Hi, I’m {{ active.name }}!</p>
                <p>{{ active.purpose || activeRole.greeting }}</p>
              </div>
              <div v-if="!active.messages.length" class="prompt-list">
                <button v-for="prompt in activeRole.prompts" :key="prompt" type="button"
                  :disabled="!!active.pendingMessage.trim()" @click="usePrompt(prompt)">
                  {{ prompt }} <ArrowRight :size="13" />
                </button>
              </div>
            </div>
          </div>
          <div class="messages" role="log" aria-label="Preview messages">
            <p v-for="(message, index) in active.messages" :key="index" class="outgoing">{{ message }}</p>
          </div>
        </div>
      </div>

      <div class="composer-area">
        <form class="composer" @submit.prevent="send">
          <input ref="composerInput" v-model="active.pendingMessage" aria-label="Message" aria-describedby="bot-preview-note" :placeholder="`Message ${active.name}…`" maxlength="2000">
          <button class="send-button" aria-label="Send preview message" :disabled="!active.pendingMessage.trim()"><ArrowUp :size="19" /></button>
        </form>
        <p id="bot-preview-note">Preview messages appear here. Bot replies are disabled.</p>
      </div>
    </section>

    <dialog ref="dialog" class="bot-dialog" aria-labelledby="bot-dialog-title">
      <form class="dialog-grid" @submit.prevent="step === 'role' ? customize() : saveProfile()">
        <header class="dialog-header">
          <h2 id="bot-dialog-title" ref="dialogHeading" tabindex="-1">{{ step === 'role' ? 'Choose a bot role' : editing ? 'Edit bot profile' : 'Customize your bot' }}</h2>
          <button type="button" class="icon-button" aria-label="Close dialog" @click="dialog?.close()"><X :size="19" /></button>
        </header>
        <div class="preview-panel">
          <template v-if="step === 'role'">
            <div class="avatar-team">
              <span v-for="role in starterRoles" :key="role" :class="role">
                <MarkitBotAvatar :color="roles[role].color" :eyes="defaultProfile(role).eyes" :face="defaultProfile(role).face" />
              </span>
            </div>
            <h2>Build your bot team</h2>
            <p>Give each bot a job and a look of its own.</p>
          </template>
          <template v-else>
            <div class="profile-preview" :style="{ '--preview-color': draft.color }">
              <MarkitBotAvatar :color="draft.color" :eyes="draft.eyes" :face="draft.face" :angle="previewAngle" />
            </div>
            <h2>{{ draft.name.trim() || 'Your bot' }}</h2>
            <p>{{ roles[draft.role].label }}</p>
            <label class="rotate-control">
              Rotate preview
              <input v-model.number="previewAngle" type="range" min="-180" max="180">
            </label>
          </template>
        </div>

        <div v-if="step === 'role'" class="dialog-content role-list">
          <label v-for="(role, key) in roles" :key="key" class="role-option" :class="{ chosen: chosenRole === key }">
            <span class="bot-tile" :style="{ '--bot-color': role.color }">
              <MarkitBotAvatar :color="role.color" :eyes="defaultProfile(key).eyes" :face="defaultProfile(key).face" />
            </span>
            <span><strong>{{ role.label }}</strong><small>{{ role.detail }}</small></span>
            <input v-model="chosenRole" type="radio" name="bot-role" :value="key">
          </label>
        </div>
        <div v-else class="dialog-content profile-fields">
          <label>Bot name <input v-model="draft.name" maxlength="32" required placeholder="Give your bot a name"></label>
          <label>Purpose <span class="optional">(optional)</span><input v-model="draft.purpose" maxlength="140" placeholder="e.g. Plan weekly stock checks"></label>
          <fieldset>
            <legend>Shell color</legend>
            <div class="swatches">
              <button v-for="color in shellColors" :key="color.value" type="button" class="swatch"
                :aria-label="color.name" :title="color.name" :aria-pressed="draft.color === color.value"
                :style="{ '--swatch': color.value }" @click="draft.color = color.value">
                <Check v-if="draft.color === color.value" :size="16" aria-hidden="true" />
              </button>
            </div>
          </fieldset>
          <fieldset>
            <legend>Eyes</legend>
            <div class="style-choices">
              <button v-for="option in eyeStyles" :key="option.value" type="button" :aria-pressed="draft.eyes === option.value" @click="draft.eyes = option.value">
                <MarkitBotAvatar :color="draft.color" :eyes="option.value" :face="draft.face" />{{ option.name }}
              </button>
            </div>
          </fieldset>
          <fieldset>
            <legend>Face</legend>
            <div class="style-choices">
              <button v-for="option in faceStyles" :key="option.value" type="button" :aria-pressed="draft.face === option.value" @click="draft.face = option.value">
                <MarkitBotAvatar :color="draft.color" :eyes="draft.eyes" :face="option.value" />{{ option.name }}
              </button>
            </div>
          </fieldset>
        </div>

        <footer class="dialog-footer">
          <button v-if="step === 'profile' && !editing" type="button" class="secondary-button" @click="back"><ArrowLeft :size="16" /> Back</button>
          <button v-else type="button" class="secondary-button" @click="dialog?.close()">Cancel</button>
          <button class="primary-button" :disabled="step === 'role' ? !chosenRole : !draft.name.trim()">
            {{ step === 'role' ? 'Continue' : editing ? 'Save profile' : 'Create bot' }}
            <ArrowRight v-if="step === 'role'" :size="16" />
          </button>
        </footer>
      </form>
    </dialog>
  </div>
</template>

<style scoped>
.bots-workspace {
  --ink: #241b37;
  --muted: #6e657e;
  --line: #e8e1f0;
  --surface: #fff;
  --sidebar: #fbf9fd;
  --canvas: #fcfbfe;
  --tint: #f0e9fd;
  --accent: #6743bc;
  --accent-ink: #6037aa;
  --button-ink: #fff;
  --message: #f2edf8;
  container-type: inline-size;
  display: grid;
  grid-template-columns: 256px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  flex: 1;
  min-width: 0;
  min-height: 0;
  color: var(--ink);
  background: var(--canvas);
  font-size: 14px;
}
:global(.dark) .bots-workspace {
  color-scheme: dark;
  --ink: #f3ecff;
  --muted: #b8acc9;
  --line: #3c324b;
  --surface: #241d30;
  --sidebar: #211a2b;
  --canvas: #1d1725;
  --tint: #38294e;
  --accent: #9d7ce9;
  --accent-ink: #cfb9ff;
  --button-ink: #160f23;
  --message: #30263e;
}
.bots-workspace :is(button, input):focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.bot-roster { display: flex; flex-direction: column; min-height: 0; padding: 20px 12px 14px; background: var(--sidebar); border-right: 1px solid var(--line); }
.roster-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 4px; margin-bottom: 14px; }
.roster-header h1 { margin: 0; font-size: 21px; font-weight: 750; letter-spacing: -.045em; }
.conversation-title p { margin: 2px 0 0; font-size: 12px; color: var(--muted); }
.icon-button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; flex: none; min-width: 44px; min-height: 44px; border: 1px solid var(--line); border-radius: 11px; background: var(--surface); color: var(--ink); }
.icon-button:hover { background: var(--tint); }
.roster-list { display: grid; align-content: start; gap: 5px; overflow: auto; padding: 4px; }
.bot-row { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 8px; border: 1px solid transparent; border-radius: 13px; text-align: left; }
.bot-row:hover { background: var(--surface); }
.bot-row.selected { border-color: var(--line); background: var(--tint); }
.bot-tile { display: grid; place-items: center; flex: none; width: 43px; height: 43px; font-size: 34px; border-radius: 13px; background: color-mix(in srgb, var(--bot-color) 27%, var(--surface)); }
.bot-label { display: grid; flex: 1; min-width: 0; }
.bot-label strong, .bot-label small, .conversation-title h2 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bot-label strong { font-weight: 670; }
.bot-label small { font-size: 11px; color: var(--muted); }
.row-arrow { flex: none; color: var(--accent-ink); visibility: hidden; }
.selected .row-arrow, .bot-row:hover .row-arrow { visibility: visible; }
.new-bot { display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 5px; min-height: 44px; padding: 0 9px; border: 1px solid var(--line); border-radius: 11px; background: var(--tint); color: var(--accent-ink); font-size: 12px; font-weight: 700; }
.new-bot:hover { border-color: var(--accent); }
.bot-conversation { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.conversation-header { display: flex; align-items: center; gap: 11px; min-height: 71px; padding: 12px clamp(14px, 3vw, 34px); border-bottom: 1px solid var(--line); background: var(--surface); }
.header-tile { width: 39px; height: 39px; font-size: 31px; }
.conversation-title { min-width: 0; }
.conversation-title h2 { margin: 0; font-size: 16px; font-weight: 720; letter-spacing: -.02em; }
.profile-button { margin-left: auto; padding-inline: 10px; font-size: 12px; font-weight: 650; }
.mobile-back { display: none; }
.thread { flex: 1; overflow: auto; min-height: 0; }
.thread-inner { max-width: 820px; margin-inline: auto; padding: 25px clamp(14px, 4vw, 38px); }
.thread-label { display: flex; align-items: center; gap: 13px; margin: 0 0 31px; color: var(--muted); font-size: 11px; white-space: nowrap; }
.thread-label::before, .thread-label::after { content: ''; flex: 1; height: 1px; background: var(--line); }
.bot-message { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 9px; }
.bot-message > .mascot { font-size: 41px; }
.message-author { margin: 1px 0 7px; font-size: 12px; font-weight: 700; overflow-wrap: anywhere; }
.bubble { width: fit-content; max-width: 475px; padding: 13px 16px; border-radius: 4px 17px 17px 17px; background: var(--message); line-height: 1.52; overflow-wrap: anywhere; }
.bubble p { margin: 0; }
.bubble p + p { margin-top: 5px; }
.prompt-list { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 13px; }
.prompt-list button { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--line); border-radius: 20px; padding: 6px 10px; background: var(--surface); color: var(--accent-ink); font-size: 12px; text-align: left; }
.prompt-list button:hover:not(:disabled) { background: var(--tint); }
.prompt-list button:disabled { color: var(--muted); cursor: default; }
.prompt-list svg { flex: none; }
.messages { display: grid; justify-items: end; gap: 10px; margin-top: 20px; }
.outgoing { max-width: 84%; margin: 0; padding: 10px 14px; border-radius: 16px 4px 16px 16px; background: var(--accent); color: var(--button-ink); overflow-wrap: anywhere; white-space: pre-wrap; }
.composer-area { width: 100%; max-width: 820px; margin-inline: auto; padding: 8px clamp(14px, 4vw, 38px) 15px; }
.composer-area > p { margin: 8px 0 0; text-align: center; color: var(--muted); font-size: 11px; }
.composer { display: flex; align-items: center; gap: 8px; padding: 8px; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); box-shadow: 0 7px 24px #2b15400b; }
.composer:focus-within { border-color: var(--accent); box-shadow: 0 0 0 2px var(--tint); }
.bots-workspace .composer input { flex: 1; min-width: 0; padding: 6px 8px; border: 0; outline: none; box-shadow: none; background: transparent; color: var(--ink); }
.composer input::placeholder, .profile-fields input::placeholder { color: var(--muted); }
.send-button { display: grid; place-items: center; flex: none; width: 44px; height: 44px; border-radius: 10px; background: var(--accent); color: var(--button-ink); }
.send-button:disabled { background: var(--tint); color: var(--muted); cursor: default; }
.bot-dialog { position: fixed; inset: 0; margin: auto; width: min(880px, calc(100% - 28px)); max-width: none; max-height: calc(100dvh - 28px); padding: 0; overflow: hidden; border: 1px solid var(--line); border-radius: 20px; background: var(--surface); color: var(--ink); box-shadow: 0 30px 100px #190f3a45; }
.bot-dialog::backdrop { background: #24153565; backdrop-filter: blur(3px); }
.dialog-grid {
  display: grid;
  grid-template-areas: "preview heading" "preview fields" "preview actions";
  grid-template-columns: .93fr 1.07fr;
  grid-template-rows: auto minmax(0, 1fr) auto;
  height: min(574px, calc(100dvh - 30px));
}
.preview-panel { grid-area: preview; display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; padding: 16px 12px; text-align: center; background: radial-gradient(ellipse at 50% 38%, var(--surface), var(--tint) 75%); }
.preview-panel h2 { max-width: 100%; margin: 12px 0 0; font-size: 23px; font-weight: 750; letter-spacing: -.04em; overflow-wrap: anywhere; }
.preview-panel p { margin: 4px 0 0; color: var(--muted); font-size: 13px; }
.avatar-team { display: grid; grid-template-columns: 1fr 1fr; justify-items: center; align-items: center; width: min(220px, 92%); font-size: clamp(57px, 16dvh, 102px); line-height: 0; }
.avatar-team .assistant { grid-column: 1 / -1; z-index: 1; margin-bottom: -.27em; font-size: 1.18em; }
.avatar-team .designer { transform: rotate(-12deg); }
.avatar-team .inventory { transform: rotate(11deg); }
.profile-preview { display: grid; place-items: center; width: min(235px, 90%, 52dvh); aspect-ratio: 1; border-radius: 50%; font-size: min(180px, 20vw, 42dvh); background: radial-gradient(circle, color-mix(in srgb, var(--preview-color) 42%, transparent), transparent 70%); }
.rotate-control { display: flex; align-items: center; gap: 8px; margin-top: 13px; color: var(--muted); font-size: 12px; white-space: nowrap; }
.rotate-control input { width: 108px; min-height: 28px; accent-color: var(--accent); }
.dialog-header { grid-area: heading; }
.dialog-footer { grid-area: actions; }
.dialog-header, .dialog-footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 20px; }
.dialog-header h2 { margin: 0; font-size: 17px; font-weight: 730; letter-spacing: -.025em; }
.dialog-header h2:focus { outline: none; }
.dialog-content { grid-area: fields; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 5px 20px 16px; }
.role-list { display: flex; flex-direction: column; gap: 9px; }
.role-option { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 11px; padding: 13px 11px; cursor: pointer; border: 1px solid var(--line); border-radius: 13px; }
.role-option:hover, .role-option.chosen { background: var(--tint); }
.role-option.chosen { border-color: var(--accent); }
.role-option strong, .role-option small { display: block; }
.role-option small { margin-top: 3px; color: var(--muted); line-height: 1.35; }
.role-option input { width: 16px; height: 16px; accent-color: var(--accent); }
.profile-fields { display: flex; flex-direction: column; gap: 13px; }
.profile-fields label, .profile-fields legend { display: block; margin: 0; font-weight: 650; font-size: 13px; }
.profile-fields input { display: block; width: 100%; margin-top: 5px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 9px; color: var(--ink); background: var(--surface); font-weight: 400; }
.optional { color: var(--muted); font-weight: 400; }
.profile-fields fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
.swatches, .style-choices { margin-top: 5px; display: flex; gap: 7px; }
.swatches { flex-wrap: wrap; }
.swatch { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 9px; background: var(--swatch); color: #241b37; border: 2px solid var(--surface); box-shadow: 0 0 0 1px var(--line); }
.swatch[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--accent); }
.style-choices button { display: grid; flex: 1; place-items: center; gap: 3px; min-width: 0; padding: 4px; border: 1px solid var(--line); border-radius: 9px; font-size: 11px; }
.style-choices .mascot { font-size: 29px; }
.style-choices button:hover, .style-choices button[aria-pressed="true"] { background: var(--tint); border-color: var(--accent); }
.dialog-footer { border-top: 1px solid var(--line); }
.primary-button, .secondary-button { display: inline-flex; align-items: center; gap: 7px; min-height: 44px; padding: 8px 13px; border-radius: 10px; font-weight: 650; }
.primary-button { background: var(--accent); color: var(--button-ink); }
.primary-button:disabled { background: var(--tint); color: var(--muted); cursor: default; }
.secondary-button { background: var(--tint); }
@container (max-width: 620px) {
  .roster-header { padding-inline: 2px; }
  .bot-roster, .bot-conversation { grid-column: 1 / -1; }
  .bot-roster { display: none; border-right: 0; }
  .view-roster .bot-roster { display: flex; }
  .view-roster .bot-conversation { display: none; }
  .mobile-back { display: inline-flex; }
  .profile-button span { display: none; }
  .composer input { font-size: 16px; }
  .prompt-list button { min-height: 38px; }
}
@media (max-width: 650px) {
  .dialog-grid {
    grid-template-areas: "heading" "preview" "fields" "actions";
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    height: min(700px, calc(100dvh - 30px));
  }
  .preview-panel { display: grid; grid-template-columns: auto minmax(0, 1fr); align-content: center; column-gap: 12px; padding: 6px 14px; text-align: left; }
  .preview-panel :is(h2, p, .rotate-control) { grid-column: 2; }
  .preview-panel h2 { align-self: end; margin: 0; font-size: 17px; }
  .preview-panel p { align-self: start; margin-top: 1px; font-size: 12px; }
  .profile-preview, .avatar-team { grid-column: 1; width: 68px; }
  .profile-preview { grid-row: 1 / span 3; font-size: 64px; }
  .avatar-team { grid-row: 1 / span 2; font-size: 31px; }
  .rotate-control { margin-top: 0; }
  .rotate-control input { flex: 1; min-width: 0; max-width: 108px; }
  .dialog-header, .dialog-footer { padding: 10px 14px; }
  .dialog-content { padding: 13px 14px 16px; }
  .profile-fields input { font-size: 16px; }
}
</style>
