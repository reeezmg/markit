export interface TemplateSendInput {
  id: string
  label: string
  type: 'text' | 'url' | 'number'
  required: boolean
  hint?: string
  placeholder?: string
  maxLength?: number
  min?: number
  max?: number
}
const variables = (text: unknown) => [...new Set([...String(text || '').matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]))]
const title = (value: string) => value.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
const named = (key: string) => !/^\d+$/.test(key)
const authenticationKey = (template: any) => String(template?.category).toUpperCase() === 'AUTHENTICATION'
  ? variables(template.components?.find((c: any) => String(c.type).toUpperCase() === 'BODY')?.text)[0] : undefined

/** Describe the selected, approved Meta template; never require callers to write JSON. */
export function templateSendInputs(template: any) {
  const fields: TemplateSendInput[] = [], unsupported: string[] = [], buttons: string[] = []
  const codeKey = authenticationKey(template)
  for (const component of template?.components || []) {
    const type = String(component.type).toUpperCase()
    if (type === 'HEADER' && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(String(component.format).toUpperCase())) {
      const media = String(component.format).toLowerCase()
      fields.push({ id: 'header:media', label: `${title(media)} URL`, type: 'url', required: true, placeholder: `https://example.com/${media === 'document' ? 'receipt.pdf' : media === 'video' ? 'video.mp4' : 'image.jpg'}`, hint: 'Use a public HTTPS link that WhatsApp can download.' })
      if (media === 'document') fields.push({ id: 'header:filename', label: 'Document filename (optional)', type: 'text', required: false, placeholder: 'receipt.pdf' })
    } else if (type === 'HEADER' && String(component.format).toUpperCase() === 'LOCATION') {
      fields.push(
        { id: 'header:latitude', label: 'Latitude', type: 'number', required: true, min: -90, max: 90 },
        { id: 'header:longitude', label: 'Longitude', type: 'number', required: true, min: -180, max: 180 },
        { id: 'header:name', label: 'Location name', type: 'text', required: true },
        { id: 'header:address', label: 'Location address', type: 'text', required: true },
      )
    } else if (type === 'BODY' || type === 'HEADER' && (!component.format || String(component.format).toUpperCase() === 'TEXT')) {
      const keys = variables(component.text)
      if (keys.every(k => !named(k))) keys.sort((a, b) => Number(a) - Number(b))
      for (const key of keys) {
        const example = named(key)
          ? component.example?.[type === 'BODY' ? 'body_text_named_params' : 'header_text_named_params']?.find((v: any) => v.param_name === key)?.example
          : type === 'BODY' ? component.example?.body_text?.[0]?.[Number(key) - 1] : component.example?.header_text?.[Number(key) - 1]
        fields.push({ id: `${type.toLowerCase()}:${key}`, label: type === 'BODY' && key === codeKey ? 'Verification code' : named(key) ? title(key) : `${type === 'BODY' ? 'Message' : 'Header'} value ${key}`, type: 'text', required: true, placeholder: example || undefined, hint: type === 'BODY' && key === codeKey ? 'The same code is used in the message and its verification button.' : `Replaces {{${key}}} in the ${type === 'BODY' ? 'message' : 'header'}.` })
      }
    } else if (type === 'BUTTONS') {
      for (const [index, button] of (component.buttons || []).entries()) {
        const kind = String(button.type).toUpperCase()
        buttons.push(button.text || (kind === 'COPY_CODE' ? 'Copy code' : title(kind)))
        if ((kind === 'URL' && variables(button.url).length) || kind === 'OTP') {
          if (codeKey) continue // Verification buttons reuse the message's code.
          fields.push({ id: `button:${index}`, label: `${button.text || 'Open link'} — ${kind === 'OTP' ? 'verification code' : 'link value'}`, type: 'text', required: true, hint: kind === 'OTP' ? 'Use the same verification code as the message.' : `Enter the changing part of ${button.url}`, placeholder: button.example?.[0] })
        } else if (kind === 'COPY_CODE') {
          fields.push({ id: `button:${index}`, label: 'Copy code value', type: 'text', required: true, maxLength: 20, placeholder: Array.isArray(button.example) ? button.example[0] : button.example })
        } else if (!['URL', 'PHONE_NUMBER', 'QUICK_REPLY', 'VOICE_CALL'].includes(kind)) unsupported.push(`${title(kind)} button`)
      }
    } else if (type !== 'FOOTER') unsupported.push(type === 'HEADER' ? `${title(String(component.format))} header` : title(type))
  }
  return { fields, unsupported, buttons }
}

