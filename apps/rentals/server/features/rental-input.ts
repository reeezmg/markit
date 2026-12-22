import { createError } from 'h3'

export const rentalFailure = (statusCode: number, statusMessage: string) => createError({ statusCode, statusMessage })
export const rentalConditions = ['AVAILABLE', 'CLEANING', 'REPAIR', 'RETIRED']

export function rentalText(value: unknown, label: string, max = 128, required = true) {
  const result = typeof value === 'string' ? value.trim() : ''
  if (result.length > max || (required && !result) || result.includes('\0')) {
    throw rentalFailure(400, `Enter a valid ${label}.`)
  }
  return result
}

export function rentalCents(value: unknown, label: string, positive = false) {
  if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d{1,10}(\.\d{1,2})?$/.test(String(value))) {
    throw rentalFailure(400, `Enter a valid ${label} with up to two decimal places.`)
  }
  const cents = Math.round(Number(value) * 100)
  if (positive && cents === 0) throw rentalFailure(400, `Enter a positive ${label}.`)
  return cents
}

export function rentalDue(value: unknown, now: Date) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) {
    throw rentalFailure(400, 'Enter the return date and time.')
  }
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value || date <= now) {
    throw rentalFailure(400, 'The return date and time must be after checkout.')
  }
  return date
}

export function rentalCondition(value: unknown) {
  if (typeof value !== 'string' || !rentalConditions.includes(value)) throw rentalFailure(400, 'Choose a dress condition.')
  return value
}
