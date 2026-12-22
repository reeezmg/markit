import { appendCompanyWhere } from '~/utils/companyWhere';
import { Prisma } from '@prisma/client';
import { createError } from 'h3';
import { z } from 'zod';
import { productCollectionPreference } from '~/utils/product-collection-preference';
import { prisma } from '~/server/prisma';
import { prepareItemStockWrite } from './item-stock-write';
import { rentalPreferencePage } from '~/apps/rentals/utils/rental-preferences';

const models = new Map(Prisma.dmmf.datamodel.models.map(m => [m.name, m]));
const delegateName = (name: string) => name[0].toLowerCase() + name.slice(1);
const owned = (name: string) => models.get(name)?.fields.some(f => f.name === 'companyId');
const ownershipParent = (name: string) => owned(name) ? undefined : models.get(name)?.fields.find(f =>
  f.kind === 'object' && !f.isList && (f.isRequired || (name === 'BillHistory' && f.name === 'bill')) && owned(f.type) && f.relationFromFields?.length === 1);
const reads = new Set(['findMany', 'findFirst', 'findUnique', 'findFirstOrThrow', 'findUniqueOrThrow', 'count', 'aggregate', 'groupBy']);
const writes = new Set(['create', 'createMany', 'update', 'updateMany', 'delete', 'deleteMany', 'upsert']);
const legacyArchives = new Set(['AccountLedgerEntry', 'MoneyTransaction', 'AccountTransfer', 'Investment', 'BankAccount', 'CashAccount']);
const archiveMutations = new Set([...writes, 'createManyAndReturn', 'updateManyAndReturn']);
const financialSources = new Set(['Bill','Entry','Payment','DistributorCredit','Item','CouponUsage']);
const paymentStateSources = new Set(['EcommOrder', 'EcommCheckout', 'PurchaseOrder']);
const ecommercePaymentFields = ['paymentStatus', 'paidAt', 'paymentMethod', 'transactionId'];
const paymentStateWriteDenied = () => createError({ statusCode: 409, statusMessage: 'Use the document payment action to change its payment state.' });
const expenseSources = new Set(['Expense', 'ExpenseCategory', 'RecurringExpense', 'RecurringExpenseOccurrence']);
const fulfillmentSources = new Set(['EcommOrderRequest', 'EcommPickupRequest']);
const fulfillmentWriteDenied = () => createError({ statusCode: 409, statusMessage: 'Use the order request or pickup source API.' });
const quoteSources = new Set(['Quote','QuoteItem','QuoteCustomFieldValue','SalesOrder','SalesOrderItem']);
for (const model of ['RecurringInvoice','RecurringInvoiceOccurrence','RetainerInvoice','RetainerEvent']) quoteSources.add(model);
const erpPreferencePages = new Set(['quotes', 'sales-orders', 'invoices', 'sales', 'printer', 'billing', 'after-sales']);
const quoteWriteDenied = () => createError({statusCode:409,statusMessage:'Use the quote APIs or sales order APIs and their Preference drawer to change documents or workflow settings'});
const rentalPreferencesWriteDenied = () => createError({ statusCode: 409, statusMessage: 'Use Preferences on the Rentals page.' });
const archiveWriteDenied = () => createError({ statusCode: 410, statusMessage: 'Legacy Accounts is read-only. Use Accountant for new financial entries.' });
const billFinanceFields = new Set(['paymentMethod','paymentStatus','splitPayments','grandTotal','subtotal','tax','discount','discountType','adjustment','couponValue','originalGrandTotal','originalSubtotal','originalDiscount','createdAt','paidAt','invoiceNumber','currency','accountId','account','clientId','client','creditUserId','creditUser','entries','payments','deleted','precedence','type','isMarkit','companyId','company']);
const sourceWriteDenied = () => createError({statusCode:409,statusMessage:'Use the bill source API or dated credit receipts for financial changes'});
const expenseWriteDenied = () => createError({statusCode:409,statusMessage:'Use the expense source API to change expenses or schedules'});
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

type ModelRestriction = { companyIds: string[]; where?: Record<string, unknown> };
type RestrictModel = (model: string, operation: string, args?: any) => Promise<ModelRestriction | undefined>;

async function scopedRelationFilter(model: string, ids: string[], restrict?: RestrictModel) {
  const access = await restrict?.(model, 'findMany');
  const companies = access ? ids.filter(id => access.companyIds.includes(id)) : ids;
  const parent = ownershipParent(model);
  const cap = owned(model) ? { companyId: { in: companies } }
    : parent && access ? { [parent.name]: { companyId: { in: companies } } } : null;
  return { companies, where: access?.where ? appendCompanyWhere(cap, access.where) : cap };
}

