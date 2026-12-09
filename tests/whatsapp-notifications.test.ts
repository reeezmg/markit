import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHmac } from 'node:crypto'
import { Readable } from 'node:stream'
import { createEvent } from 'h3'
import { notificationEvents, normalizeNotificationRules, planNotifications, notificationStillRelevant, type NotificationFact } from '../apps/connect/features/connect/whatsapp/utils/whatsapp-notifications'
import { notificationFact } from '../apps/connect/server/features/connect/whatsapp/whatsapp-notification-sources'
import { deliverNotification, validateNotificationTemplate, scanNotifications, processNotifications, saveNotificationSettings, enqueueQuoteNotification } from '../apps/connect/server/features/connect/whatsapp/whatsapp-notifications'
import { pool } from '../server/db'
import cronHandler from '../apps/connect/server/api/cron/whatsapp-notifications.get'
import webhookHandler from '../apps/connect/server/api/connect/whatsapp/webhook'

const now=new Date('2026-11-18T06:00:00Z'),activated='2026-11-18T00:00:00Z'
function fact(type:string,state:any={},extra:any={}):NotificationFact{return {type,id:'source-a',clientId:'client-a',createdAt:'2026-11-18T02:00:00Z',valid:true,state,fields:{document:'INV-1',total:'100'},...extra}}
const types=(f:NotificationFact,old?:NotificationFact)=>planNotifications(f,old,now,activated).map(e=>e.type)
test('all promised sales, delivery, coverage, service and finance events have a trigger',()=>{
  const cases:[string,any,string[]][]=[
    ['quote',{status:'SENT',revision:'one'},['quote_shared']],
    ['bill',{total:100},['sale_created']],['bill',{total:-100},['return_completed']],['bill',{total:0,serviceJobId:'job'},['service_invoice']],
    ['order',{status:'PLACED'},['order_confirmed']],['order',{status:'SHIPPED'},['order_dispatched']],['order',{status:'DELIVERED'},['order_delivered']],['order',{status:'CANCELLED'},['order_cancelled']],['order',{status:'UNDELIVERED'},['delivery_failed']],
    ['unit',{status:'ACTIVE',installedOn:'2026-11-18',coverageVersion:'[["warranty","2026-11-18"],["guarantee","2026-11-18"]]'},['installation_completed','coverage_activated']],['unit',{status:'REPLACED'},['replacement_completed']],
    ['agreement',{status:'ACTIVE',productStatus:'ACTIVE',productId:'unit',startsOn:'2026-11-18',endsOn:'2027-11-18'},['coverage_expiring']],
    ['occurrence',{status:'DUE',productStatus:'ACTIVE',productId:'unit',dueOn:'2026-11-25',agreementStatus:'ACTIVE'},['maintenance_due']],
    ['job',{kind:'CLAIM',status:'OPEN'},['claim_registered']],['job',{kind:'CLAIM',status:'APPROVED'},['claim_decision']],['job',{kind:'CLAIM',status:'REJECTED'},['claim_decision']],['job',{kind:'CLAIM',status:'IN_PROGRESS'},['repair_updated']],
    ['job',{kind:'VISIT',status:'IN_PROGRESS'},['repair_updated']],
    ['job',{kind:'VISIT',status:'COMPLETED',completedOn:'2026-11-18'},['service_completed','feedback']],
    ['job',{kind:'VISIT',status:'SCHEDULED',appointmentOn:'2026-11-20T04:30:00Z',assignedTo:'staff'},['appointment_booked','appointment_reminder']],
    ['installation',{status:'SCHEDULED',productStatus:'ACTIVE',appointmentOn:'2026-11-20T04:30:00Z',technician:'Alex'},['installation_booked','appointment_reminder']],
    ['payment',{status:'POS_CREDIT_RECEIPT'},['payment_received']],['payment',{status:'POS_CREDIT_REVERSED'},['payment_reversed']],
    ['bill',{total:100,balance:50,dueDate:'2026-11-20'},['sale_created','payment_due']],
  ]
  const reached=new Set<string>()
  for(const [type,state,expected]of cases){const result=types(fact(type,state));for(const e of expected){assert(result.includes(e as any),type+' '+e);reached.add(e)}}
  const cancelled=fact('job',{status:'CANCELLED',updatedAt:'2026-11-18'}),previous=fact('job',{status:'SCHEDULED',appointmentOn:'2026-11-20'})
  assert(types(cancelled,previous).includes('appointment_cancelled'));reached.add('appointment_cancelled')
  assert.deepEqual([...reached].sort(),notificationEvents.map(e=>e[0]).sort())
})
test('activation baselines old sales/work; polling retries keep stable keys; meaningful reschedules get new keys',()=>{
  const oldSale=fact('bill',{total:100},{createdAt:'2020-01-01T00:00:00Z'})
  assert.deepEqual(types(oldSale),[])
  const completed=fact('job',{status:'COMPLETED',completedOn:'2026-11-18'},{createdAt:'2020-01-01T00:00:00Z'})
  assert.deepEqual(types(completed,completed),[])
  const sale=fact('bill',{total:100}),first=planNotifications(sale,undefined,now,activated),retry=planNotifications(sale,undefined,new Date(+now+1000),activated)
  assert.equal(first[0].key,retry[0].key);assert.deepEqual(types(sale,sale),[])
  const old=fact('job',{status:'SCHEDULED',appointmentOn:'2026-11-20T04:30:00Z'}),next=fact('job',{status:'SCHEDULED',appointmentOn:'2026-11-21T04:30:00Z'})
  assert(types(next,old).includes('appointment_booked'))
  assert.notEqual(planNotifications(old,undefined,now,activated)[0].key,planNotifications(next,old,now,activated)[0].key)
  const all=fact('unit',{status:'ACTIVE',coverageVersion:'[["warranty","2026-11-18"],["guarantee","2026-11-18"]]'}),remaining=fact('unit',{status:'ACTIVE',coverageVersion:'[["warranty","2026-11-18"]]'})
  assert.equal(types(remaining,all).includes('coverage_activated'),false,'A plan expiring does not announce new activation')
})

