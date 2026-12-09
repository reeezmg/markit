import { createError, getHeader, getRequestURL, type H3Event } from 'h3'

export const manualWhatsAppOnlyMessage = 'WhatsApp automation is disabled. Send each message manually from the software.'

/** Not controlled by an environment flag or saved company setting. */
export function rejectWhatsAppAutomation(): never {
  throw createError({ statusCode: 409, statusMessage: manualWhatsAppOnlyMessage })
}

/** The calling route must also authorize the company and source document. */
export function requireManualWhatsAppOrigin(event: H3Event) {
  const origin = getHeader(event, 'origin')
  if (!origin || origin !== getRequestURL(event).origin) {
    throw createError({ statusCode: 403, statusMessage: 'Send WhatsApp messages from this Markit site.' })
  }
}
