import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { computed, createRenderer, h, nextTick, ref } from 'vue'

type ViewNode = {
  kind: string
  children: ViewNode[]
  parent?: ViewNode
  text?: string
  props: Record<string, any>
}
const node = (kind: string, text?: string): ViewNode => ({ kind, text, children: [], props: {} })
function detach(child: ViewNode) {
  if (!child.parent) return
  const siblings = child.parent.children
  siblings.splice(siblings.indexOf(child), 1)
  child.parent = undefined
}

test('Rental deposit row opens a dedicated reversal form and reloads as pending after confirmation', async () => {
  const renderer = createRenderer<ViewNode, ViewNode>({
    createElement: kind => node(kind),
    createText: text => node('text', text),
    createComment: text => node('comment', text),
    setText: (child, text) => { child.text = text },
    setElementText: (child, text) => { child.text = text; child.children = [] },
    parentNode: child => child.parent || null,
    nextSibling: child => child.parent?.children[child.parent.children.indexOf(child) + 1] || null,
    insert(child, parent, anchor) {
      detach(child)
      child.parent = parent
      parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, child)
    },
    remove: detach,
    patchProp: (child, key, _old, value) => { child.props[key] = value },
  })
  const filename = 'RentalActivity.vue'
  const source = readFileSync(new URL('../apps/rentals/features/rentals/index/components/' + filename, import.meta.url), 'utf8')
  const { descriptor, errors } = parse(source, { filename })
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id: filename, inlineTemplate: true }).content
  const output = ts.transpileModule(script, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const module = { exports: {} as any }
  const requests: any[] = []
  const allows = ref(true)
  const saveError = ref('')
  new Function('require', 'exports', 'ref', 'computed', 'useRentalsWorkspace', 'useRentalSave', output)(
    createRequire(import.meta.url), module.exports, ref, computed,
    () => ({ preferredAccount: () => 'cash', allows: () => allows.value }),
    () => ({ busy: ref(false), error: saveError, save: async (body: any) => {
      requests.push(body)
      return saveError.value ? null : { id: 'rental' }
    } }),
  )
  const refundedAt = '2026-12-15T07:00:00.000Z'
  const dress = ref({ id: 'line', label: 'Dress', barcode: '1A000001', deposit: '100', retained: '20',
    returned_at: '2026-12-15T06:00:00.000Z', refunded_at: refundedAt as string | null, return_condition: 'CLEANING' })
  const notices: string[] = []
  const app = renderer.createApp({
    setup: () => () => h(module.exports.default, {
      order: { id: 'rental', currency: 'INR', customer_name: 'Customer', overdue: false },
      dresses: [dress.value],
      onSettled: (notice: string) => { notices.push(notice); dress.value.refunded_at = null },
    }),
  })
  Object.assign(app.config.globalProperties, {
    rentalDate: (date: string) => date,
    rentalMoney: (amount: number) => String(amount),
    rentalConditionOptions: [],
  })
  const wrapper = (kind: string) => (_props: any, { slots }: any) => h(kind, [slots.header?.(), slots.default?.()])
  app.component('UButton', wrapper('button'))
  app.component('UCard', wrapper('card'))
  app.component('UBadge', wrapper('badge'))
  app.component('UFormGroup', wrapper('group'))
  app.component('UTextarea', (props: any, { attrs }: any) => h('textarea', { ...props, ...attrs }))
  app.component('UAlert', wrapper('alert'))
  for (const tag of ['USelect', 'UInput', 'UCheckbox', 'RentalAccountField']) app.component(tag, wrapper(tag))
  app.component('UModal', { props: ['modelValue'], setup: (props, { slots }) => () => props.modelValue ? h('modal', slots.default?.()) : null })
  const root = node('root')
  app.mount(root)
  const descendants = (entry: ViewNode): ViewNode[] => [entry, ...entry.children.flatMap(descendants)]
  const contents = (entry: ViewNode): string => (entry.kind === 'comment' ? '' : entry.text || '') + entry.children.map(contents).join('')
  const find = (kind: string, label?: string) => descendants(root).find(entry => entry.kind === kind && (!label || contents(entry).trim() === label))
  assert.equal(find('button', 'Refund deposit'), undefined)
  find('button', 'Reverse refund')!.props.onClick()
  await nextTick()
  assert.ok(find('modal'))
  const update = find('textarea')!.props['onUpdate:modelValue']
  for (const callback of Array.isArray(update) ? update : [update]) callback('Bank rejected the refund')
  const submit = async () => {
    await find('form')!.props.onSubmit({ preventDefault() {} })
    await nextTick()
  }
  saveError.value = 'Locked period'
  await submit()
  assert.ok(find('modal'))
  assert.deepEqual(notices, [])
  saveError.value = ''
  await submit()
  assert.deepEqual(requests[1], { id: 'line', action: 'reverse-refund', refundedAt, reason: 'Bank rejected the refund' })
  assert.equal(find('modal'), undefined)
  assert.ok(find('button', 'Refund deposit'))
  assert.equal(find('button', 'Reverse refund'), undefined)
  assert.deepEqual(notices, ['Refund reversed. The deposit is due again.'])
  allows.value = false
  await nextTick()
  assert.equal(find('button', 'Refund deposit'), undefined)
  app.unmount()
})