test('signed STOP messages revoke once; unsigned requests and webhook replay do not change client permissions',async()=>{
  const originalQuery=pool.query,originalConnect=pool.connect,secret=process.env.WHATSAPP_APP_SECRET
  process.env.WHATSAPP_APP_SECRET='signed-stop-test-secret'
  let inserted=false,revoked=0
  const result=(rows:any[]=[])=>({rows,rowCount:rows.length})
  async function query(sql:string,args:any[]=[]):Promise<any>{
    if(['BEGIN','COMMIT','ROLLBACK'].includes(sql)||sql.includes('LIMIT 0'))return result()
    if(sql.startsWith('SELECT id FROM connect_whatsapp_connections'))return result([{id:'connection-a'}])
    if(sql.startsWith('INSERT INTO connect_whatsapp_messages')){if(inserted)return result();inserted=true;return result([{id:args[0]}])}
    if(sql.includes('AS ready'))return result([{ready:true}])
    if(sql.startsWith('UPDATE whatsapp_notification_contacts')){assert.equal(args[0],'connection-a');assert.equal(args[1],'919876543210');assert.equal(args[2].getTime()%1000,0,'Use the signed event time rather than receipt time');revoked++;return result()}
    if(sql.startsWith('UPDATE whatsapp_notification_outbox'))return result()
    throw Error('Unexpected STOP SQL '+sql)
  }
  ;(pool as any).query=query;(pool as any).connect=async()=>({query,release(){}})
  const payload=JSON.stringify({object:'whatsapp_business_account',entry:[{id:'100',changes:[{field:'messages',value:{metadata:{phone_number_id:'200'},messages:[{id:'wamid.stop',from:'919876543210',timestamp:String(Math.floor(Date.now()/1000)),type:'text',text:{body:'STOP'}}]}}]}]})
  function event(valid:boolean){const req:any=Readable.from([Buffer.from(payload)]);req.method='POST';req.url='/api/connect/whatsapp/webhook';req.headers={'content-type':'application/json','content-length':String(Buffer.byteLength(payload)),'x-hub-signature-256':'sha256='+createHmac('sha256',valid?process.env.WHATSAPP_APP_SECRET!:'invalid').update(payload).digest('hex')};return createEvent(req,{setHeader(){}} as any)}
  try{await assert.rejects(webhookHandler(event(false)),{statusCode:401});assert.equal(revoked,0);await webhookHandler(event(true));assert.equal(revoked,1);await webhookHandler(event(true));assert.equal(revoked,1)}
  finally{pool.query=originalQuery;pool.connect=originalConnect;if(secret===undefined)delete process.env.WHATSAPP_APP_SECRET;else process.env.WHATSAPP_APP_SECRET=secret}
})
test('scheduled reminders use India dates, catch up within expiry, and suppress ancient reminders',()=>{
  const f=fact('occurrence',{status:'DUE',productStatus:'ACTIVE',productId:'unit',dueOn:'2026-11-25',agreementStatus:'ACTIVE'})
  const events=planNotifications(f,undefined,now,activated)
  assert.equal(events[0].availableAt,'2026-11-18T03:30:00.000Z')
  assert.equal(events.length,3)
  assert.equal(types(fact('occurrence',{...f.state,dueOn:'2020-01-01'})).length,0)
})
test('fresh state cancels obsolete payment, appointment, maintenance, quote and coverage messages',()=>{
  for(const [type,state,changes]of [
    ['bill',{total:100,balance:100,dueDate:'2026-11-18'},{balance:0}],
    ['occurrence',{status:'DUE',productStatus:'ACTIVE',agreementStatus:'ACTIVE',dueOn:'2026-11-18',productId:'unit'},{productStatus:'RETURNED'}],
    ['agreement',{status:'ACTIVE',productStatus:'ACTIVE',startsOn:'2026-11-18',endsOn:'2026-11-25',productId:'unit'},{productStatus:'REPLACED'}],
    ['job',{status:'SCHEDULED',appointmentOn:'2026-11-19T04:30:00Z',assignedTo:'staff'},{status:'CANCELLED'}],
    ['installation',{status:'SCHEDULED',productStatus:'ACTIVE',appointmentOn:'2026-11-19T04:30:00Z'},{installedOn:'2026-11-18'}],
    ['quote',{status:'SENT',revision:'1'},{revision:'2'}],
  ] as any[]){const f=fact(type,state),e=planNotifications(f,undefined,now,activated).filter(e=>!['sale_created'].includes(e.type))[0];assert(e,type);assert.equal(notificationStillRelevant(e,fact(type,{...state,...changes}),now),false,type)}
})
test('template/category validation rejects foreign formats and feedback without its marketing template',()=>{
  const template={status:'APPROVED',category:'UTILITY',components:[{type:'BODY',text:'Hello {{1}}, {{2}} update: {{3}}. {{4}}'}]}
  assert.equal(validateNotificationTemplate(template,'sale_created'),template)
  assert.throws(()=>validateNotificationTemplate(template,'feedback'))
  for(const t of [{...template,status:'PENDING'},{...template,components:[{type:'BODY',text:'Hello {{name}}'}]},{...template,components:[...template.components,{type:'HEADER',format:'DOCUMENT'}]}])assert.throws(()=>validateNotificationTemplate(t,'sale_created'))
  assert.throws(()=>normalizeNotificationRules({sale_created:{enabled:true,templateId:'foreign/path'}}))
})
test('collector distinguishes invoice balance, service invoices and physical-unit states',()=>{
  const row={source:{id:'bill',client_id:'client',created_at:'2026-11-18T02:00:00Z',payment_method:'Split',grand_total:100,split_payments:[{method:'Cash',amount:40},{method:'Credit',amount:60}],due_date:'2026-12-01'},collected:10,service_job_id:'job'}
  const f=notificationFact('bill',row);assert.equal(f.state.balance,50);assert.equal(f.state.serviceJobId,'job');assert.equal(f.state.dueDate,'2026-12-01')
  const receipt=notificationFact('payment',{source:{id:'payment',status:'POS_CREDIT_RECEIPT',amount:10,bill_id:'bill'},bill:row.source,collected:10})
  assert.equal(receipt.clientId,'client');assert.equal(receipt.fields.balance,'50')
  assert.equal(notificationFact('unit',{source:{id:'unit',status:'RETURNED'}}).state.status,'RETURNED')
  assert.equal(notificationFact('bill',{...row,source:{...row.source,created_at:'2026-11-18T02:00:00'}}).createdAt,'2026-11-18T02:00:00.000Z')
})