async function selectedBillScope(modelName: string, args: any, ids: string[], restrict: RestrictModel): Promise<Record<string, unknown>[]> {
  const shape = args.include ?? args.select;
  if (!shape) return [];
  const conditions: Record<string, unknown>[] = [];
  for (const field of models.get(modelName)?.fields.filter(f => f.kind === 'object' && !f.isList) ?? []) {
    const selected = shape[field.name];
    if (!selected) continue;
    const nested = await selectedBillScope(field.type, selected, ids, restrict);
    if (field.type === 'Bill') {
      const visible = await scopedRelationFilter('Bill', ids, restrict);
      if (visible.where) nested.push(visible.where);
    }
    if (!nested.length) continue;
    const present = { [field.name]: { is: { AND: nested } } };
    conditions.push(field.isRequired ? present : { OR: [{ [field.name]: { is: null } }, present] });
  }
  return conditions;
}

async function scopeRelations(modelName: string, args: any, ids: string[], restrict?: RestrictModel): Promise<any> {
  const result = { ...args };
  for (const operation of ['include', 'select']) {
    if (!args[operation]) continue;
    result[operation] = { ...args[operation] };
    for (const field of models.get(modelName)?.fields.filter(f => f.kind === 'object') ?? []) {
      const selected = args[operation][field.name];
      if (!selected) continue;
      let nested = selected === true ? {} : selected;
      let nestedIds = ids;
      if (field.isList) {
        const scope = await scopedRelationFilter(field.type, ids, restrict);
        nestedIds = scope.companies;
        if (scope.where) nested = { ...nested, where: appendCompanyWhere(nested.where, scope.where) };
        if (restrict) {
          for (const condition of await selectedBillScope(field.type, nested, nestedIds, restrict)) {
            nested = { ...nested, where: appendCompanyWhere(nested.where, condition) };
          }
        }
      }
      result[operation][field.name] = selected === true && !Object.keys(nested).length
        ? true : await scopeRelations(field.type, nested, nestedIds, restrict);
    }
    const count = args[operation]._count;
    if (count) {
      const select: Record<string, unknown> = {};
      for (const field of models.get(modelName)?.fields.filter(f => f.kind === 'object' && f.isList) ?? []) {
        const selected = count === true || count.select?.[field.name];
        if (!selected) continue;
        const scope = await scopedRelationFilter(field.type, ids, restrict);
        select[field.name] = scope.where ? { where: appendCompanyWhere(selected.where, scope.where) } : selected;
      }
      result[operation]._count = { select };
    }
  }
  return result;
}

