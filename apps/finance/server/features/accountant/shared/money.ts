import { z } from 'zod';
import { accountantPrisma as db, context, logActivity } from './context';
import { Router, requireAuth, rbac, badRequest, notFound } from './router';
import { ensureDefaults } from './accounts';
import { assertAccountingDateUnlocked, validatePosting } from './posting';
import { listMoneySources, syncMoneySource } from './money-source';
import { findCompanyParties, partyKindSchema, searchCompanyParties } from './party-directory';

export const moneyRouter = Router();
moneyRouter.use(requireAuth, rbac('ACCOUNT', 'WRITE'));
const sources = ['MONEY_RECEIVE', 'MONEY_PAY', 'LEGACY_MONEY_RECEIVE', 'LEGACY_MONEY_PAY'];
async function moneyScope() {
 const imports=await db.auditLog.findMany({where:{resource:'transaction-history-import',action:'imported'}});
 return {OR:[{sourceType:{in:sources}},{id:{in:imports.map((a:any)=>a.after?.journalId).filter(Boolean)}}]};
}
const include = { lines: { where: { deletedAt: null }, include: { account: { select: { name: true, accountType: true } } } }, reversals: { where: { deletedAt: null }, select: { id: true, entryNumber: true } } };
const schema = z.object({
  requestId: z.string().uuid(), direction: z.enum(['RECEIVE', 'PAY']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  moneyAccountId: z.string().min(1), purposeAccountId: z.string().min(1).optional(),
  amount: z.coerce.number().positive(), reference: z.string().trim().max(100).default(''),
  note: z.string().trim().max(1000).default(''),
  party: z.object({ kind: partyKindSchema, id: z.string().min(1) }),
});
async function clearingAccount() {
  const existing = await db.accountingAccount.findFirstIncludingDeleted({ where: { code: 'MONEY-CLEARING' } });
  if (existing) {
    if (existing.deletedAt || !existing.isActive || existing.category !== 'EQUITY' || existing.accountType !== 'EQUITY') throw badRequest('The Receive / Pay money clearing account must be active');
    return existing;
  }
  return db.accountingAccount.create({ data: { code: 'MONEY-CLEARING', name: 'Receive / Pay clearing', category: 'EQUITY', accountType: 'EQUITY', currency: (await db.company.findUnique()).currency, isSystem: true, description: 'Shared balancing ledger for standalone Receive / Pay documents. Entries retain person links and references without settling other source documents.' } });
}
moneyRouter.get('/options', async (req, res) => {
  await ensureDefaults(context().companyId);
  res.json({ accounts: await db.accountingAccount.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
    people: req.query.includePeople === 'false' ? [] : (await findCompanyParties()).map(({ id, name, kind }) => ({ id, name, kind })),
    currency: (await db.company.findUnique()).currency });
});
moneyRouter.get('/people', async (req, res) => {
  res.json(await searchCompanyParties(req.query));
});
moneyRouter.get('/', async (req, res) => {
  const { page, search } = z.object({page:z.coerce.number().int().min(1).default(1),search:z.string().trim().max(100).default('')}).parse(req.query);
  res.json(await listMoneySources(page, search));
});
moneyRouter.post('/', async (req, res) => {
  const b = schema.parse(req.body), c = context().companyId;
  const date = new Date(b.date+'T00:00:00.000Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==b.date) throw badRequest('Select a valid date');
  // Check retries before account resolution so a recorded request cannot create
  // another clearing account or depend on subsequent account/person changes.
  const canonical=JSON.stringify(b);
  const existing=await db.manualJournal.findFirst({where:{sourceType:{in:sources},sourceId:b.requestId},include});
  if(existing){
    const audit=await db.auditLog.findFirst({where:{resource:'money-entry',resourceId:existing.id,action:'created'}});
    if(audit?.after?.request!==canonical) throw badRequest('This request was already used for another entry');
    await syncMoneySource(existing.id);res.json(existing);return;
  }
  const accounts = await db.accountingAccount.findMany({where:{id:{in:[b.moneyAccountId,...(b.purposeAccountId ? [b.purposeAccountId] : [])]},isActive:true}});
  const money = accounts.find((a:any)=>a.id===b.moneyAccountId);
  if (!money) throw badRequest('Choose an active account belonging to this company');
  if (!['CASH','BANK'].includes(money.accountType)) throw badRequest('Select a cash or bank account');
  const [person] = await findCompanyParties({ ...b.party, limit: 1 });
  if (!person) throw badRequest('Selected person does not belong to this company');
  // Preserve compatibility with previously submitted explicit-account requests.
  // New forms carry only the money account, linked person and reference.
  const purpose=b.purposeAccountId ? accounts.find((a:any)=>a.id===b.purposeAccountId) : await clearingAccount();
  if (!purpose) throw badRequest('Choose active accounts belonging to this company');
  if (money.id===purpose.id) throw badRequest('Choose different money and purpose accounts');
  if (['CASH','BANK'].includes(purpose.accountType)) throw badRequest('Use Transfers to move money between cash and bank accounts');
  if (['ACCOUNTS_RECEIVABLE','ACCOUNTS_PAYABLE'].includes(purpose.accountType) && !b.party) throw badRequest('Select the person this outstanding amount belongs to');
  const dimensions:any = person ? person.kind==='distributor' ? {distributorId:person.id} : person.kind==='contact' ? {partyId:person.id} : {sourceParties:{[person.kind]:{id:person.id,name:person.name}}} : {};
  const lines=[{accountId:money.id,side:b.direction==='RECEIVE'?'DEBIT':'CREDIT',amount:b.amount,...dimensions},
    {accountId:purpose.id,side:b.direction==='RECEIVE'?'CREDIT':'DEBIT',amount:b.amount,...dimensions}];
  await validatePosting(lines,date,c);
  await assertAccountingDateUnlocked(c,date,'BANKING');
  const prefix=b.direction==='RECEIVE'?'RCV':'PAY';
  const journal=await db.manualJournal.create({data:{companyId:c,entryNumber:`${prefix}-${String(await db.manualJournal.count({})+1).padStart(6,'0')}`,
    journalDate:date,referenceNumber:b.reference||null,notes:b.note || (b.direction==='RECEIVE'?'Money received':'Money paid'),currency:(await db.company.findUnique()).currency,
    total:b.amount,status:'PUBLISHED',publishedAt:new Date(),createdById:context().userId,isSystemGenerated:true,
    sourceType:`MONEY_${b.direction}`,sourceId:b.requestId,lines:{create:lines.map(line=>({...line,companyId:c,description:person?`${person.kind}: ${person.name}`:null}))}},include});
  await logActivity({companyId:c,userId:context().userId,action:'created',resource:'money-entry',resourceId:journal.id,meta:{request:canonical}});
  await syncMoneySource(journal.id);
  res.status(201).json(journal);
});
const withdrawMoneyEntry: Parameters<typeof moneyRouter.post>[1] = async (req,res)=>{
  const {date:rawDate}=z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()}).parse(req.body);
  const c=context().companyId;
  const original=await db.manualJournal.findFirstIncludingDeleted({where:{id:req.params.id,...await moneyScope()},include});
  if(!original) throw notFound('Money entry');
  if(original.reversals.length){res.json(original.reversals[0]);return;}
  if(original.deletedAt){res.json(original);return;}
  if(original.status!=='PUBLISHED' || original.reversedFromId) throw badRequest('Only original posted entries can be removed');
  if(rawDate){
    const date=new Date(rawDate+'T00:00:00.000Z');
    if(!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==rawDate || date<original.journalDate)
      throw badRequest('Use a valid correction date on or after the original entry');
    await assertAccountingDateUnlocked(c,date);await assertAccountingDateUnlocked(c,date,'BANKING');
  }
  await assertAccountingDateUnlocked(c,original.journalDate);
  await assertAccountingDateUnlocked(c,original.journalDate,'BANKING');
  const withdrawn=await db.manualJournal.update({where:{id:original.id},data:{deletedAt:new Date()}});
  await syncMoneySource(original.id);
  await logActivity({companyId:c,userId:context().userId,action:'withdrawn',resource:'money-entry',resourceId:original.id,meta:{correctionDate:rawDate}});
  res.json(withdrawn);
};
moneyRouter.post('/:id/withdraw', withdrawMoneyEntry);
moneyRouter.post('/:id/reverse', withdrawMoneyEntry);

