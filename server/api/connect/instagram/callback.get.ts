import { defineEventHandler, setHeader, sendRedirect } from 'h3'
import { completeInstagram } from '../../../utils/connect-instagram'

export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'no-store')
  setHeader(event, 'Referrer-Policy', 'no-referrer')
  try { return sendRedirect(event, await completeInstagram(event), 302) }
  catch { return sendRedirect(event, '/connect/instagram?instagram=failed', 302) }
})
