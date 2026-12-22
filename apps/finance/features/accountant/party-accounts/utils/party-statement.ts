type StatementParty = { id: string; name: string; kind: string };
type StatementBalance = { receivable: number; payable: number };
export type PartyStatement = {
  party: StatementParty;
  alsoParty?: StatementParty;
  companyName: string;
  currency: string;
  total: number;
  opening: StatementBalance;
  closing: StatementBalance;
  additionalBalances?: Array<{ id: string; name: string; kind: 'liability' | 'capital'; opening: number; closing: number }>;
  data: Array<{
    id: string; date: string; number: string; reference: string | null; particulars: string | null; type: string;
    amount: number; receivable: number; payable: number; unallocated: number; net: number;
  }>;
};

export async function createPartyStatementPdf(statement: PartyStatement, period: { from?: string; to?: string }) {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const formatAmount = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const amount = (value: number) => formatAmount.format(value);
  const netPosition = (value: number) => Math.abs(value) < 0.005 ? amount(0)
    : `${amount(Math.abs(value))} ${value > 0 ? 'receivable' : 'payable'}`;
  const text = (value: string) => value.replace(/[\r\n\t]/g, ' ').trim();
  const partyKind = (kind: string) => kind === 'creditAccount' ? 'B2B credit account' : kind;
  doc.setFontSize(18);
  doc.text('Statement of account', 14, 15);
  doc.setFontSize(11);
  const heading = [
    text(statement.companyName), `Party: ${text(statement.party.name)} (${partyKind(statement.party.kind)})`,
    statement.alsoParty && `Also includes: ${text(statement.alsoParty.name)} (${partyKind(statement.alsoParty.kind)})`,
    `Period: ${period.from || 'Beginning'} to ${period.to || 'Latest posting'} | Currency: ${statement.currency}`,
  ].filter((line): line is string => Boolean(line)).flatMap(line => doc.splitTextToSize(line, 264) as string[]);
  doc.text(heading, 14, 23);
  const balanceRow = (label: string, value: StatementBalance) => [
    '', label, '', '', '', amount(value.receivable), amount(value.payable), netPosition(value.receivable - value.payable),
  ];
  autoTable(doc, {
    startY: 27 + heading.length * 5,
    head: [['Date', 'Vch type', 'Vch no.', 'Amount', 'Unallocated', 'Receivable change', 'Payable change', 'Running net']],
    body: [
      ...statement.data.map(row => [row.date, row.type, text(row.number), amount(row.amount),
        row.unallocated ? `${amount(Math.abs(row.unallocated))} ${row.unallocated > 0 ? 'receipt' : 'payment'}` : '',
        row.receivable ? amount(row.receivable) : '', row.payable ? amount(row.payable) : '', netPosition(row.net)]),
    ],
    foot: [balanceRow('Opening balances', statement.opening), balanceRow('Closing balances', statement.closing)],
    showFoot: 'lastPage',
    theme: 'striped',
    showHead: 'everyPage',
    columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },
  });
  if (statement.additionalBalances?.length) {
    autoTable(doc, {
      head: [['Other liabilities and investor capital', 'Type', 'Opening', 'Closing']],
      body: statement.additionalBalances.map(row => [
        text(row.name), row.kind === 'capital' ? 'Investor capital' : 'Liability', amount(row.opening), amount(row.closing),
      ]),
      columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' } },
      margin: { bottom: 14 },
    });
  }
  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page);
    doc.setFontSize(9);
    doc.text(`Page ${page}`, 283, 199, { align: 'right' });
  }
  return doc;
}