async function validateData(modelName: string, data: any, ids: string[], parentCompany?: string, db: any = prisma, creating = true, restrict?: RestrictModel, collectionCompany?: string): Promise<void> {
  if (!data) return;
  if (legacyArchives.has(modelName)) throw archiveWriteDenied();
  if (modelName === 'Payment' || modelName === 'Entry') throw sourceWriteDenied();
  if (modelName === 'CouponUsage') throw sourceWriteDenied();
  if (expenseSources.has(modelName)) throw expenseWriteDenied();
  if (fulfillmentSources.has(modelName)) throw fulfillmentWriteDenied();
  if (Array.isArray(data)) { for (const row of data) await validateData(modelName, row, ids, parentCompany, db, creating, restrict); return; }
  // Identity creation belongs to the locked email-reuse APIs, including nested writes.
  if (modelName === 'User' && (creating || data.email !== undefined || data.id !== undefined)) throw userIdentityWriteDenied();
  if (modelName === 'GeneralPreference' && (data.pageName?.set ?? data.pageName) === 'sales-workflow') throw createError({ statusCode: 409, statusMessage: 'Use Company & Branches settings to change workflows.' });
  if (modelName === 'GeneralPreference' && (data.pageName?.set ?? data.pageName) === 'sidebar-navigation') throw createError({ statusCode: 409, statusMessage: 'Use Settings > Sidebar to change sidebar selections.' });
  if (modelName === 'GeneralPreference' && (data.pageName?.set ?? data.pageName) === rentalPreferencePage) throw rentalPreferencesWriteDenied();
  if (quoteSources.has(modelName) || (modelName === 'GeneralPreference' && erpPreferencePages.has(data.pageName?.set ?? data.pageName))) throw quoteWriteDenied();
  if (modelName === 'Item') prepareItemStockWrite(data, creating);
  if (modelName === 'DistributorCredit') {
    const poId = typeof data.purchaseOrderId === 'object' ? data.purchaseOrderId?.set : data.purchaseOrderId;
    if (poId != null || (data.purchaseOrder && !data.purchaseOrder.disconnect)) {
      throw createError({statusCode:409,statusMessage:'Purchase orders are their own source. Add Credit entries must be standalone.'});
    }
  }
  if (modelName === 'Bill' && Object.keys(data).some(k => billFinanceFields.has(k))) throw sourceWriteDenied();
  if ((['EcommOrder', 'EcommCheckout'].includes(modelName) && ecommercePaymentFields.some(field => Object.hasOwn(data, field)))
    || (modelName === 'EcommCheckout' && Object.hasOwn(data, 'status'))
    || (modelName === 'PurchaseOrder' && Object.hasOwn(data, 'dueCleared'))) throw paymentStateWriteDenied();
  const linkedCompany = Object.values(data).flatMap((value: any) => Object.values(value?.connect ?? {}))
    .find((value: any) => value && typeof value === 'object' && typeof value.companyId === 'string') as any;
  const companyId = data.companyId?.set ?? data.companyId ?? data.company?.connect?.id ?? linkedCompany?.companyId ?? parentCompany;
  if (companyId && (typeof companyId !== 'string' || !ids.includes(companyId))) throw denied();
  if (modelName === 'GeneralPreference' && companyId && data.pageName !== undefined && restrict) {
    const allowed = await restrict(modelName, 'create', { data: { ...data, companyId } });
    if (allowed && !allowed.companyIds.includes(companyId)) throw denied();
  }
  for (const field of models.get(modelName)?.fields ?? []) {
    if (field.kind !== 'object' || !data[field.name]) continue;
    const relation = data[field.name];
    if (expenseSources.has(field.type) &&
      ['create','createMany','update','updateMany','upsert','connectOrCreate','delete','deleteMany','set','disconnect'].some(key => relation[key])) {
      throw expenseWriteDenied();
    }
    if (fulfillmentSources.has(field.type) &&
      ['create','createMany','update','updateMany','upsert','connectOrCreate','delete','deleteMany','set','disconnect','connect'].some(key => relation[key])) {
      throw fulfillmentWriteDenied();
    }
    if (['CouponClient', 'CouponUsage'].includes(field.type) &&
      ['create','createMany','update','updateMany','upsert','connectOrCreate','connect','delete','deleteMany','set','disconnect'].some(key => relation[key])) {
      throw createError({ statusCode: 409, statusMessage: 'Use coupon assignment and billing actions for these records.' });
    }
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
    if (field.type === 'Bill' && ['update', 'updateMany'].some(key => relation[key])) throw sourceWriteDenied();
    if (['Bill','Entry','Payment'].includes(field.type) && ['connect','delete','deleteMany','disconnect','set'].some(k=>relation[k])) throw sourceWriteDenied();
    if (legacyArchives.has(field.type) && ['create', 'createMany', 'update', 'updateMany', 'upsert', 'connectOrCreate', 'delete', 'deleteMany'].some(operation => relation[operation])) throw archiveWriteDenied();
    if (field.type === 'Company') {
      if (['create', 'createMany', 'update', 'updateMany', 'upsert', 'connectOrCreate', 'delete', 'deleteMany'].some(operation => relation[operation])) {
        throw createError({ statusCode: 409, statusMessage: 'Use company settings or Company & Branches to change a company' });
      }
      if (relation.connect?.id && !ids.includes(relation.connect.id)) throw denied();
      continue;
    }
    for (const operation of ['create','createMany','update','updateMany','upsert','connectOrCreate','connect','set','disconnect','delete','deleteMany']) {
      if (!relation[operation]) continue;
      const linking = ['connect', 'set', 'disconnect'].includes(operation);
      if (linking && field.relationFromFields?.length) continue;
      const mapped = operation === 'connectOrCreate' ? 'upsert' : linking ? 'update' : operation;
      const allowed = await restrict?.(field.type, mapped);
      if (allowed && (!companyId || !allowed.companyIds.includes(companyId))) throw denied();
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
    if (relation.create) await validateData(field.type, relation.create, ids, companyId, db, true, restrict);
    if (relation.createMany?.data) await validateData(field.type, relation.createMany.data, ids, companyId, db, true, restrict);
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
      await validateData(field.type, value.data ?? value, ids, companyId, db, false, restrict);
    }
    for (const operation of ['connectOrCreate', 'upsert']) {
      for (const value of relation[operation] ? (Array.isArray(relation[operation]) ? relation[operation] : [relation[operation]]) : []) {
        if (value.where && owned(field.type)) {
          const row = await db[delegateName(field.type)].findUnique({ where: value.where, select: { companyId: true } });
          if (row && (!ids.includes(row.companyId) || (companyId && row.companyId !== companyId))) throw denied();
        }
        if (value.update?.companyId !== undefined || value.update?.company) throw createError({ statusCode: 409, statusMessage: 'Use a confirmed company transfer to change ownership' });
        await validateData(field.type, value.create, ids, companyId, db, true, restrict);
        await validateData(field.type, value.update, ids, companyId, db, false, restrict);
      }
    }
    for (const operation of ['updateMany', 'deleteMany']) {
      for (const value of relation[operation] ? (Array.isArray(relation[operation]) ? relation[operation] : [relation[operation]]) : []) {
        if (value.data?.companyId !== undefined || value.data?.company) throw createError({ statusCode: 409, statusMessage: 'Use a confirmed company transfer to change ownership' });
        // Prisma confines nested bulk operations to the already-authorized parent.
        // Querying this filter globally would reject valid `where: {}` updates.
        await validateData(field.type, value.data, ids, companyId, db, false, restrict);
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
export function scopeOrganizationModelReads<T extends object>(
  client: T,
  activeId: string,
  companyIds: string[],
  restrict?: RestrictModel,
): T {
  return new Proxy(client, {
    get(target, key, receiver) {
      const delegate = Reflect.get(target, key, receiver);
      const model = [...models.values()].find(m => delegateName(m.name) === key);
      if (!model || !delegate) return delegate;
      return new Proxy(delegate, {
        get(targetDelegate, operation, innerReceiver) {
          const method = Reflect.get(targetDelegate, operation, innerReceiver);
          if (typeof operation !== 'string' || typeof method !== 'function' || (!reads.has(operation) && !writes.has(operation) && !((restrict || legacyArchives.has(model.name) || financialSources.has(model.name) || paymentStateSources.has(model.name) || quoteSources.has(model.name) || expenseSources.has(model.name) || model.name === 'GeneralPreference' || model.name === 'User') && archiveMutations.has(operation)))) return method;
          return async (args: any = {}) => {
            if (model.name === 'CouponUsage' && archiveMutations.has(operation)) throw sourceWriteDenied();
            if (expenseSources.has(model.name) && archiveMutations.has(operation)) throw expenseWriteDenied();
            if (paymentStateSources.has(model.name) && ['createManyAndReturn', 'updateManyAndReturn'].includes(operation)) throw paymentStateWriteDenied();
            if (fulfillmentSources.has(model.name) && archiveMutations.has(operation)) throw fulfillmentWriteDenied();
            const restricted = await restrict?.(model.name, operation, args);
            if (restricted && !reads.has(operation) && !writes.has(operation)) throw denied();
            if (restricted && !restricted.companyIds.length && !reads.has(operation)) throw denied();
            const ids = restricted?.companyIds ?? companyIds;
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
                  if (rows.some((row:any) => row.pageName === rentalPreferencePage)) throw rentalPreferencesWriteDenied();
                  if (rows.some((row:any) => erpPreferencePages.has(row.pageName))) throw quoteWriteDenied();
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
              await validateData(model.name, args.data ?? args.create, ids, owner ?? preferenceCompany ?? activeId, db, !operation.startsWith('update'), restrict, preferenceCompany);
              if (args.update) await validateData(model.name, args.update, ids, owner ?? activeId, db, false, restrict);
            }
            const cap = isOwned ? { companyId: { in: ids } }
              : parent ? { [parent.name]: { companyId: { in: ids } } }
              : model.name === 'Company' ? { id: { in: ids } }
              : model.name === 'Distributor' ? { companies: { some: { companyId: { in: ids } } } } : null;
            const filtered = cap && (reads.has(operation) || ['update', 'updateMany', 'delete', 'deleteMany'].includes(operation))
              ? { ...args, where: appendCompanyWhere(args.where, cap) } : args;
            let visible = restricted?.where
              ? { ...filtered, where: appendCompanyWhere(filtered.where, restricted.where) }
              : filtered;
            if (restrict && reads.has(operation)) {
              for (const condition of await selectedBillScope(model.name, visible, ids, restrict)) {
                visible = { ...visible, where: appendCompanyWhere(visible.where, condition) };
              }
            }
            return db[key][operation](await scopeRelations(model.name, visible, ids, restrict));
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
