import { timingSafeEqual } from 'node:crypto'
import { defineEventHandler, getHeader, createError, setHeader } from 'h3'
export default defineEventHandler(async event=>{
  const secret=process.env.CRON_SECRET||'',actual=Buffer.from(getHeader(event,'authorization')||''),expected=Buffer.from('Bearer '+secret)
  if(secret.length<16||actual.length!==expected.length||!timingSafeEqual(actual,expected))throw createError({statusCode:401,statusMessage:'Unauthorized'})
  setHeader(event,'Cache-Control','no-store')
  return {disabled:true,manualOnly:true,results:[]}
})
