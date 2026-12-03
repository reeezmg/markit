import { defineEventHandler, createError } from 'h3'

// Retired: a receipt send must never send an additional coupon text.
export default defineEventHandler(() => {
  throw createError({ statusCode: 410, statusMessage: 'Automatic coupon messages are disabled. Send an individual message from Connect instead.' })
})