export function buildTemplateSendComponents(template: any, values: Record<string, string>) {
  if (!template) throw new Error('Choose an approved template')
  const definition = templateSendInputs(template)
  if (definition.unsupported.length) throw new Error(`This template uses unsupported inputs: ${definition.unsupported.join(', ')}. Choose another template.`)
  for (const field of definition.fields) {
    const value = (values[field.id] || '').trim()
    if (field.required && !value) throw new Error(`Enter ${field.label.toLowerCase()}`)
    if (field.type === 'url' && value) {
      let url: URL
      try { url = new URL(value) } catch { throw new Error(`Enter a valid HTTPS ${field.label.toLowerCase()}`) }
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Media must use a public HTTPS link without credentials')
    }
    if (field.type === 'number' && value && (!Number.isFinite(Number(value)) || Number(value) < field.min! || Number(value) > field.max!)) throw new Error(`Enter a valid ${field.label.toLowerCase()}`)
    if (field.maxLength && value.length > field.maxLength) throw new Error(`${field.label} must be ${field.maxLength} characters or fewer`)
  }
  const result: any[] = []
  const codeKey = authenticationKey(template)
  const textParameters = (component: any) => {
    const keys = variables(component.text)
    if (keys.every(k => !named(k))) keys.sort((a, b) => Number(a) - Number(b))
    return keys.map(key => ({ type: 'text', text: values[`${String(component.type).toLowerCase()}:${key}`].trim(), ...(named(key) ? { parameter_name: key } : {}) }))
  }
  for (const component of template.components || []) {
    const type = String(component.type).toUpperCase(), format = String(component.format || 'TEXT').toLowerCase()
    if (type === 'HEADER' && ['image', 'video', 'document'].includes(format)) {
      const media: any = { link: values['header:media'].trim() }
      if (format === 'document' && values['header:filename']?.trim()) media.filename = values['header:filename'].trim()
      result.push({ type: 'header', parameters: [{ type: format, [format]: media }] })
    } else if (type === 'HEADER' && format === 'location') {
      result.push({ type: 'header', parameters: [{ type: 'location', location: Object.fromEntries(['latitude', 'longitude', 'name', 'address'].map(key => [key, values[`header:${key}`].trim()])) }] })
    } else if (type === 'HEADER' || type === 'BODY') {
      const parameters = textParameters(component)
      if (parameters.length) result.push({ type: type.toLowerCase(), parameters })
    } else if (type === 'BUTTONS') {
      for (const [index, button] of (component.buttons || []).entries()) {
        const kind = String(button.type).toUpperCase()
        const value = codeKey && (kind === 'URL' && variables(button.url).length || kind === 'OTP') ? values[`body:${codeKey}`]?.trim() : values[`button:${index}`]?.trim()
        if (!value) continue // Static buttons have no send-time input.
        const key = variables(button.url)[0]
        result.push({ type: 'button', sub_type: kind === 'COPY_CODE' ? 'copy_code' : 'url', index: String(index), parameters: [kind === 'COPY_CODE' ? { type: 'coupon_code', coupon_code: value } : { type: 'text', text: value, ...(key && named(key) ? { parameter_name: key } : {}) }] })
      }
    }
  }
  return result
}
