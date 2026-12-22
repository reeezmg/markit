export function rentalErrorText(failure: any) {
  return failure?.data?.statusMessage || failure?.statusMessage || 'Rentals could not complete this request. Try again.'
}

export function rentalMoney(value: unknown, currency: string) {
  const amount = Number(value || 0)
  return currency ? new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(amount) : amount.toFixed(2)
}

export function rentalDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export function rentalLocalDue(days: number) {
  return new Date(Date.now() + days * 86400000 + 19800000).toISOString().slice(0, 16)
}

export const rentalConditionOptions = [
  { value: 'AVAILABLE', label: 'Available' }, { value: 'CLEANING', label: 'Cleaning' },
  { value: 'REPAIR', label: 'Repair' }, { value: 'RETIRED', label: 'Retired' },
]

export function printRentalElement(element: HTMLElement, title: string) {
  const preview = window.open('', '_blank', 'popup,width=760,height=650')
  if (!preview) throw new Error('Allow pop-ups to open the print preview.')
  preview.opener = null
  preview.document.title = title
  const styles = preview.document.createElement('style')
  styles.textContent = 'body{font:14px system-ui;color:#111;margin:24px} table{width:100%;border-collapse:collapse} th,td{text-align:left;padding:8px;border-bottom:1px solid #bbb} h1{font-size:22px} svg{max-width:100%;height:auto} @media print{body{margin:0}}'
  preview.document.head.append(styles)
  preview.document.body.append(preview.document.importNode(element, true))
  preview.addEventListener('afterprint', () => preview.close(), { once: true })
  preview.focus()
  preview.print()
}
