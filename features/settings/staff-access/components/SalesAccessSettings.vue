<script setup lang="ts">
import {
  normalizeSalesAccess, salesActions, salesProfiles, staffAccessCatalog,
  type ErpAccessProfile, type SalesAccess, type SalesAction, type StaffAccessApp,
} from '~/apps/erp/features/erp/shared/utils/sales-access'

type Member = { id: string; name: string | null; code: number; role: string; access: SalesAccess | null; defaults: SalesAccess; profileId: string | null }
type Profile = ErpAccessProfile & { id: string }
type Settings = { revision: string | null; staff: Member[]; profiles: Profile[] }
type Change = { userId: string; access: SalesAccess | null } | { userId: string; profileId: string }
  | { operation: 'saveProfile'; profileId?: string; name: string; access: SalesAccess }
  | { operation: 'deleteProfile'; profileId: string }

type AccessApp = 'erp' | StaffAccessApp
type PermissionMode = 'role' | 'custom'

const permissionModes = [
  { value: 'role', label: 'Use role defaults' },
  { value: 'custom', label: 'Custom permissions' },
]

const props = defineProps<{ companyId: string }>()
const headers = { 'x-company-id': props.companyId }
const toast = useToast()
const request = useRequestFetch()
const { data, pending, error, refresh } = await useAsyncData(
  `erp-sales-access-admin:${props.companyId}`,
  () => request<Settings>('/api/erp-sales-access', { headers, query: { manage: '1' } }),
)
const mode = ref<'staff' | 'profile'>('staff')
const staffId = ref('')
const profileId = ref('')
const linkedProfileId = ref('')
const member = computed(() => data.value?.staff.find(item => item.id === staffId.value))
const profile = computed(() => data.value?.profiles.find(item => item.id === profileId.value))
const linkedProfile = computed(() => data.value?.profiles.find(item => item.id === linkedProfileId.value))
const initialAccess = computed<SalesAccess>(() => {
  const saved = mode.value === 'profile' ? profile.value?.access : member.value?.access
  const defaults = mode.value === 'staff' ? member.value?.defaults : undefined
  return normalizeSalesAccess(saved ?? { sales: 'none', actions: [], ...defaults, inheritErp: true })
})
const draft = ref<SalesAccess>(initialAccess.value)
const name = ref('')
const saving = ref(false)
const failure = ref('')
const confirmDelete = ref(false)
const visibility = [
  { value: 'none', label: 'No sales history' },
  { value: 'own', label: 'Own bills' },
  { value: 'branch', label: 'All bills in this branch' },
]
const profileOptions = computed(() => (data.value?.profiles ?? []).map(item => ({ value: item.id, label: item.name })))
const presets = Object.keys(salesProfiles).map(name => ({ value: name, label: name }))
const assignmentSource = computed(() => linkedProfile.value?.access ?? draft.value)
const editorDisabled = computed(() => saving.value || Boolean(linkedProfileId.value))
function permissionMode(app: AccessApp): PermissionMode {
  const { inheritErp, apps } = assignmentSource.value
  return (app === 'erp' ? !inheritErp : apps?.includes(app)) ? 'custom' : 'role'
}
const customApps = computed(() => staffAccessCatalog.filter(app => permissionMode(app.id) === 'custom'))
const assignedStaff = computed(() => data.value?.staff.filter(item => item.profileId === profileId.value).length ?? 0)
const cleanName = computed(() => name.value.trim())
const dirty = computed(() => {
  if (mode.value === 'profile') {
    return !!cleanName.value && (!profile.value || cleanName.value !== profile.value.name ||
      JSON.stringify(draft.value) !== JSON.stringify(initialAccess.value))
  }
  if (!member.value) return false
  if (linkedProfileId.value) return member.value.profileId !== linkedProfileId.value
  return !!member.value.profileId || JSON.stringify(draft.value) !== JSON.stringify(initialAccess.value)
})

