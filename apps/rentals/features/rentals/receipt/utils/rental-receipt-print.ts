import { classicReceiptTemplate, newElement } from '~/apps/erp/features/print-design/shared/utils/print-templates'
import { rentalDate, rentalMoney } from '../../shared/utils/rental-display'

export function rentalReceiptPrintData(receipt: any, companyId: string) {
  const total = (field: string) => receipt.lines.reduce((sum: number, line: any) => sum + Math.round(Number(line[field]) * 100), 0) / 100
  const net = total('rental_fee')
  const tax = total('tax')
  const deposit = total('deposit')
  const details = receipt.checkout_details || {}
  const grandTotal = Math.round((net + tax + deposit) * 100) / 100
  const amount = (value: number) => rentalMoney(value, receipt.currency)
  const template = classicReceiptTemplate()
  template.id = 'rental-receipt'
  template.name = 'Rental receipt'
  const lineText = (text: string) => ({ ...newElement('text', template.width), text, fontSize: 9, height: 5, resizeMode: 'auto-height' as const })
  template.elements = template.elements
    .filter(element => !element.whenField && !['receiptDiscount', 'receiptSavings', 'gstin'].includes(element.field))
    .flatMap(element => {
      if (element.field === 'invoiceNumber') return [{ ...element, text: 'Rental receipt ' }]
      if (element.field === 'paymentMethod') return [element,
        lineText('Customer ' + [receipt.customer_name, receipt.customer_phone].filter(Boolean).join(' ')),
        lineText('Return by ' + rentalDate(receipt.due_at) + ' IST'),
        ...(receipt.payment_reference ? [lineText('Reference ' + receipt.payment_reference)] : []),
        ...(details.payments?.length > 1 ? [lineText(details.payments.map((payment: any) => payment.method + ' ' + amount(payment.amount)).join(', '))] : []),
      ]
      if (element.field === 'grandTotal') return [
        ...(details.rentalDiscount ? [lineText('Rental discount ' + amount(details.rentalDiscount))] : []),
        ...(details.couponDiscount ? [lineText('Coupon ' + details.couponCode + ' ' + amount(details.couponDiscount))] : []),
        ...(details.adjustment ? [lineText('Adjustment ' + amount(details.adjustment))] : []),
        ...(details.pointsRedeemed ? [lineText('Points redeemed ' + details.pointsRedeemed)] : []),
        ...(details.pointsEarned ? [lineText('Points earned ' + details.pointsEarned)] : []),
        lineText('Tax ' + amount(tax)), lineText('Refundable deposits ' + amount(deposit)),
        { ...element, text: 'PAID ' },
        ...(details.customerNotes ? [lineText('Customer notes'), lineText(details.customerNotes)] : []),
        ...(details.termsAndConditions ? [lineText('Terms and conditions'), lineText(details.termsAndConditions)] : []),
      ]
      if (element.type === 'items') return [{ ...element, columns: [
        { id: 'description', header: 'DRESS', field: 'entry.description', width: 68, align: 'left' as const },
        { id: 'value', header: 'FEE', field: 'entry.value', width: 32, align: 'right' as const },
      ], tableTotals: false }]
      return [element]
    })
  return {
    companyId, invoiceNumber: 'RENT-' + receipt.number, date: receipt.issued_at, companyName: receipt.company_name,
    paymentMethod: details.method || 'Recorded payment', subtotal: net, grandTotal, printTemplate: template,
    entries: receipt.lines.map((line: any) => ({
      description: line.label + ' (' + line.barcode + ')', qty: 1, value: Number(line.rental_fee), tvalue: Number(line.rental_fee),
      mrp: Number(line.rental_fee), tax: 0, discount: 0,
    })),
  }
}
