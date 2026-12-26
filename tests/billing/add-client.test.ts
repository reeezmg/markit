import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ref, reactive } from 'vue'
import { harness, plain } from './harness'

const file = 'apps/erp/features/erp/billing/shared/components/BillingAddClient.vue'

function addClient(existing: any = null, name = '') {
  const writes: any[] = [], linked: any[] = [], added: any[] = []
  const h = harness(file, ['normalizePhoneDigits', 'phoneDigits', 'isValidPhone', 'isUniquePhoneError', 'linkClientToCompany', 'login'], {
    form: reactive({ phone: '9876543210', name, email: '' }),
    isSaving: ref(false), fixedCompanyReady: ref(true), currentCompanyId: ref('branch-a'),
    model: ref(true), phoneNo: ref(''), uuidv4: () => 'new-client',
    getExistingClient: async () => existing,
    $fetch: async () => ({ number: 42 }),
    CreateClient: { mutateAsync: async (input: any) => { writes.push(plain(input)) } },
    UpdateClient: { mutateAsync: async (input: any) => { linked.push(plain(input)) } },
    props: { clientAdded: (...args: any[]) => added.push(args) },
    toast: { add() {} },
  })
  return { ...h, writes, linked, added }
}

for (const name of ['', 'Alice']) test(`Add Client saves with ${name ? 'a supplied name' : 'no name'}`, async t => {
  const h = addClient(null, name); t.after(h.stop)
  await h.context.login()
  assert.equal(h.writes.length, 1)
  assert.equal(h.writes[0].data.name, name)
  assert.equal(h.writes[0].data.phone, '+919876543210')
  assert.equal(h.writes[0].data.companies.create.company.connect.id, 'branch-a')
  assert.deepEqual(h.added, [['new-client', name, '9876543210']])
  assert.equal(h.context.model.value, false)
  assert.equal(h.context.isSaving.value, false)
})

test('Add Client links an existing unnamed client without duplicating it', async t => {
  const h = addClient({ id: 'existing', name: '', companies: [] }); t.after(h.stop)
  await h.context.login()
  assert.equal(h.writes.length, 0)
  assert.equal(h.linked.length, 1)
  assert.equal(h.linked[0].data.companies.create.company.connect.id, 'branch-a')
  assert.deepEqual(h.added, [['existing', '', '9876543210']])
})

test('An optional name does not bypass phone, branch readiness or duplicate-save guards', async t => {
  const h = addClient(); t.after(h.stop)
  h.context.form.phone = '123'
  await h.context.login()
  h.context.form.phone = '9876543210'
  h.context.fixedCompanyReady.value = false
  await h.context.login()
  h.context.fixedCompanyReady.value = true
  h.context.isSaving.value = true
  await h.context.login()
  assert.equal(h.writes.length, 0)
  assert.equal(h.linked.length, 0)
  assert.equal(h.added.length, 0)
})
