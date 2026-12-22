import { createError, getHeader, getQuery, getRequestURL, setHeader, type H3Event } from 'h3'
import { assertCompanyAccess } from '../../../../../../server/utils/companyRequestScope'
import { crmPermissionKeys, legacyCrmPermissions, type CrmPermission } from '../../../../utils/crm-permissions'
import { readSalesGrants } from '../../../../../erp/server/features/erp/billing/sales-access'

export type CrmActor={companyId:string;userId:string;role:string;manager:boolean;permissions?:CrmPermission[]}
export async function crmActor(event:H3Event):Promise<CrmActor>{
  const session=await requireAuthSession(event)
  const companyId=getHeader(event,'x-company-id')||getQuery(event).companyId||session.data.companyId
  if(typeof companyId!=='string')throw createError({statusCode:400,statusMessage:'Select one CRM company.'})
  await assertCompanyAccess(event,companyId)
  if(event.method!=='GET'&&getHeader(event,'origin')!==getRequestURL(event).origin)throw createError({statusCode:403,statusMessage:'Open CRM from this Markit site before saving.'})
  const grant=(await readSalesGrants(event,[companyId])).get(companyId)
  const permissions=crmPermissionKeys.filter(action=>grant?.actions.includes(action))
  if(!grant||!permissions.length)throw crmError('CRM access is required in this branch.',403)
  setHeader(event,'Cache-Control','no-store')
  return {companyId,userId:grant.userId,role:grant.role,manager:permissions.includes('editCrmTeamRecords'),permissions}
}
export function crmAllows(actor:CrmActor,action:CrmPermission){return (actor.permissions??legacyCrmPermissions(actor.role)).includes(action)}
export function crmRequireAccess(actor:CrmActor,...actions:CrmPermission[]){
  if(!actions.every(action=>crmAllows(actor,action)))throw crmError('Your CRM permissions do not allow this action in this branch.',403)
}
export function crmCanEdit(actor:CrmActor,row:any){return crmAllows(actor,'editCrmTeamRecords')||row.owner_id===actor.userId||row.created_by===actor.userId}
export async function requireClientDirectoryAccess(event:H3Event,companyId:string,write=false){
  const grant=(await readSalesGrants(event,[companyId])).get(companyId)
  if(!grant||(grant.apps?.includes('crm')&&(!grant.actions.includes('viewCrmClients')||write&&!grant.actions.includes('editCrmClients')))){
    throw crmError('Client directory access is required in this branch.',403)
  }
}
export const crmError=(message:string,statusCode=400)=>createError({statusCode,statusMessage:message.replace(/[\r\n]/g,' ')})
export const crmInput=<T>(work:()=>T):T=>{try{return work()}catch(error:any){throw crmError(error.message)}}