test('manual-only policy blocks every automation entry before database or Meta access',async()=>{
  const originalQuery=pool.query,originalConnect=pool.connect,originalFetch=globalThis.fetch
  let sideEffects=0
  const forbidden=()=>{sideEffects++;throw Error('Unexpected side effect')}
  ;(pool as any).query=forbidden;(pool as any).connect=forbidden;globalThis.fetch=forbidden as any
  try{
    await assert.rejects(scanNotifications('company-a'),{statusCode:409})
    await assert.rejects(deliverNotification('company-a','queued-message'),{statusCode:409})
    await assert.rejects(processNotifications('company-a'),{statusCode:409})
    await assert.rejects(saveNotificationSettings('company-a','admin',{enabled:true}),{statusCode:409})
    await enqueueQuoteNotification({query:forbidden as any},'company-a',{id:'quote'})
    assert.equal(sideEffects,0)
  }finally{pool.query=originalQuery;pool.connect=originalConnect;globalThis.fetch=originalFetch}
})

test('cron acknowledges authorized schedules without processing or sending messages',async()=>{
  const previous=process.env.CRON_SECRET
  process.env.CRON_SECRET='test-only-cron-secret-32-characters'
  const event=(authorization?:string)=>{
    const req:any=Readable.from([]);req.method='GET';req.url='/api/cron/whatsapp-notifications';req.headers=authorization?{authorization}:{}
    return createEvent(req,{setHeader(){}} as any)
  }
  try{
    await assert.rejects(cronHandler(event()),{statusCode:401})
    assert.deepEqual(await cronHandler(event('Bearer '+process.env.CRON_SECRET)),{disabled:true,manualOnly:true,results:[]})
  }finally{if(previous===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=previous}
})