watch([mode, member, profile], () => {
  draft.value = normalizeSalesAccess(initialAccess.value)
  name.value = profile.value?.name ?? ''
  linkedProfileId.value = mode.value === 'staff' ? member.value?.profileId ?? '' : ''
  confirmDelete.value = false
  failure.value = ''
}, { immediate: true })

function chooseAssignment(id: string) {
  if (!id && linkedProfile.value) draft.value = normalizeSalesAccess(linkedProfile.value.access)
  linkedProfileId.value = id
}

function applyPreset(preset: string) {
  if (salesProfiles[preset]) draft.value = normalizeSalesAccess(salesProfiles[preset])
}

function toggleAction(action: SalesAction, enabled: boolean) {
  const actions = new Set(draft.value.actions)
  if (enabled) actions.add(action)
  else actions.delete(action)
  draft.value = normalizeSalesAccess({ ...draft.value, actions: [...actions] })
}

function setPermissionMode(app: AccessApp, value: PermissionMode) {
  if (app === 'erp') {
    draft.value = normalizeSalesAccess({ ...draft.value, inheritErp: value === 'role' })
    return
  }
  const apps = new Set(draft.value.apps ?? [])
  if (value === 'custom') apps.add(app)
  else apps.delete(app)
  draft.value = normalizeSalesAccess({ ...draft.value, apps: [...apps] })
}

async function save(change: Change) {
  if (!data.value || saving.value) return
  failure.value = ''
  saving.value = true
  try {
    const result = await request<{ profileId: string | null }>('/api/erp-sales-access', {
      method: 'PUT', headers, body: { ...change, revision: data.value.revision },
    })
    if ('operation' in change) profileId.value = change.operation === 'saveProfile' ? result.profileId ?? '' : ''
    await refresh()
    await refreshNuxtData('sidebar-erp-access')
    toast.add({ title: 'Staff access saved', color: 'green' })
  } catch (cause: any) {
    failure.value = cause.data?.statusMessage || 'Could not save staff access.'
  } finally {
    saving.value = false
  }
}

function submit() {
  if (!dirty.value) return
  if (mode.value === 'profile') {
    return save({ operation: 'saveProfile', profileId: profile.value?.id, name: cleanName.value, access: draft.value })
  }
  if (member.value) return save(linkedProfileId.value
    ? { userId: member.value.id, profileId: linkedProfileId.value }
    : { userId: member.value.id, access: draft.value })
}
</script>

