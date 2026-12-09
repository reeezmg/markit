import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import { pool } from '../../../../../../server/db'
import { graph, connectionToken } from './connect-whatsapp'
import { normalizeRecipient } from './connect-whatsapp-security'
import { notificationEvents, normalizeNotificationRules, marketingEvent, eventLabel, type NotificationFact, type PlannedNotification } from '../../../../features/connect/whatsapp/utils/whatsapp-notifications'
import { createReceiptShare } from '../../../../../erp/server/features/receipt/shared/receiptShare'
import { createQuoteShare } from '../../../../../erp/server/features/erp/quotes/quote-share'
import { rejectWhatsAppAutomation } from './whatsapp-send-policy'

type Db={query:(sql:string,args?:any[])=>Promise<any>}
export async function notificationsReady(db:Db=pool){
  const row=(await db.query(`SELECT to_regclass('public.whatsapp_notification_settings') IS NOT NULL
    AND to_regclass('public.whatsapp_notification_contacts') IS NOT NULL AND to_regclass('public.whatsapp_notification_sources') IS NOT NULL
    AND to_regclass('public.whatsapp_notification_outbox') IS NOT NULL AND to_regclass('public.whatsapp_installation_appointments') IS NOT NULL
    AND to_regclass('public.connect_whatsapp_connections') IS NOT NULL AND to_regclass('public.connect_whatsapp_messages') IS NOT NULL AS ready`)).rows[0]
  return !!row?.ready
}
export async function requireNotificationsReady(){if(!await notificationsReady())throw createError({statusCode:503,statusMessage:'Customer notification database setup is pending.'})}
const fail=(message:string)=>createError({statusCode:400,statusMessage:message})