async function editableMoney(id: string) {
  const journal = await db.manualJournal.findFirst({ where: { id, ...await moneyScope() }, include });
  if (!journal) throw notFound('Money entry');
  if (journal.reversedFromId || journal.reversals.length) throw badRequest('Reversed entries cannot be edited or deleted');
  if (Number(journal.exchangeRate ?? 1)!==1 || journal.currency!==(await db.company.findUnique()).currency)
    throw badRequest('Foreign-currency entries must be reversed and corrected in their original currency');
  if (!['MONEY_RECEIVE','MONEY_PAY'].includes(journal.sourceType) ||
    await db.auditLog.findFirst({where:{resource:'transaction-history-import',action:'imported',after:{path:['journalId'],equals:id}}}))
    throw badRequest('Imported entries are preserved as history. Reverse this entry and record a correction.');
  await assertAccountingDateUnlocked(context().companyId,journal.journalDate);
  await assertAccountingDateUnlocked(context().companyId,journal.journalDate,'BANKING');
  return journal;
}

moneyRouter.patch('/:id', async (req,res)=>{
  const original = await editableMoney(req.params.id), b = schema.parse(req.body), c = context().companyId;
  const date = new Date(b.date+'T00:00:00.000Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==b.date) throw badRequest('Select a valid date');
  const money = await db.accountingAccount.findFirst({where:{id:b.moneyAccountId,isActive:true}});
  if (!money || !['CASH','BANK'].includes(money.accountType)) throw badRequest('Select an active cash or bank account');
  const purposeId = original.lines.find((line:any)=>!['CASH','BANK'].includes(line.account.accountType))?.accountId;
  if (!purposeId || (b.purposeAccountId && b.purposeAccountId!==purposeId)) throw badRequest('Keep the original balancing account');
  const [person] = await findCompanyParties({ ...b.party, limit: 1 });
  if (!person) throw badRequest('Selected person does not belong to this company');
  const dimensions:any = person.kind==='distributor' ? {distributorId:person.id} : person.kind==='contact' ? {partyId:person.id}
    : {sourceParties:{[person.kind]:{id:person.id,name:person.name}}};
  const lines = [{accountId:money.id,side:b.direction==='RECEIVE'?'DEBIT':'CREDIT',amount:b.amount,...dimensions},
    {accountId:purposeId,side:b.direction==='RECEIVE'?'CREDIT':'DEBIT',amount:b.amount,...dimensions}];
  await validatePosting(lines,date,c);await assertAccountingDateUnlocked(c,date,'BANKING');
  await db.manualJournalLine.deleteMany({where:{journalId:original.id}});
  const journal = await db.manualJournal.update({where:{id:original.id},data:{journalDate:date,sourceType:`MONEY_${b.direction}`,
    total:b.amount,referenceNumber:b.reference||null,notes:b.note || (b.direction==='RECEIVE'?'Money received':'Money paid'),
    lines:{create:lines.map(line=>({...line,companyId:c,description:`${person.kind}: ${person.name}`}))}},include});
  await syncMoneySource(original.id);
  await logActivity({companyId:c,userId:context().userId,action:'edited',resource:'money-entry',resourceId:original.id,
    meta:{before:{date:original.journalDate,amount:String(original.total),reference:original.referenceNumber},request:JSON.stringify(b)}});
  res.json(journal);
});

moneyRouter.delete('/:id', async (req,res)=>{
  const original = await editableMoney(req.params.id), c = context().companyId;
  await db.manualJournal.update({where:{id:original.id},data:{deletedAt:new Date()}});
  await syncMoneySource(original.id);
  await logActivity({companyId:c,userId:context().userId,action:'deleted',resource:'money-entry',resourceId:original.id,
    meta:{entryNumber:original.entryNumber,amount:String(original.total)}});
  res.json({ok:true});
});
