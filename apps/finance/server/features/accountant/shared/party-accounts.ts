import { z } from 'zod';
import { saveSourceRequest } from '../../../../../../server/utils/source-save-request';
import { ledgerTypeLabel } from './account-ledger';
import { accountantPrisma as db, context } from './context';
import { journalDateRange } from './date-range';
import { createManualJournal } from './journals';
import { findCompanyParties, searchCompanyParties, statementPartyKindSchema } from './party-directory';
import { badRequest, notFound, rbac, requireAuth, Router } from './router';

export const partyAccountsRouter = Router();
partyAccountsRouter.use(requireAuth, rbac('ACCOUNT', 'READ'));

const partyQuery = z.object({ kind: statementPartyKindSchema, partyId: z.string().trim().min(1).max(100) });
const statementScope = partyQuery.extend({
  alsoPartyId: partyQuery.shape.partyId.optional(),
  alsoKind: statementPartyKindSchema.optional(),
});
const periodQuery = statementScope.extend({
  from: z.string().optional(), to: z.string().optional(),
  page: z.coerce.number().int().positive().max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const statementQuery = periodQuery.extend({ export: z.literal('all').optional() });
const entryQuery = partyQuery.extend({
  requestId: z.string().uuid(),
  direction: z.enum(['RECEIVABLE', 'PAYABLE', 'RECEIVE', 'PAY']),
  date: z.string().min(1),
  accountId: z.string().cuid().optional(),
  offsetAccountId: z.string().cuid(),
  amount: z.coerce.number().positive(),
  reference: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(2000).default(''),
  status: z.enum(['DRAFT', 'PUBLISHED']),
});
const receivableType = 'ACCOUNTS_RECEIVABLE';
const payableType = 'ACCOUNTS_PAYABLE';
const entryTypes = {
  RECEIVABLE: { accountType: receivableType, side: 'DEBIT', source: 'PARTY_BALANCE', payment: false },
  PAYABLE: { accountType: payableType, side: 'CREDIT', source: 'PARTY_BALANCE', payment: false },
  RECEIVE: { accountType: receivableType, side: 'CREDIT', source: 'PARTY_RECEIVE', payment: true },
  PAY: { accountType: payableType, side: 'DEBIT', source: 'PARTY_PAY', payment: true },
} as const;
const moneyTypes = ['CASH', 'BANK'];
const moneyClearingCode = 'MONEY-CLEARING';
const offsetTypes = ['EQUITY', 'INCOME', 'OTHER_INCOME', 'EXPENSE', 'OTHER_EXPENSE',
  'OTHER_ASSET', 'OTHER_CURRENT_ASSET', 'OTHER_LIABILITY', 'OTHER_CURRENT_LIABILITY'];

// Match individual lines. A party on one line must not allocate another party's amount.
// ERP bill user tags can identify the cashier. Credit-user tags identify the debtor.
const taggedLines = `
  WITH requested AS (
    SELECT kind,id FROM jsonb_to_recordset($2::jsonb) AS choice(kind text,id text)
  ), selected_parties AS (
    SELECT kind,id FROM requested
    UNION SELECT 'investor',i.id FROM requested r JOIN accountant_v2_investors i
      ON r.kind='user' AND i.company_id=$1 AND i.legacy_user_id=r.id
    UNION SELECT 'user',i.legacy_user_id FROM requested r JOIN accountant_v2_investors i
      ON r.kind='investor' AND i.company_id=$1 AND i.id=r.id AND i.legacy_user_id IS NOT NULL
    UNION SELECT 'distributor',ds.distributor_id FROM requested r JOIN accountant_v2_distributor_settings ds
      ON r.kind='contact' AND ds.company_id=$1 AND ds.contact_id=r.id
  )
  SELECT j.id AS journal_id,
    a.code AS account_code, a.account_type::text AS account_type,
    a.id AS account_id, a.name AS account_name,
    CASE
      WHEN a.account_type IN ('OTHER_CURRENT_LIABILITY','OTHER_LIABILITY') AND (
        (j.source_type IN ('USER_LEDGER','USER_REVERSAL') AND a.id=staff.accounts->>'salaryPayable')
        OR (COALESCE(original.source_type,j.source_type) IN ('ERP_EXPENSE','ERP_EXPENSE_PAYMENT')
          AND a.id=erp.accounts->>'expensePayable')
        OR (COALESCE(original.source_type,j.source_type)='ECOMMERCE' AND l.description='refundPayable')
        OR (j.source_type IN ('RETAINER_COLLECTION','RETAINER_REFUND','ERP_CREDIT_RECEIPT','RETAINER_REVERSAL')
          AND EXISTS (SELECT 1 FROM retainer_events e JOIN retainer_invoices r
            ON r.company_id=e.company_id AND r.id=e.retainer_id
            WHERE e.company_id=j.company_id AND e.journal_id=COALESCE(original.id,j.id)
              AND r.liability_account_id=a.id))
        OR j.source_type IN ('LOAN','INVESTOR','LEGACY_INVESTOR','INVESTOR_REVERSAL')
      ) THEN 'liability'
      WHEN a.account_type='EQUITY' AND j.source_type IN ('INVESTOR','LEGACY_INVESTOR','INVESTOR_REVERSAL')
        AND EXISTS (SELECT 1 FROM accountant_v2_investor_events e
          WHERE e.company_id=j.company_id AND e.journal_id=j.id
            AND (e.kind IN ('CAPITAL_IN','CAPITAL_OUT') OR e.details->>'originalKind' IN ('CAPITAL_IN','CAPITAL_OUT')))
        THEN 'capital'
    END AS additional_kind,
    j.journal_date, j.created_at, j.entry_number, j.reference_number,
    coalesce(nullif(j.source_type,''),'MANUAL') AS source_type,
    l.side, round(l.amount * j.exchange_rate,2) AS amount
  FROM accountant_v2_manual_journal_lines l
  JOIN accountant_v2_manual_journals j ON j.company_id=l.company_id AND j.id=l.journal_id
  JOIN accountant_v2_accounting_accounts a ON a.company_id=l.company_id AND a.id=l.account_id
  LEFT JOIN accountant_v2_manual_journals original
    ON original.company_id=j.company_id AND original.id=j.reversed_from_id
  LEFT JOIN accountant_v2_erp_sources erp ON erp.company_id=j.company_id AND erp.source_key=CASE
    WHEN j.source_type IN ('ERP_EXPENSE_PAYMENT','ERP_EXPENSE_PAYMENT_REVERSAL') THEN 'expense:'||j.source_id
    ELSE regexp_replace(COALESCE(original.source_id,j.source_id),':[0-9]+$','') END
    AND COALESCE(original.source_type,j.source_type) IN ('ERP_EXPENSE','ERP_EXPENSE_PAYMENT','ECOMMERCE')
  LEFT JOIN accountant_v2_user_sources staff ON staff.company_id=j.company_id AND staff.source_key=
    regexp_replace(COALESCE(original.source_id,j.source_id),':[0-9]+$','')
    AND COALESCE(original.source_type,j.source_type)='USER_LEDGER'
  WHERE l.company_id=$1 AND l.deleted_at IS NULL AND j.deleted_at IS NULL AND j.status='PUBLISHED'
    AND j.source_type IS DISTINCT FROM 'STOCK_CONTROL'
    AND a.account_type NOT IN ('STOCK','COST_OF_GOODS_SOLD')
    AND EXISTS (
      SELECT 1 FROM selected_parties selected
      WHERE (selected.kind NOT IN ('client','creditAccount') OR NOT COALESCE(
        erp.source_key LIKE 'ecommerce-event:%' AND erp.signature->'metadata'->>'action' IN ('COST','COST_PAYMENT','SETTLEMENT'),false))
      AND CASE selected.kind
      WHEN 'contact' THEN l.party_id=selected.id
      WHEN 'creditAccount' THEN l.source_parties->'creditAccount'->>'id'=selected.id
      WHEN 'distributor' THEN l.distributor_id=selected.id OR l.source_parties->'distributor'->>'id'=selected.id OR EXISTS (
        SELECT 1 FROM accountant_v2_distributor_settings ds WHERE ds.company_id=l.company_id AND ds.distributor_id=selected.id AND ds.contact_id=l.party_id)
      WHEN 'user' THEN l.source_parties->'creditUser'->>'id'=selected.id OR (
        (j.source_type IN ('USER_LEDGER','USER_REVERSAL','MONEY_RECEIVE','MONEY_PAY','MONEY_REVERSAL','LEGACY_MONEY_RECEIVE','LEGACY_MONEY_PAY','ERP_EXPENSE','ERP_EXPENSE_PAYMENT','ERP_EXPENSE_PAYMENT_REVERSAL','PARTY_BALANCE','PARTY_RECEIVE','PARTY_PAY')
          OR (j.source_type='ERP_REVERSAL' AND EXISTS (
            SELECT 1 FROM accountant_v2_manual_journals original
            WHERE original.company_id=j.company_id AND original.id=j.reversed_from_id AND original.source_type='ERP_EXPENSE')))
        AND l.source_parties->'user'->>'id'=selected.id)
      WHEN 'client' THEN l.source_parties->'client'->>'id'=selected.id OR EXISTS (
        SELECT 1 FROM retainer_events e JOIN retainer_invoices r ON r.company_id=e.company_id AND r.id=e.retainer_id
        WHERE e.company_id=l.company_id AND e.journal_id=j.id AND r.client_id=selected.id)
      WHEN 'investor' THEN l.source_parties->'investor'->>'id'=selected.id
      ELSE false END)`;

async function resolveParty(query: z.infer<typeof partyQuery>) {
  const [party] = await findCompanyParties({ kind: query.kind, id: query.partyId, limit: 1 });
  if (!party) throw notFound('Company party');
  return { id: party.id, name: party.name, kind: party.kind };
}

function periodBounds(query: z.infer<typeof periodQuery>) {
  const range = journalDateRange(query.from, query.to);
  return [range?.gte?.toISOString() ?? null, range?.lte?.toISOString() ?? null];
}

function partyIdentities(query: z.infer<typeof statementScope>) {
  const parties = [{ kind: query.kind, partyId: query.partyId }];
  if (!query.alsoPartyId && !query.alsoKind) return parties;
  const alsoKind = query.alsoKind ?? (query.kind === 'client' ? 'distributor' : query.kind === 'distributor' ? 'client' : undefined);
  if (!query.alsoPartyId || !alsoKind) throw badRequest('Combined statements require a second party type and record');
  if (alsoKind === query.kind && query.alsoPartyId === query.partyId) throw badRequest('Select a different second party record');
  parties.push({ kind: alsoKind, partyId: query.alsoPartyId });
  return parties;
}

function identityParameter(query: z.infer<typeof statementScope>) {
  return JSON.stringify(partyIdentities(query).map(({ kind, partyId }) => ({ kind, id: partyId })));
}

const voucherNames: Record<string, string> = {
  ERP_BILL: 'Sales invoice', SALES_INVOICE: 'Sales invoice', ERP_CREDIT_RECEIPT: 'Receipt', ERP_CREDIT_RECEIPT_REVERSAL: 'Receipt reversal',
  RETAINER_COLLECTION: 'Advance received', RETAINER_REFUND: 'Advance refund', USER_LEDGER: 'Staff journal', LOAN: 'Loan movement',
  PARTY_BALANCE: 'Party balance journal',
  PARTY_RECEIVE: 'Party receipt', PARTY_PAY: 'Party payment',
  ERP_EXPENSE_PAYMENT: 'Expense payment',
  ERP_EXPENSE_PAYMENT_REVERSAL: 'Expense payment reversal',
  RENTAL_REFUND_REVERSAL: 'Rental refund reversal',
};
function voucherType(type: string) { return voucherNames[type] || ledgerTypeLabel(type); }
const documentNumberPatterns: Partial<Record<string, RegExp>> = {
  ERP_BILL: /^INV-\d+$/i,
  SALES_INVOICE: /^INV-\d+$/i,
  ERP_EXPENSE: /^EXP-\d+$/i,
  ERP_EXPENSE_PAYMENT: /^EP-\d+$/i,
  ERP_EXPENSE_PAYMENT_REVERSAL: /^EPR-\d+$/i,
  DISTRIBUTOR: /^(DP|PO|DC|PR)-\d+$/i,
  PURCHASE_ORDER_SOURCE: /^PO-\d+$/i,
};
const isCompactNumber = (value: string) => value.length <= 16
  && /^(?:\d+|[a-z][a-z0-9]*(?:[-/][a-z0-9]+)*[-/]\d+)$/i.test(value);
const isGeneratedId = (value: string) => /^(?:(?:[a-z]+-)*c[a-z0-9]{24}|(?:[a-z]+-)*[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|(?:STAFF|ERP|DIST|EC|RENT|LOAN)(?:-R)?-[a-f0-9]{8,})$/i.test(value);

function voucherNumber(sourceType: string, journalNumber: string, reference: string | null, sourceNumber?: string | null) {
  if (sourceNumber && isCompactNumber(sourceNumber) && !isGeneratedId(sourceNumber)) return sourceNumber;
  const documentNumber = reference?.trim();
  const hasShortJournalNumber = isCompactNumber(journalNumber) && !isGeneratedId(journalNumber);
  const orderNumber = sourceType === 'ECOMMERCE' ? documentNumber?.match(/^Order (\d{1,10})$/i)?.[1] : undefined;
  if (orderNumber) return 'ORD-' + orderNumber;
  if (documentNumber && isCompactNumber(documentNumber) && !isGeneratedId(documentNumber) && (
    documentNumberPatterns[sourceType]?.test(documentNumber)
    || !hasShortJournalNumber
  )) return documentNumber;
  return hasShortJournalNumber ? journalNumber : '';
}

partyAccountsRouter.get('/people', async (req, res) => res.json(await searchCompanyParties(req.query, statementPartyKindSchema)));

partyAccountsRouter.get('/entry-options', async (_req, res) => {
  const { companyId } = context();
  const [{ currency }, preference] = await Promise.all([
    db.company.findUnique(),
    db.accountantPreference.findUnique({ where: { companyId }, select: { journalApprovalType: true } }),
  ]);
  const accounts = await db.accountingAccount.findMany({
    where: { isActive: true, currency, accountType: { in: [receivableType, payableType, ...offsetTypes, ...moneyTypes] } },
    select: { id: true, name: true, code: true, accountType: true, category: true },
    orderBy: [{ code: 'asc' }, { name: 'asc' }],
  });
  res.json({
    receivable: accounts.filter((account: any) => account.accountType === receivableType),
    payable: accounts.filter((account: any) => account.accountType === payableType),
    offsets: accounts.filter((account: any) => offsetTypes.includes(account.accountType)),
    money: accounts.filter((account: any) => moneyTypes.includes(account.accountType)),
    canLeaveUnallocated: accounts.some((account: any) =>
      account.code === moneyClearingCode && account.accountType === 'EQUITY' && account.category === 'EQUITY'),
    requiresApproval: Boolean(preference?.journalApprovalType && preference.journalApprovalType !== 'NONE'),
  });
});

partyAccountsRouter.post('/entries', rbac('ACCOUNT', 'CREATE'), async (req, res) => {
  const { companyId, userId } = context();
  const { requestId, ...body } = entryQuery.parse(req.body);
  const type = entryTypes[body.direction];
  if (!body.accountId && !type.payment) throw badRequest('Select a receivable or payable account.');
  const notes = body.notes || (type.payment ? voucherType(type.source) : '');
  if (!notes) throw badRequest('Enter notes for this party balance.');
  const requestDb = {
    async query(sql: string, values: unknown[]) {
      if (sql.startsWith('SELECT "after"')) return { rows: await db.$queryRawUnsafe(sql, ...values) };
      await db.$executeRawUnsafe(sql, ...values);
      return { rows: [] };
    },
  };
  const entry = await saveSourceRequest(requestDb, companyId, userId, 'party-balance', requestId, body, async () => {
    const party = await resolveParty(body);
    const postingDate = journalDateRange(body.date)?.gte;
    if (!postingDate) throw badRequest('Choose a posting date.');
    const { currency } = await db.company.findUnique();
    const accounts = await db.accountingAccount.findMany({
      where: {
        isActive: true, currency,
        OR: [{ id: body.offsetAccountId }, body.accountId
          ? { id: body.accountId }
          : { code: moneyClearingCode, accountType: 'EQUITY', category: 'EQUITY' }],
      },
      select: { id: true, accountType: true, code: true, category: true },
    });
    const balanceAccount = body.accountId ? accounts.find((account: any) => account.id === body.accountId)
      : accounts.find((account: any) => account.code === moneyClearingCode && account.accountType === 'EQUITY' && account.category === 'EQUITY');
    if (body.accountId && balanceAccount?.accountType !== type.accountType) {
      throw badRequest('Select an active company account of the requested receivable or payable type.');
    }
    if (!balanceAccount) throw badRequest('Receive / Pay clearing is unavailable in the company currency. Select a receivable or payable account.');
    const allowedOffsets = type.payment ? moneyTypes : offsetTypes;
    if (!allowedOffsets.includes(accounts.find((account: any) => account.id === body.offsetAccountId)?.accountType)) {
      throw badRequest(type.payment ? 'Select an active cash or bank account in the company currency.'
        : 'Select an active balancing account in the company currency.');
    }
    const dimensions = party.kind === 'contact' ? { partyId: party.id } : party.kind === 'distributor'
      ? { distributorId: party.id } : { sourceParties: { [party.kind]: { id: party.id, name: party.name } } };
    const line = { amount: body.amount, description: notes.slice(0, 500), ...dimensions };
    const { id, entryNumber, status } = await createManualJournal({
      journalDate: postingDate.toISOString(), currency, exchangeRate: 1, journalType: 'BOTH', status: body.status,
      referenceNumber: body.reference, notes,
      lines: [
        { ...line, accountId: balanceAccount.id, side: type.side },
        { ...line, accountId: body.offsetAccountId, side: type.side === 'DEBIT' ? 'CREDIT' : 'DEBIT' },
      ],
    }, type.source);
    return { id, entryNumber, status };
  });
  res.status(201).json(entry);
});

export function partyStatementSql(companyId: string, query: z.infer<typeof statementQuery>) {
  const [from, to] = periodBounds(query);
  const offset = query.export ? 0 : (query.page - 1) * query.pageSize;
  return {
    values: [companyId, identityParameter(query), from, to, query.export ? null : query.pageSize, offset],
    sql: `WITH tagged AS (${taggedLines}),
    additional_balances AS (
      SELECT account_id,account_name,additional_kind,
        coalesce(sum(CASE WHEN side='CREDIT' THEN amount ELSE -amount END)
          FILTER (WHERE journal_date<$3::timestamp),0) AS opening,
        sum(CASE WHEN side='CREDIT' THEN amount ELSE -amount END) AS closing
      FROM tagged
      WHERE additional_kind IS NOT NULL AND amount<>0 AND ($4::timestamp IS NULL OR journal_date<=$4::timestamp)
      GROUP BY account_id,account_name,additional_kind
    ), vouchers AS (
      SELECT journal_id AS id, journal_date, created_at, entry_number, reference_number, source_type,
        string_agg(DISTINCT account_name, ' · ' ORDER BY account_name) AS particulars,
        greatest(
          coalesce(sum(amount) FILTER (WHERE side='DEBIT'),0),
          coalesce(sum(amount) FILTER (WHERE side='CREDIT'),0)
        ) AS amount,
        coalesce(sum(CASE WHEN side='DEBIT' THEN amount ELSE -amount END)
          FILTER (WHERE account_type='ACCOUNTS_RECEIVABLE'),0) AS receivable,
        coalesce(sum(CASE WHEN side='CREDIT' THEN amount ELSE -amount END)
          FILTER (WHERE account_type='ACCOUNTS_PAYABLE'),0) AS payable,
        coalesce(sum(CASE WHEN side='CREDIT' THEN amount ELSE -amount END)
          FILTER (WHERE account_code='MONEY-CLEARING'),0) AS unallocated
      FROM tagged WHERE amount<>0 AND ($4::timestamp IS NULL OR journal_date<=$4::timestamp)
      GROUP BY journal_id,journal_date,created_at,entry_number,reference_number,source_type
    ), running AS (
      SELECT *,sum(receivable-payable) OVER (ORDER BY journal_date,created_at,id ROWS UNBOUNDED PRECEDING) AS net
      FROM vouchers
    ), period AS (
      SELECT * FROM running WHERE $3::timestamp IS NULL OR journal_date>=$3::timestamp
    ), paged AS (
      SELECT * FROM period ORDER BY journal_date,created_at,id LIMIT $5::int OFFSET $6::int
    ), numbered AS (
      SELECT p.*, COALESCE(
        'INV-'||b.invoice_number, 'EXP-'||e.expense_number,
        'PO-'||po.purchase_order_no, 'PR-'||pr.return_no,
        'DP-'||dp.payment_no, 'DC-'||dc.credit_no,
        'ORD-'||eo.order_number,
        CASE WHEN original.source_type IN ('ERP_BILL','ERP_EXPENSE','DISTRIBUTOR','PURCHASE_ORDER_SOURCE',
          'RENTAL_CHECKOUT','RENTAL_REFUND','RENTAL_DEDUCTION','ECOMMERCE') THEN original.reference_number END
      ) AS document_number
      FROM paged p
      JOIN accountant_v2_manual_journals j ON j.company_id=$1 AND j.id=p.id
      LEFT JOIN accountant_v2_manual_journals original ON original.company_id=j.company_id AND original.id=j.reversed_from_id
      CROSS JOIN LATERAL (
        SELECT COALESCE(original.source_type,j.source_type) AS kind, COALESCE(original.source_id,j.source_id) AS key
      ) source
      LEFT JOIN bills b ON b.company_id=j.company_id AND source.kind='ERP_BILL'
        AND b.id=split_part(source.key,':',2)
      LEFT JOIN expenses e ON e.company_id=j.company_id AND source.kind='ERP_EXPENSE'
        AND e.id=split_part(source.key,':',2)
      LEFT JOIN purchase_orders po ON po.company_id=j.company_id AND po.id=CASE
        WHEN source.kind='PURCHASE_ORDER_SOURCE' THEN split_part(source.key,':',1)
        WHEN source.kind='DISTRIBUTOR' AND split_part(source.key,':',2)='purchase' THEN split_part(source.key,':',3) END
      LEFT JOIN distributor_payments dp ON dp.company_id=j.company_id
        AND source.kind='DISTRIBUTOR' AND split_part(source.key,':',2)='payment' AND dp.id=split_part(source.key,':',3)
      LEFT JOIN purchase_returns pr ON pr.company_id=j.company_id AND pr.id=dp.purchase_return_id
      LEFT JOIN distributor_credits dc ON dc.company_id=j.company_id
        AND source.kind='DISTRIBUTOR' AND split_part(source.key,':',2)='credit' AND dc.id=split_part(source.key,':',3)
      LEFT JOIN accountant_v2_erp_sources ec ON ec.company_id=j.company_id AND source.kind='ECOMMERCE'
        AND split_part(source.key,':',1)='ecommerce-event'
        AND ec.source_key=regexp_replace(source.key,':[0-9]+$','')
      LEFT JOIN ecomm_orders eo ON eo.company_id=j.company_id AND source.kind='ECOMMERCE'
        AND eo.id=CASE WHEN split_part(source.key,':',1) IN ('ecommerce-sale','ecommerce-refund-adjustment')
          THEN split_part(source.key,':',2) ELSE ec.signature->'metadata'->>'orderId' END
    ) SELECT
      (SELECT count(*)::int FROM period) AS total,
      coalesce(sum(receivable) FILTER (WHERE journal_date<$3::timestamp),0)::text AS "openingReceivable",
      coalesce(sum(payable) FILTER (WHERE journal_date<$3::timestamp),0)::text AS "openingPayable",
      coalesce(sum(receivable),0)::text AS receivable,
      coalesce(sum(payable),0)::text AS payable,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('id',account_id,'name',account_name,'kind',additional_kind,
        'opening',opening,'closing',closing) ORDER BY additional_kind,account_name,account_id),'[]'::jsonb)
        FROM additional_balances) AS "additionalBalances",
      (SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'date',to_char(journal_date,'YYYY-MM-DD'),
        'number',entry_number,'reference',reference_number,'particulars',particulars,'sourceType',source_type,
        'sourceNumber',document_number,
        'amount',amount,'receivable',receivable,'payable',payable,'unallocated',unallocated,'net',net)
        ORDER BY journal_date,created_at,id),'[]'::jsonb) FROM numbered) AS data
    FROM vouchers`,
  };
}

partyAccountsRouter.get('/statement', async (req, res) => {
  const query = statementQuery.parse(req.query), companyId = context().companyId;
  const [party, alsoParty] = await Promise.all(partyIdentities(query).map(resolveParty));
  const { sql, values } = partyStatementSql(companyId, query);
  const [result] = await db.$queryRawUnsafe(sql, ...values);
  const company = await context().db.company.findUnique({ where: { id: companyId }, select: { name: true, currency: true } });
  const receivable = Number(result.receivable), payable = Number(result.payable);
  res.json({
    party, alsoParty, companyName: company?.name ?? '', currency: company?.currency || 'INR', total: result.total,
    opening: { receivable: Number(result.openingReceivable), payable: Number(result.openingPayable) },
    closing: { receivable, payable }, additionalBalances: result.additionalBalances ?? [],
    data: result.data.map(({ sourceType, sourceNumber, reference, particulars, ...row }: any) => ({
      ...row, number: voucherNumber(sourceType, row.number, reference, sourceNumber),
      reference: query.export || reference === row.number || (reference && isGeneratedId(reference.trim())) ? null : reference,
      particulars: query.export ? null : particulars, type: voucherType(sourceType),
    })),
  });
});

partyAccountsRouter.get('/voucher/:id', async (req, res) => {
  const query = statementScope.parse(req.query), companyId = context().companyId;
  await Promise.all(partyIdentities(query).map(resolveParty));
  const [linked] = await db.$queryRawUnsafe(`SELECT 1 FROM (${taggedLines}) matched WHERE journal_id=$3 AND amount<>0 LIMIT 1`,
    companyId, identityParameter(query), req.params.id);
  if (!linked) throw notFound('Voucher for this party');
  const journal = await db.manualJournal.findFirst({
    where: { id: req.params.id, status: 'PUBLISHED' },
    select: { entryNumber: true, journalDate: true, sourceType: true, referenceNumber: true, notes: true, currency: true,
      lines: { where: { companyId, deletedAt: null }, orderBy: { id: 'asc' },
        select: { id: true, side: true, amount: true, description: true, account: { select: { name: true } } } } },
  });
  if (!journal) throw notFound('Voucher');
  res.json({ ...journal, type: voucherType(journal.sourceType || 'MANUAL') });
});