export function validateNotificationTemplate(template:any,event:string){
  if(template.status!=='APPROVED')throw fail('Choose an approved template for '+eventLabel(event))
  if(!['UTILITY','MARKETING'].includes(template.category)||marketingEvent(event)&&template.category!=='MARKETING')throw fail('Feedback requests need a Marketing template; other notifications use Utility or Marketing.')
  const components=template.components||[],body=components.find((c:any)=>c.type==='BODY')?.text||''
  const variables=[...body.matchAll(/\{\{([^}]+)\}\}/g)].map((m:any)=>m[1])
  if(JSON.stringify([...new Set(variables)].sort())!==JSON.stringify(['1','2','3','4'])||components.some((c:any)=>c.type!=='BODY'&&(JSON.stringify(c).includes('{{')||c.format&&c.format!=='TEXT')))throw fail('Notification templates need exactly four numbered body variables: client, company, update, details. Use text-only headers and static buttons.')
  return template
}
export async function ownedNotificationTemplate(connection:any,id:string,event:string){
  if(!/^\d{1,40}$/.test(id))throw fail('Choose a notification template.')
  const token=connectionToken(connection);let after='';const seen=new Set<string>()
  do{
    const page=await graph(`${connection.waba_id}/message_templates`,token,'GET',undefined,{fields:'id,name,status,language,category,components',limit:'100',...(after?{after}:{})})
    const template=page.data?.find((t:any)=>t.id===id)
    if(template)return validateNotificationTemplate(template,event)
    after=page.paging?.next?page.paging?.cursors?.after||'':''
    if(seen.has(after))break;seen.add(after)
  }while(after)
  throw fail('The notification template does not belong to this company.')
}
export function notificationOrigin(){
  let url:URL
  try{url=new URL(process.env.WHATSAPP_NOTIFICATION_ORIGIN||'')}catch{throw fail('Configure WHATSAPP_NOTIFICATION_ORIGIN with the public Markit HTTPS address.')}
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw fail('WHATSAPP_NOTIFICATION_ORIGIN must be an HTTPS origin without a path or credentials.')
  return url.origin
}
export async function notificationSettings(company:string){
  if(!await notificationsReady())return {ready:false,manualOnly:true,enabled:false,rules:normalizeNotificationRules({}),events:notificationEvents}
  const row=(await pool.query('SELECT * FROM whatsapp_notification_settings WHERE company_id=$1',[company])).rows[0]
  return {ready:true,manualOnly:true,enabled:false,rules:normalizeNotificationRules(row?.rules||{}),activatedAt:row?.activated_at,events:notificationEvents,originConfigured:!!process.env.WHATSAPP_NOTIFICATION_ORIGIN}
}
export async function saveNotificationSettings(company:string,actor:string,body:any){
  if(body?.enabled)rejectWhatsAppAutomation()
  await requireNotificationsReady()
  if(typeof body.enabled!=='boolean')throw fail('Choose whether notifications are enabled.')
  const rules=normalizeNotificationRules(body.rules)
  const db=await pool.connect()
  try{
    await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',['wa-notifications:'+company])
    await db.query(`INSERT INTO whatsapp_notification_settings(company_id,enabled,rules,updated_by,updated_at) VALUES($1,$2,$3::jsonb,$4,now())
      ON CONFLICT(company_id) DO UPDATE SET enabled=excluded.enabled,rules=excluded.rules,updated_by=excluded.updated_by,updated_at=now(),
      activated_at=CASE WHEN NOT whatsapp_notification_settings.enabled AND excluded.enabled THEN now() ELSE whatsapp_notification_settings.activated_at END`,[company,body.enabled,JSON.stringify(rules),actor])
    if(!body.enabled)await db.query("UPDATE whatsapp_notification_outbox SET status='CANCELLED',reason='Notifications paused',updated_at=now() WHERE company_id=$1 AND status='QUEUED'",[company])
    await db.query('COMMIT')
  }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
  return notificationSettings(company)
}
/** Sharing a document never schedules a WhatsApp message. */
export async function enqueueQuoteNotification(_db:Db,_company:string,_quote:any){ return }
export async function scanNotifications(_company:string,_now=new Date()):Promise<{queued:number;busy?:boolean}>{
  rejectWhatsAppAutomation()
}
export async function saveNotificationContact(company:string,actor:string,body:any){
  await requireNotificationsReady()
  if(typeof body.serviceConsent!=='boolean'||typeof body.marketingConsent!=='boolean'||typeof body.evidence!=='string'||!body.evidence.trim()||body.evidence.length>1000)throw fail('Record the client’s permissions and how they were obtained.')
  let recipient:string;try{recipient=normalizeRecipient(body.recipient)}catch(e:any){throw fail(e.message)}
  const customer=(await pool.query(`SELECT c.phone FROM clients c JOIN company_clients cc ON cc.client_id=c.id WHERE cc.company_id=$1 AND c.id=$2 AND NOT c.deleted`,[company,String(body.clientId||'')])).rows[0]
  if(!customer)throw fail('Select a client linked to this company.')
  const db=await pool.connect()
  try{
    await db.query('BEGIN')
    await db.query('SELECT id FROM connect_whatsapp_connections WHERE company_id=$1 FOR UPDATE',[company])
    await db.query(`INSERT INTO whatsapp_notification_contacts(id,company_id,client_id,recipient,client_phone,service_consent,marketing_consent,evidence,updated_by,updated_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()) ON CONFLICT(company_id,client_id) DO UPDATE SET recipient=excluded.recipient,client_phone=excluded.client_phone,
      service_consent=excluded.service_consent,marketing_consent=excluded.marketing_consent,evidence=excluded.evidence,updated_by=excluded.updated_by,updated_at=now()`,
      [randomUUID(),company,body.clientId,recipient,customer.phone||'',body.serviceConsent,body.marketingConsent,body.evidence.trim(),actor])
    if(!body.serviceConsent&&!body.marketingConsent)await db.query("UPDATE whatsapp_notification_outbox SET status='CANCELLED',reason='Client opted out',updated_at=now() WHERE company_id=$1 AND client_id=$2 AND status='QUEUED'",[company,body.clientId])
    await db.query('COMMIT');return {saved:true}
  }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
}
export async function revokeNotificationContact(db:Db,connectionId:string,recipient:string,at=new Date()){
  if(!await notificationsReady(db))return
  // Meta timestamps have one-second precision; include permissions recorded in
  // that second so a newer STOP cannot miss a fractional-millisecond consent.
  await db.query(`UPDATE whatsapp_notification_contacts SET service_consent=false,marketing_consent=false,evidence='Client replied STOP',updated_by='webhook',updated_at=now()
    WHERE company_id=(SELECT company_id FROM connect_whatsapp_connections WHERE id=$1) AND recipient=$2 AND updated_at<($3::timestamptz + interval '1 second')`,[connectionId,recipient,at])
  await db.query(`UPDATE whatsapp_notification_outbox SET status='CANCELLED',reason='Client replied STOP',updated_at=now() WHERE status='QUEUED'
    AND company_id=(SELECT company_id FROM connect_whatsapp_connections WHERE id=$1) AND client_id IN(SELECT client_id FROM whatsapp_notification_contacts WHERE recipient=$2
    AND NOT service_consent AND NOT marketing_consent AND company_id=(SELECT company_id FROM connect_whatsapp_connections WHERE id=$1))`,[connectionId,recipient])
}
export async function saveInstallationAppointment(company:string,actor:string,body:any){
  await requireNotificationsReady()
  if(!['SCHEDULED','CANCELLED'].includes(body.status))throw fail('Choose a scheduled or cancelled installation appointment.')
  const at=new Date(body.appointmentOn),cancel=body.status==='CANCELLED'
  if(!cancel&&(!Number.isFinite(+at)||+at<=Date.now()))throw fail('Choose a future installation date and time.')
  if(typeof body.technician!=='string'||body.technician.length>200)throw fail('Enter the technician name.')
  const product=(await pool.query('SELECT id,status,installed_on FROM customer_products WHERE company_id=$1 AND id=$2',[company,String(body.customerProductId||'')])).rows[0]
  if(!product||!cancel&&(product.status!=='ACTIVE'||product.installed_on))throw fail('Choose an active product awaiting installation.')
  await pool.query(`INSERT INTO whatsapp_installation_appointments(id,company_id,customer_product_id,appointment_on,technician,status,updated_by,updated_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,now()) ON CONFLICT(customer_product_id) DO UPDATE SET appointment_on=CASE WHEN excluded.status='CANCELLED' THEN whatsapp_installation_appointments.appointment_on ELSE excluded.appointment_on END,
    technician=excluded.technician,status=excluded.status,updated_by=excluded.updated_by,updated_at=now() WHERE whatsapp_installation_appointments.company_id=$2`,
    [randomUUID(),company,product.id,cancel?new Date():at,body.technician,cancel?'CANCELLED':'SCHEDULED',actor])
  return {saved:true}
}

