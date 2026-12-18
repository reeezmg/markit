import { appendCompanyWhere } from '~/utils/companyWhere';
import { Prisma } from '@prisma/client';
import { createError } from 'h3';
import { z } from 'zod';
import { productCollectionPreference } from '~/utils/product-collection-preference';
import { prisma } from '~/server/prisma';
import { prepareItemStockWrite } from './item-stock-write';

const models = new Map(Prisma.dmmf.datamodel.models.map(m => [m.name, m]));
const delegateName = (name: string) => name[0].toLowerCase() + name.slice(1);
const owned = (name: string) => models.get(name)?.fields.some(f => f.name === 'companyId');
const ownershipParent = (name: string) => owned(name) ? undefined : models.get(name)?.fields.find(f =>
  f.kind === 'object' && !f.isList && (f.isRequired || (name === 'BillHistory' && f.name === 'bill')) && owned(f.type) && f.relationFromFields?.length === 1);
const reads = new Set(['findMany', 'findFirst', 'findUnique', 'findFirstOrThrow', 'findUniqueOrThrow', 'count', 'aggregate', 'groupBy']);
const writes = new Set(['create', 'createMany', 'update', 'updateMany', 'delete', 'deleteMany', 'upsert']);
const legacyArchives = new Set(['AccountLedgerEntry', 'MoneyTransaction', 'AccountTransfer', 'Investment', 'BankAccount', 'CashAccount']);
const archiveMutations = new Set([...writes, 'createManyAndReturn', 'updateManyAndReturn']);
const financialSources = new Set(['Bill','Entry','Payment','DistributorCredit','Item']);
const quoteSources = new Set(['Quote','QuoteItem','QuoteCustomFieldValue','SalesOrder','SalesOrderItem']);
for (const model of ['RecurringInvoice','RecurringInvoiceOccurrence','RetainerInvoice','RetainerEvent']) quoteSources.add(model);
const quoteWriteDenied = () => createError({statusCode:409,statusMessage:'Use the quote APIs or sales order APIs and their Preference drawer to change documents or workflow settings'});
const archiveWriteDenied = () => createError({ statusCode: 410, statusMessage: 'Legacy Accounts is read-only. Use Accountant for new financial entries.' });
const billFinanceFields = new Set(['paymentMethod','paymentStatus','splitPayments','grandTotal','subtotal','tax','discount','discountType','adjustment','couponValue','originalGrandTotal','originalSubtotal','originalDiscount','createdAt','paidAt','invoiceNumber','currency','accountId','account','clientId','client','creditUserId','creditUser','entries','payments','deleted','precedence','type','isMarkit','companyId','company']);
const sourceWriteDenied = () => createError({statusCode:409,statusMessage:'Use the bill source API or dated credit receipts for financial changes'});
for (const field of ['invoiceCode','dueDate','invoicePaymentTerms','subject','notes','termsAndConditions']) billFinanceFields.add(field);
const denied = () => createError({ statusCode: 403, statusMessage: 'Record or related data belongs to another company' });
const userIdentityWriteDenied = () => createError({ statusCode: 409, statusMessage: 'Use registration or the Users page to create or reuse an email account' });

// The Product Inputs save may update this presentation preference atomically with the other inputs.
const collectionPreferenceKey = z.object({
  pageName: z.literal(productCollectionPreference.pageName),
  key: z.literal(productCollectionPreference.key),
});
const collectionPreferenceMutation = z.object({
  upsert: z.object({
    where: z.object({ companyId_pageName_key: collectionPreferenceKey.extend({ companyId: z.string() }).strict() }).strict(),
    create: collectionPreferenceKey.extend({ value: z.boolean() }).strict(),
    update: z.object({ value: z.boolean(), active: z.literal(true) }).strict(),
  }).strict(),
}).strict();

