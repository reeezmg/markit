import { createThermalReceiptPDF } from './thermal-receipt.client';

/** Store the image-based receipt PDF before creating a link or sending it. */
export async function shareReceiptPDF(data: any, billId: string) {
  const pdf = await createThermalReceiptPDF(data);
  return $fetch<{ path: string; receiptId: string; expiresInDays: number }>('/api/billSale/share-receipt', {
    method: 'POST',
    body: { billId, companyId: data.companyId, pdf: pdf.output('datauristring') },
  });
}

export async function sendReceiptPDF(data: any, billId: string, contact = { name: data.clientName, phone: data.clientPhone }) {
  if (!contact.phone) throw new Error('Add a customer phone number before sending.')
  const share = await shareReceiptPDF(data, billId)
  const result = await $fetch<{ success: boolean; trackingWarning?: boolean }>('/api/whatsapp/send-payment-template', {
    method: 'POST',
    headers: { 'x-company-id': data.companyId },
    body: {
      companyId: data.companyId,
      phone: contact.phone,
      name: contact.name,
      billName: data.companyName,
      amount: data.grandTotal,
      paymentDate: data.date,
      receiptId: share.receiptId,
    },
  })
  if (!result.success) throw new Error('Invoice could not be sent. Retry sending this saved invoice.')
  return result
}