export function notificationDetails(event:PlannedNotification,fact:NotificationFact,company:string){
  const labels:Record<string,string>={document:'Document',product:'Product',reference:'Reference',serial:'Serial',coverage:'Coverage',start:'Starts',expiry:'Expires',dueDate:'Due',date:'Date',total:'Total',balance:'Balance',amount:'Amount',paymentMethod:'Payment method',status:'Status',awb:'Tracking number',appointment:'Appointment',technician:'Technician',assessment:'Assessment',resolution:'Resolution',completedOn:'Completed',installedOn:'Installed',parts:'Parts used',nextServiceDate:'Next service'}
  const fields={...fact.fields}
  if(fields.appointment)fields.appointment=new Date(fields.appointment).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST'
  let detail=Object.entries(fields).filter(([,v])=>v).map(([k,v])=>(labels[k]||k)+': '+v).join('; ')
  let links=''
  if(fact.type==='bill'||fact.type==='payment'||fact.type==='order'&&fact.state.billId){
    const billId=fact.type==='bill'?fact.id:fact.state.billId
    links+='; View / download invoice: '+notificationOrigin()+'/receipt/'+encodeURIComponent(billId)+'?share='+encodeURIComponent(createReceiptShare(billId,company))
  }
  if(fact.type==='quote')links+='; View quote: '+notificationOrigin()+'/quote/'+createQuoteShare(fact.id,company,fact.state.revision)
  if(event.type==='feedback')links+='; Please reply with your feedback.'
  return detail.slice(0,Math.max(0,3000-links.length))+links
}

/** Legacy callers cannot bypass the manual-only policy. */
export async function deliverNotification(_company:string,_id:string,_now=new Date()):Promise<{accepted?:boolean;skipped?:boolean;failed?:boolean;status?:string}>{
  rejectWhatsAppAutomation()
}
export async function processNotifications(_company:string):Promise<{queued:number;deliveries:any[]}>{
  rejectWhatsAppAutomation()
}