<template>
  <UCard class="max-w-3xl">
    <template #header>
      <h2 class="font-semibold">Staff access</h2>
      <p class="mt-1 text-sm text-gray-500">Manage staff grants and reusable profiles for this branch.</p>
    </template>
    <p v-if="pending && !data" class="text-sm text-gray-500">Loading staff access…</p>
    <div v-else-if="error" class="space-y-3">
      <UAlert color="red" title="Could not load staff access" :description="error.statusMessage || error.message" />
      <UButton color="gray" label="Retry" @click="refresh()" />
    </div>
    <div v-else-if="data" class="space-y-5">
      <div class="flex gap-2">
        <UButton label="Staff assignments" :variant="mode === 'staff' ? 'solid' : 'outline'"
          :aria-pressed="mode === 'staff'" :disabled="saving" @click="mode = 'staff'" />
        <UButton label="Profiles" :variant="mode === 'profile' ? 'solid' : 'outline'"
          :aria-pressed="mode === 'profile'" :disabled="saving" @click="mode = 'profile'" />
      </div>
      <UFormGroup v-if="mode === 'staff'" label="Staff member">
        <USelect v-model="staffId" :disabled="saving" :options="[
          { value: '', label: data.staff.length ? 'Select staff' : 'No active non-admin staff' },
          ...data.staff.map(item => ({ value: item.id, label: `${item.name || 'Staff'} · ${item.code} · ${item.role}` })),
        ]" />
      </UFormGroup>
      <UFormGroup v-else label="Profile">
        <USelect v-model="profileId" :disabled="saving" :options="[{ value: '', label: 'New profile' }, ...profileOptions]" />
      </UFormGroup>

      <form v-if="mode === 'profile' || member" class="space-y-4" @submit.prevent="submit">
        <UFormGroup v-if="mode === 'profile'" label="Profile name">
          <UInput v-model="name" :disabled="saving" maxlength="80" required />
          <p v-if="profile && assignedStaff" class="mt-1 text-sm text-gray-500">Saving updates access for {{ assignedStaff }} assigned staff.</p>
        </UFormGroup>
        <UFormGroup v-else label="Permission profile">
          <USelect :model-value="linkedProfileId" :options="[
            { value: '', label: 'Individual access' },
            ...profileOptions,
          ]" :disabled="saving" @update:model-value="chooseAssignment" />
          <p v-if="linkedProfile" class="mt-1 text-sm text-gray-500">Permissions follow the selected profile.</p>
        </UFormGroup>

        <UFormGroup v-if="!linkedProfileId" label="Start from a preset">
          <USelect :model-value="''" :disabled="saving" :options="[{ value: '', label: 'Choose a preset' }, ...presets]"
            @update:model-value="applyPreset" />
        </UFormGroup>
        <fieldset class="space-y-3" :disabled="editorDisabled">
          <legend class="text-sm font-medium">App access</legend>
          <div class="grid gap-3 sm:grid-cols-2">
            <UFormGroup v-for="app in staffAccessCatalog" :key="app.id" :label="app.label">
              <USelect :model-value="permissionMode(app.id)" :options="permissionModes" :disabled="editorDisabled"
                @update:model-value="setPermissionMode(app.id, $event)" />
            </UFormGroup>
          </div>
        </fieldset>
        <section v-for="app in customApps" :key="app.id" class="space-y-3">
          <h3 class="text-sm font-medium">{{ app.label }} permissions</h3>
          <UFormGroup v-if="app.id === 'erp'" label="Sales history">
            <USelect :model-value="assignmentSource.sales" :options="visibility" :disabled="editorDisabled"
              @update:model-value="draft.sales = $event" />
          </UFormGroup>
          <details v-for="(actions, label) in app.groups" :key="label"
            class="rounded-md border border-gray-200 p-3 dark:border-gray-700">
            <summary class="cursor-pointer text-sm font-medium">
              {{ label }}
              <span class="ml-1 font-normal text-gray-500">
                {{ actions.filter(action => assignmentSource.actions.includes(action)).length }} / {{ actions.length }}
              </span>
            </summary>
            <fieldset class="mt-3 grid gap-3 sm:grid-cols-2" :aria-label="label" :disabled="editorDisabled">
              <UCheckbox v-for="action in actions" :key="action" :label="salesActions[action]"
                :model-value="assignmentSource.actions.includes(action)" @update:model-value="toggleAction(action, $event === true)" />
            </fieldset>
          </details>
        </section>
        <div v-if="failure" class="space-y-2">
          <UAlert color="red" title="Staff access could not be saved" :description="failure" />
          <UButton color="gray" label="Reload settings" @click="refresh()" />
        </div>
        <div class="flex flex-wrap gap-2">
          <UButton type="submit" :label="mode === 'profile' ? 'Save profile' : 'Save assignment'" :loading="saving" :disabled="!dirty" />
          <UButton v-if="mode === 'staff' && member?.access" color="gray" label="Reset all apps to role defaults"
            :disabled="saving" @click="save({ userId: member.id, access: null })" />
          <UButton v-if="mode === 'profile' && profile && !assignedStaff" color="red" variant="outline" label="Delete profile"
            :disabled="saving" @click="confirmDelete = true" />
        </div>
        <div v-if="confirmDelete && profile" class="flex flex-wrap items-center gap-2 rounded-md border p-3">
          <span class="text-sm">Delete {{ profile.name }}?</span>
          <UButton color="red" label="Delete" :loading="saving" @click="save({ operation: 'deleteProfile', profileId: profile.id })" />
          <UButton color="gray" label="Cancel" :disabled="saving" @click="confirmDelete = false" />
        </div>
      </form>
    </div>
  </UCard>
</template>
