import { defineEventHandler, getQuery } from 'h3'
import { connectCompany } from '../utils/connect-whatsapp'
import { readWhatsAppUsage } from '../utils/whatsapp-usage'

export default defineEventHandler(async event => {
  const { companyId } = await connectCompany(event)
  return readWhatsAppUsage(companyId, getQuery(event))
})
