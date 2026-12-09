import { defineEventHandler, getQuery } from 'h3'
import { connectCompany } from '../features/connect/whatsapp/connect-whatsapp'
import { readWhatsAppUsage } from '../features/connect/whatsapp/whatsapp-usage'

export default defineEventHandler(async event => {
  const { companyId } = await connectCompany(event)
  return readWhatsAppUsage(companyId, getQuery(event))
})