function scopeRelations(modelName: string, args: any, ids: string[]): any {
  const result = { ...args };
  for (const operation of ['include', 'select']) {
    if (!args[operation]) continue;
    result[operation] = { ...args[operation] };
    for (const field of models.get(modelName)?.fields.filter(f => f.kind === 'object') ?? []) {
      const selected = args[operation][field.name];
      if (!selected) continue;
      let nested = selected === true ? {} : selected;
      if (field.isList && owned(field.type)) nested = { ...nested, where: { AND: [nested.where ?? {}, { companyId: { in: ids } }] } };
      result[operation][field.name] = selected === true && !Object.keys(nested).length ? true : scopeRelations(field.type, nested, ids);
    }
  }
  return result;
}

async function validateData(modelName: string, data: any, ids: string[], parentCompany?: string, db: any = prisma, creating = true, collectionCompany?: string): Promise<void> {
  if (!data) return;
  if (legacyArchives.has(modelName)) throw archiveWriteDenied();
  if (modelName === 'Payment' || modelName === 'Entry') throw sourceWriteDenied();
  if (Array.isArray(data)) { for (const row of data) await validateData(modelName, row, ids, parentCompany, db, creating); return; }
  // Identity creation belongs to the locked email-reuse APIs, including nested writes.
  if (modelName === 'User' && (creating || data.email !== undefined || data.id !== undefined)) throw userIdentityWriteDenied();
  if (modelName === 'GeneralPreference' && (data.pageName?.set ?? data.pageName) === 'sales-workflow') throw createError({ statusCode: 409, statusMessage: 'Use Company & Branches settings to change workflows.' });
  if (modelName === 'GeneralPreference' && (data.pageName?.set ?? data.pageName) === 'sidebar-navigation') throw createError({ statusCode: 409, statusMessage: 'Use Settings > Sidebar to change sidebar selections.' });
  if (quoteSources.has(modelName) || (modelName === 'GeneralPreference' && ['quotes','sales-orders','invoices','sales'].includes(data.pageName?.set ?? data.pageName))) throw quoteWriteDenied();
  if (modelName === 'Item') prepareItemStockWrite(data, creating);
  if (modelName === 'DistributorCredit') {
    const poId = typeof data.purchaseOrderId === 'object' ? data.purchaseOrderId?.set : data.purchaseOrderId;
    if (poId != null || (data.purchaseOrder && !data.purchaseOrder.disconnect)) {
      throw createError({statusCode:409,statusMessage:'Purchase orders are their own source. Add Credit entries must be standalone.'});
    }
  }
  if (modelName === 'Bill' && Object.keys(data).some(k => billFinanceFields.has(k))) throw sourceWriteDenied();
  const linkedCompany = Object.values(data).flatMap((value: any) => Object.values(value?.connect ?? {}))
    .find((value: any) => value && typeof value === 'object' && typeof value.companyId === 'string') as any;
  const companyId = data.companyId?.set ?? data.companyId ?? data.company?.connect?.id ?? linkedCompany?.companyId ?? parentCompany;
  if (companyId && (typeof companyId !== 'string' || !ids.includes(companyId))) throw denied();
  for (const field of models.get(modelName)?.fields ?? []) {
    if (field.kind !== 'object' || !data[field.name]) continue;
    const relation = data[field.name];
    if (['RecurringInvoice','RecurringInvoiceOccurrence','RetainerInvoice','RetainerEvent'].includes(field.type) &&
      ['create','createMany','update','updateMany','upsert','connectOrCreate','connect','disconnect','set','delete','deleteMany'].some(operation => relation[operation])) throw sourceWriteDenied();
    if (quoteSources.has(field.type) && ['create','createMany','update','updateMany','upsert','connectOrCreate','delete','deleteMany','set','disconnect'].some(operation => relation[operation])) throw quoteWriteDenied();
    if (field.type === 'GeneralPreference' && ['update','updateMany','upsert','delete','deleteMany'].some(operation => relation[operation])) {
      const collection = collectionPreferenceMutation.safeParse(relation);
      if (!collectionCompany || !collection.success || collection.data.upsert.where.companyId_pageName_key.companyId !== collectionCompany) throw quoteWriteDenied();
    }
    if (modelName === 'PurchaseOrder' && field.type === 'DistributorCredit'
      && ['create','createMany','connect','connectOrCreate','set','upsert'].some(operation => relation[operation])) {
      throw createError({statusCode:409,statusMessage:'Purchase orders cannot create or link credits. Use standalone Add Credit.'});
    }
    if (field.type === 'Bill' && ['create','createMany','upsert','connectOrCreate'].some(k=>relation[k])) throw sourceWriteDenied();
    if (['Bill','Entry','Payment'].includes(field.type) && ['connect','delete','deleteMany','disconnect','set'].some(k=>relation[k])) throw sourceWriteDenied();
    if (legacyArchives.has(field.type) && ['create', 'createMany', 'update', 'updateMany', 'upsert', 'connectOrCreate', 'delete', 'deleteMany'].some(operation => relation[operation])) throw archiveWriteDenied();
    if (field.type === 'Company') {
      if (['create', 'createMany', 'update', 'updateMany', 'upsert', 'connectOrCreate', 'delete', 'deleteMany'].some(operation => relation[operation])) {
        throw createError({ statusCode: 409, statusMessage: 'Use company settings or Company & Branches to change a company' });
      }
      if (relation.connect?.id && !ids.includes(relation.connect.id)) throw denied();
      continue;
    }
    for (const key of ['connect', 'set', 'disconnect', 'delete']) {
      const value = relation[key];
      if (!value || typeof value === 'boolean') continue;
      for (const where of Array.isArray(value) ? value : [value]) {
        if (!owned(field.type)) continue;
        const row = await (db as any)[delegateName(field.type)].findUnique({ where, select: { companyId: true } });
        if (!row || !ids.includes(row.companyId) || (companyId && row.companyId !== companyId)) throw denied();
      }
    }
    if (relation.create) await validateData(field.type, relation.create, ids, companyId, db);
    if (relation.createMany?.data) await validateData(field.type, relation.createMany.data, ids, companyId, db);
    if (relation.update) for (const value of Array.isArray(relation.update) ? relation.update : [relation.update]) {
      const update = value.data ?? value;
      const destination = update.companyId?.set ?? update.companyId ?? update.company?.connect?.id;
      if (destination && destination !== companyId) {
        throw createError({ statusCode: 409, statusMessage: 'Use a confirmed company transfer to change ownership' });
      }
      if (value.where && owned(field.type)) {
        const row = await db[delegateName(field.type)].findUnique({ where: value.where, select: { companyId: true } });
        if (!row || !ids.includes(row.companyId) || (companyId && row.companyId !== companyId)) throw denied();
      }
      await validateData(field.type, value.data ?? value, ids, companyId, db, false);
    }
    for (const operation of ['connectOrCreate', 'upsert']) {
      for (const value of relation[operation] ? (Array.isArray(relation[operation]) ? relation[operation] : [relation[operation]]) : []) {
        if (value.where && owned(field.type)) {
          const row = await db[delegateName(field.type)].findUnique({ where: value.where, select: { companyId: true } });
          if (row && (!ids.includes(row.companyId) || (companyId && row.companyId !== companyId))) throw denied();
        }
        if (value.update?.companyId !== undefined || value.update?.company) throw createError({ statusCode: 409, statusMessage: 'Use a confirmed company transfer to change ownership' });
        await validateData(field.type, value.create, ids, companyId, db);
        await validateData(field.type, value.update, ids, companyId, db, false);
      }
    }
    for (const operation of ['updateMany', 'deleteMany']) {
      for (const value of relation[operation] ? (Array.isArray(relation[operation]) ? relation[operation] : [relation[operation]]) : []) {
        if (value.data?.companyId !== undefined || value.data?.company) throw createError({ statusCode: 409, statusMessage: 'Use a confirmed company transfer to change ownership' });
        // Prisma confines nested bulk operations to the already-authorized parent.
        // Querying this filter globally would reject valid `where: {}` updates.
        await validateData(field.type, value.data, ids, companyId, db, false);
      }
    }
  }
  for (const relation of models.get(modelName)?.fields.filter(f => f.kind === 'object' && f.relationFromFields?.length === 1) ?? []) {
    const scalar = relation.relationFromFields![0];
    const id = data[scalar]?.set ?? data[scalar];
    if (!id || relation.type === 'Company' || !owned(relation.type)) continue;
    const row = await (db as any)[delegateName(relation.type)].findUnique({ where: { [relation.relationToFields![0]]: id }, select: { companyId: true } });
    if (!row || !ids.includes(row.companyId) || (companyId && row.companyId !== companyId)) throw denied();
  }
}

/** Restrict access, never broaden explicit filters. */
export function scopeOrganizationModelReads<T extends object>(client: T, activeId: string, ids: string[]): T {
  return new Proxy(client, {
    get(target, key, receiver) {
      const delegate = Reflect.get(target, key, receiver);
      const model = [...models.values()].find(m => delegateName(m.name) === key);
      if (!model || !delegate) return delegate;
      return new Proxy(delegate, {
        get(targetDelegate, operation, innerReceiver) {
          const method = Reflect.get(targetDelegate, operation, innerReceiver);
          if (typeof operation !== 'string' || typeof method !== 'function' || (!reads.has(operation) && !writes.has(operation) && !((legacyArchives.has(model.name) || financialSources.has(model.name) || quoteSources.has(model.name) || model.name === 'GeneralPreference' || model.name === 'User') && archiveMutations.has(operation)))) return method;
          return async (args: any = {}) => {
            if (model.name === 'User' && (['create','createMany','createManyAndReturn','upsert','updateManyAndReturn'].includes(operation) || args.data?.email !== undefined || args.data?.id !== undefined)) throw userIdentityWriteDenied();
            if (quoteSources.has(model.name) && archiveMutations.has(operation)) throw quoteWriteDenied();
            if (model.name === 'GeneralPreference' && ['createManyAndReturn','updateManyAndReturn'].includes(operation)) throw quoteWriteDenied();
            if (legacyArchives.has(model.name) && archiveMutations.has(operation)) throw archiveWriteDenied();
            if (model.name === 'BillHistory' && writes.has(operation)) {
              throw createError({ statusCode: 409, statusMessage: 'Bill history is read-only. Use the bill source API.' });
            }
            if (model.name === 'Company' && writes.has(operation) && [args.data, args.create, args.update].some(data =>
              data && ['isHeadOffice', 'parentCompanyId', 'parentCompany', 'branches'].some(field => field in data))) {
              throw createError({ statusCode: 409, statusMessage: 'Use Company & Branches to change the organization structure' });
            }
            if (['Payment','Entry'].includes(model.name) && archiveMutations.has(operation)) throw sourceWriteDenied();
            if (financialSources.has(model.name) && ['createManyAndReturn','updateManyAndReturn'].includes(operation)) {
              if (model.name === 'Item') throw createError({ statusCode: 409, statusMessage: 'Use product forms to create or edit stock' });
              throw sourceWriteDenied();
            }
            if (model.name === 'Bill' && ['delete','deleteMany','create','createMany','upsert'].includes(operation)) throw sourceWriteDenied();
            const run = async (db: any) => {
            let owner: string | undefined;
            const isOwned = owned(model.name);
            const parent = ownershipParent(model.name);
            if (writes.has(operation)) {
              if (model.name === 'GeneralPreference') {
                const where = args.where?.companyId_pageName_key ?? args.where ?? {};
                if (['update','updateMany','delete','deleteMany','upsert'].includes(operation)) {
                  const rows = await db.generalPreference.findMany({ where: appendCompanyWhere(where, {companyId:{in:ids}}), select: {pageName:true} });
                  if (rows.some((row:any) => row.pageName === 'sales-workflow')) throw createError({ statusCode: 409, statusMessage: 'Use Company & Branches settings to change workflows.' });
                  if (rows.some((row:any) => row.pageName === 'sidebar-navigation')) throw createError({ statusCode: 409, statusMessage: 'Use Settings > Sidebar to change sidebar selections.' });
                  if (rows.some((row:any) => ['quotes','sales-orders','invoices','sales'].includes(row.pageName))) throw quoteWriteDenied();
                }
              }
              if (model.name === 'CompanyUser' && ['update', 'delete', 'updateMany', 'deleteMany', 'upsert'].includes(operation)) {
                const members = await db.companyUser.findMany({ where: { AND: [(args.where?.companyId_userId ?? args.where ?? {}), { companyId: { in: ids } }] } });
                const change = args.data ?? args.update ?? {};
                const removing = operation.startsWith('delete') || (change.deleted?.set ?? change.deleted) === true || (change.status?.set ?? change.status) === false || ((change.role?.set ?? change.role) && (change.role?.set ?? change.role) !== 'admin');
                if (removing) for (const companyId of [...new Set(members.map((m: any) => m.companyId))].sort()) {
                  await db.$queryRawUnsafe('SELECT id FROM companies WHERE id=$1 FOR UPDATE', companyId);
                  const admins = await db.companyUser.count({ where: { companyId, role: 'admin', status: true, deleted: false } });
                  const removed = members.filter((m: any) => m.companyId === companyId && m.role === 'admin' && m.status && !m.deleted).length;
                  if (removed && admins <= removed) throw createError({ statusCode: 409, statusMessage: 'At least one active admin must remain in this company' });
                }
              }
              if (operation === 'updateMany' && (args.data?.companyId !== undefined || args.data?.company)) {
                throw createError({ statusCode: 409, statusMessage: 'Use a confirmed company transfer to change ownership' });
              }
              if ((isOwned || parent) && args.where && !operation.endsWith('Many')) {
                const existing = await (db as any)[key].findUnique({ where: args.where, select: isOwned ? { companyId: true } : { [parent!.name]: { select: { companyId: true } } } });
                owner = isOwned ? existing?.companyId : existing?.[parent!.name]?.companyId;
                if (existing && (!owner || !ids.includes(owner))) throw denied();
                const update = args.data ?? args.update;
                const destination = update?.companyId?.set ?? update?.companyId ?? update?.company?.connect?.id;
                if (owner && destination && owner !== destination) throw createError({ statusCode: 409, statusMessage: 'Preview and confirm the company transfer first' });
              }
              if (!owner && parent) {
                const data = args.data ?? args.create;
                const parentId = data?.[parent.relationFromFields![0]] ?? data?.[parent.name]?.connect?.id;
                if (parentId) {
                  const record = await db[delegateName(parent.type)].findUnique({ where: { id: parentId }, select: { companyId: true } });
                  if (!record || !ids.includes(record.companyId)) throw denied();
                  owner = record.companyId;
                }
              }
              const preferenceCompany = model.name === 'Company' && operation === 'update'
                && args.data?.generalPreferences && typeof args.where?.id === 'string' ? args.where.id : undefined;
              await validateData(model.name, args.data ?? args.create, ids, owner ?? preferenceCompany ?? activeId, db, !operation.startsWith('update'), preferenceCompany);
              if (args.update) await validateData(model.name, args.update, ids, owner ?? activeId, db, false);
            }
            const cap = isOwned ? { companyId: { in: ids } }
              : parent ? { [parent.name]: { companyId: { in: ids } } }
              : model.name === 'Company' ? { id: { in: ids } }
              : model.name === 'Distributor' ? { companies: { some: { companyId: { in: ids } } } } : null;
            const filtered = cap && (reads.has(operation) || ['update', 'updateMany', 'delete', 'deleteMany'].includes(operation))
              ? { ...args, where: appendCompanyWhere(args.where, cap) } : args;
            return db[key][operation](scopeRelations(model.name, filtered, ids));
            };
            return writes.has(operation)
              ? (client as any).$transaction(run, { isolationLevel: 'Serializable', maxWait: 15000, timeout: 30000 })
              : run(client);
          };
        },
      });
    },
  });
}
