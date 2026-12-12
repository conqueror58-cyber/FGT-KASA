import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Account,
  CardPayment,
  CollectionEntry,
  CreditCard,
  Expense,
  PeriodPreset,
  Person,
} from '../types/finance';
import {
  formatDateTR,
  formatMonthLabel,
  formatTRY,
  getPeriodSubtitle,
  getSignedExpenseAmount,
  getTodayDateStr,
} from './format';

export interface PersonStatementExpenseRow {
  id: string;
  date: string;
  dueMonth: string;
  description: string;
  category: string;
  paymentLabel: string;
  installmentLabel: string;
  amount: number;
}

export interface ExportPersonStatementPdfParams {
  person: Person;
  preset: PeriodPreset;
  anchorMonth: string;
  periodLabelOverride?: string;
  openingBalance?: number;
  expenseRows: PersonStatementExpenseRow[];
  collections: CollectionEntry[];
  personPayments?: PersonStatementExpenseRow[];
  accounts: Account[];
  cards?: CreditCard[];
  summary: {
    periodSpent: number;
    periodCollected: number;
    periodRemaining: number;
    totalRemaining: number;
  };
}

interface UnifiedStatementLedgerRow {
  dateLabel: string;
  periodLabel: string;
  kind: 'debit' | 'credit';
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

let cachedFontsPromise: Promise<{ regular: string; bold: string }> | null = null;

async function fetchFontBase64(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Font dosyası alınamadı: ${url}`);
  }
  const buffer = await res.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const isTtf =
    bytes.length > 4 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x01 &&
    bytes[2] === 0x00 &&
    bytes[3] === 0x00;
  if (!isTtf) {
    throw new Error(`Geçersiz font dosyası: ${url}`);
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function getFontAssetUrl(fileName: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}fonts/${fileName}`;
}

function getNotoFonts(): Promise<{ regular: string; bold: string }> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = Promise.all([
      fetchFontBase64(getFontAssetUrl('NotoSans-Regular.ttf')),
      fetchFontBase64(getFontAssetUrl('NotoSans-Bold.ttf')),
    ])
      .then(([regular, bold]) => ({ regular, bold }))
      .catch((err) => {
        cachedFontsPromise = null;
        throw err;
      });
  }
  return cachedFontsPromise;
}

function sanitizeFileSlug(text: string): string {
  return text
    .trim()
    .replace(/ğ/gi, 'g')
    .replace(/ü/gi, 'u')
    .replace(/ş/gi, 's')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/ö/gi, 'o')
    .replace(/ç/gi, 'c')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export async function exportPersonStatementPdf(
  params: ExportPersonStatementPdfParams,
): Promise<void> {
  const {
    person,
    preset,
    anchorMonth,
    periodLabelOverride,
    openingBalance: openingBalanceProp,
    expenseRows,
    collections,
    personPayments = [],
    summary,
  } = params;
  const openingBalance = Number(openingBalanceProp ?? person.openingBalance ?? 0) || 0;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const fontFamily = await applyNotoFonts(doc);
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 8;
  const contentWidth = pageWidth - margin * 2;
  const periodLabel = periodLabelOverride || getPeriodSubtitle(preset, anchorMonth);
  const todayLabel = formatDateTR(getTodayDateStr());

  // Top Header Band
  doc.setFillColor(12, 19, 34);
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setFillColor(16, 185, 129);
  doc.roundedRect(margin, 6.5, 8, 8, 1.5, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(13.5);
  doc.text('FinansTakip', margin + 11, 12.5);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Kişi Cari Hesap Ekstresi', margin + 11, 18);

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.setTextColor(248, 250, 252);
  doc.text(`Dönem: ${periodLabel}`, pageWidth - margin, 11.5, { align: 'right' });

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(`Oluşturma: ${todayLabel}`, pageWidth - margin, 17.5, { align: 'right' });

  // Person Info
  let cursorY = 35;
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(person.name, margin, cursorY);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  const subtitleParts = [
    person.relation ? `Yakınlık / Rol: ${person.relation}` : 'Cari Hesap Özeti',
    Math.abs(openingBalance) > 0.001 ? `Açılış Bakiyesi: ${formatTRY(openingBalance)}` : '',
  ].filter(Boolean);
  doc.text(subtitleParts.join(' · '), margin, cursorY + 5);

  // Build unified chronological ledger (Tarih | Dönem | Açıklama | Borç | Alacak | Bakiye)
  const datedEntries: Array<{
    date: string;
    periodMonth: string;
    kind: 'debit' | 'credit';
    description: string;
    debit: number;
    credit: number;
  }> = [
    ...expenseRows.map((row) => ({
      date: row.date,
      periodMonth: row.dueMonth,
      kind: row.amount < 0 ? ('credit' as const) : ('debit' as const),
      description:
        row.installmentLabel && row.installmentLabel.includes('/')
          ? `${row.description} (${row.installmentLabel})`
          : row.description,
      debit: row.amount > 0 ? row.amount : 0,
      credit: row.amount < 0 ? Math.abs(row.amount) : 0,
    })),
    ...collections.map((col) => {
      const isPayment = col.direction === 'payment';
      return {
        date: col.date,
        periodMonth: col.periodMonth || col.date.slice(0, 7),
        kind: isPayment ? ('debit' as const) : ('credit' as const),
        description: col.note || (isPayment ? 'Kişiye Ödeme' : 'Tahsilat'),
        debit: isPayment ? col.amount : 0,
        credit: isPayment ? 0 : col.amount,
      };
    }),
    ...personPayments.map((pp) => ({
      date: pp.date,
      periodMonth: pp.dueMonth,
      kind: pp.amount < 0 ? ('debit' as const) : ('credit' as const),
      description:
        pp.installmentLabel && pp.installmentLabel.includes('/')
          ? `Kişi Ödemesi · ${pp.description} (${pp.installmentLabel})`
          : `Kişi Ödemesi · ${pp.description}`,
      debit: pp.amount < 0 ? Math.abs(pp.amount) : 0,
      credit: pp.amount > 0 ? pp.amount : 0,
    })),
  ];

  // Sort chronologically (oldest first so running balance is natural); debits before credits on same date, then periodMonth
  datedEntries.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    if (a.kind !== b.kind) return a.kind === 'debit' ? -1 : 1;
    const periodCmp = (a.periodMonth || '').localeCompare(b.periodMonth || '');
    if (periodCmp !== 0) return periodCmp;
    return a.description.localeCompare(b.description, 'tr-TR');
  });

  const rawEntries: Array<{
    dateLabel: string;
    periodLabel: string;
    kind: 'debit' | 'credit';
    description: string;
    debit: number;
    credit: number;
  }> = [];

  if (preset === 'all_time' && Math.abs(openingBalance) > 0.001) {
    rawEntries.push({
      dateLabel: 'Devir',
      periodLabel: 'Açılış',
      kind: openingBalance > 0 ? 'debit' : 'credit',
      description: 'Açılış Bakiyesi (Devir)',
      debit: openingBalance > 0 ? openingBalance : 0,
      credit: openingBalance < 0 ? Math.abs(openingBalance) : 0,
    });
  }

  for (const entry of datedEntries) {
    rawEntries.push({
      dateLabel: formatDateTR(entry.date),
      periodLabel: formatMonthLabel(entry.periodMonth),
      kind: entry.kind,
      description: entry.description,
      debit: entry.debit,
      credit: entry.credit,
    });
  }

  let runningBalance = 0;
  const ledgerRows: UnifiedStatementLedgerRow[] = rawEntries.map((entry) => {
    runningBalance = Number((runningBalance + entry.debit - entry.credit).toFixed(2));
    return {
      ...entry,
      balance: runningBalance,
    };
  });

  const totalDebit = Number(ledgerRows.reduce((s, r) => s + r.debit, 0).toFixed(2));
  const totalCredit = Number(ledgerRows.reduce((s, r) => s + r.credit, 0).toFixed(2));
  const hasRefunds = expenseRows.some((r) => r.amount < 0);
  const hasOutgoingPayments = collections.some((c) => c.direction === 'payment');
  const includesOpeningRow = preset === 'all_time' && Math.abs(openingBalance) > 0.001;

  // Summary KPI Cards
  cursorY += 10;
  const isPeriodFiltered = preset !== 'all_time';
  const debitTotalForCard =
    hasRefunds || hasOutgoingPayments || includesOpeningRow ? totalDebit : summary.periodSpent;
  const creditTotalForCard =
    hasRefunds || hasOutgoingPayments || includesOpeningRow ? totalCredit : summary.periodCollected;
  const creditCardLabel = hasRefunds ? 'Alacak (İade & Tahsilat)' : 'Toplam Alacak / Tahsilat';

  const cardsData = isPeriodFiltered
    ? [
        { label: `Toplam Borç (${periodLabel})`, value: formatTRY(debitTotalForCard), color: [15, 23, 42] as const },
        { label: creditCardLabel, value: formatTRY(creditTotalForCard), color: [16, 185, 129] as const },
        { label: `Dönem Bakiyesi`, value: formatTRY(summary.periodRemaining), color: [217, 119, 6] as const },
        { label: `Genel Toplam Bakiye`, value: formatTRY(summary.totalRemaining), color: [225, 29, 72] as const },
      ]
    : [
        { label: 'Toplam Borç', value: formatTRY(debitTotalForCard), color: [15, 23, 42] as const },
        { label: creditCardLabel, value: formatTRY(creditTotalForCard), color: [16, 185, 129] as const },
        { label: 'Kalan Bakiye', value: formatTRY(summary.totalRemaining), color: [217, 119, 6] as const },
      ];

  const gap = 3;
  const boxWidth = (contentWidth - gap * (cardsData.length - 1)) / cardsData.length;
  cardsData.forEach((box, idx) => {
    const x = margin + idx * (boxWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, boxWidth, 17, 2, 2, 'FD');

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(box.label, x + 3, cursorY + 5.5, { maxWidth: boxWidth - 6 });

    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(10);
    doc.setTextColor(box.color[0], box.color[1], box.color[2]);
    doc.text(box.value, x + 3, cursorY + 13, { maxWidth: boxWidth - 6 });
  });

  cursorY += 24;

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Hesap Hareketleri (${ledgerRows.length})`, margin, cursorY);
  cursorY += 2.5;

  if (ledgerRows.length === 0) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('Seçilen dönem için hareket kaydı bulunmuyor.', margin, cursorY + 6);
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, bottom: 14 },
      styles: {
        font: fontFamily,
        fontSize: 7.8,
        cellPadding: { top: 2.1, right: 1.5, bottom: 2.1, left: 1.5 },
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      headStyles: {
        font: fontFamily,
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      // Total contentWidth = 194mm -> 19 + 24 + 73 + 26 + 26 + 26 = 194mm
      columnStyles: {
        0: { cellWidth: 19 },
        1: { cellWidth: 24 },
        2: { cellWidth: 73 },
        3: { cellWidth: 26, halign: 'right' },
        4: { cellWidth: 26, halign: 'right' },
        5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
      },
      head: [['Tarih', 'Dönem', 'Açıklama', 'Borç', 'Alacak', 'Bakiye']],
      body: ledgerRows.map((row) => [
        row.dateLabel,
        row.periodLabel,
        row.description,
        row.debit > 0 ? formatTRY(row.debit) : '-',
        row.credit > 0 ? formatTRY(row.credit) : '-',
        formatTRY(row.balance),
      ]),
      foot: [[
        '',
        '',
        'Dönem Toplamı',
        formatTRY(totalDebit),
        formatTRY(totalCredit),
        formatTRY(runningBalance),
      ]],
      footStyles: {
        font: fontFamily,
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 8,
      },
      didParseCell: (data) => {
        if (data.section === 'head' && data.column.index >= 3) {
          data.cell.styles.halign = 'right';
        }
        if (data.section === 'body') {
          const row = ledgerRows[data.row.index];
          if (!row) return;
          if (data.column.index === 1) {
            data.cell.styles.textColor = [71, 85, 105];
          }
          if (data.column.index === 3 && row.debit > 0) {
            data.cell.styles.textColor = [190, 18, 60];
            data.cell.styles.fontStyle = 'bold';
          }
          if (data.column.index === 4 && row.credit > 0) {
            data.cell.styles.textColor = [5, 150, 105];
            data.cell.styles.fontStyle = 'bold';
          }
          if (data.column.index === 5) {
            data.cell.styles.textColor =
              row.balance > 0 ? [15, 23, 42] : [5, 150, 105];
          }
        }
        if (data.section === 'foot') {
          if (data.column.index === 3) {
            data.cell.styles.halign = 'right';
            data.cell.styles.textColor = [190, 18, 60];
          } else if (data.column.index === 4) {
            data.cell.styles.halign = 'right';
            data.cell.styles.textColor = [5, 150, 105];
          } else if (data.column.index === 5) {
            data.cell.styles.halign = 'right';
          }
        }
      },
    });
  }

  // Page Footer
  const totalPages = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `FinansTakip · ${person.name} · ${periodLabel}`,
      margin,
      pageHeight - 7,
    );
    doc.text(
      `Sayfa ${i} / ${totalPages}`,
      pageWidth - margin,
      pageHeight - 7,
      { align: 'right' },
    );
  }

  const personSlug = sanitizeFileSlug(person.name) || 'Kisi';
  const periodSlug = sanitizeFileSlug(periodLabel) || 'Ekstre';
  doc.save(`${personSlug}_Ekstre_${periodSlug}.pdf`);
}

async function applyNotoFonts(doc: jsPDF): Promise<string> {
  try {
    const fonts = await getNotoFonts();
    doc.addFileToVFS('NotoSans-Regular.ttf', fonts.regular);
    doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal');
    doc.addFileToVFS('NotoSans-Bold.ttf', fonts.bold);
    doc.addFont('NotoSans-Bold.ttf', 'NotoSans', 'bold');
    doc.setFont('NotoSans', 'normal');
  } catch {
    // Fallback to default font
  }
  return doc.getFontList().NotoSans ? 'NotoSans' : 'helvetica';
}

function addPageFooters(doc: jsPDF, fontFamily: string, margin: number, leftText: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(leftText, margin, pageHeight - 7);
    doc.text(`Sayfa ${i} / ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
  }
}

export async function exportExpensesPdf(params: {
  expenses: Expense[];
  creditCards: CreditCard[];
  accounts: Account[];
  people: Person[];
  filterLabel?: string;
}): Promise<void> {
  const { expenses, creditCards, accounts, people, filterLabel } = params;
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const fontFamily = await applyNotoFonts(doc);
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 8;
  const contentWidth = pageWidth - margin * 2; // 281mm
  const todayLabel = formatDateTR(getTodayDateStr());

  // Header band
  doc.setFillColor(12, 19, 34);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setFillColor(16, 185, 129);
  doc.roundedRect(margin, 6, 8, 8, 1.5, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(13.5);
  doc.text('FinansTakip', margin + 11, 11.8);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(filterLabel ? `Harcamalar Raporu · ${filterLabel}` : 'Tüm Harcamalar Raporu', margin + 11, 17.2);

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.setTextColor(248, 250, 252);
  doc.text(`Toplam Kayıt: ${expenses.length}`, pageWidth - margin, 11, { align: 'right' });

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(`Oluşturma: ${todayLabel}`, pageWidth - margin, 16.8, { align: 'right' });

  const sorted = [...expenses].sort((a, b) => b.date.localeCompare(a.date));
  let grossExpenses = 0;
  let totalRefunds = 0;
  let expenseCount = 0;
  let refundCount = 0;

  const rows = sorted.map((e) => {
    const isRefund = e.entryType === 'refund';
    const signed = getSignedExpenseAmount(e);
    if (isRefund) {
      totalRefunds = Number((totalRefunds + Math.abs(signed)).toFixed(2));
      refundCount += 1;
    } else {
      grossExpenses = Number((grossExpenses + signed).toFixed(2));
      expenseCount += 1;
    }
    const card = creditCards.find((c) => c.id === e.cardId);
    const acc = accounts.find((a) => a.id === e.accountId);
    const payerPerson = e.payerPersonId ? people.find((p) => p.id === e.payerPersonId) : undefined;
    const person = people.find((p) => p.id === e.personId);
    const sourceLabel =
      e.paymentMethod === 'card'
        ? card
          ? card.cardLabel
          : 'Kredi Kartı'
        : e.paymentMethod === 'cash'
        ? acc?.name || 'Nakit'
        : payerPerson
        ? `Kişiler · ${payerPerson.name}`
        : 'Kişiler';
    const personLabel = person?.name || (e.isPersonal ? 'Bana Ait' : 'Ortak');
    const instLabel =
      e.installmentCount > 1
        ? `${e.installmentCount} ${isRefund ? 'İade' : 'Taksit'}`
        : isRefund
        ? 'İade'
        : 'Peşin';

    return {
      isRefund,
      signed,
      cells: [
        formatDateTR(e.date),
        formatMonthLabel(e.dueMonth),
        e.description,
        e.category,
        sourceLabel,
        personLabel,
        instLabel,
        isRefund ? `-${formatTRY(Math.abs(signed))}` : formatTRY(signed),
      ],
    };
  });

  const netTotal = Number((grossExpenses - totalRefunds).toFixed(2));

  // KPI cards
  let cursorY = 30;
  const kpiCards = [
    { label: 'Kayıt Dağılımı', value: `${expenseCount} Harcama · ${refundCount} İade`, color: [15, 23, 42] as const },
    { label: 'Toplam Harcama', value: formatTRY(grossExpenses), color: [225, 29, 72] as const },
    { label: 'Toplam İade', value: formatTRY(totalRefunds), color: [16, 185, 129] as const },
    { label: 'Net Harcama Toplamı', value: formatTRY(netTotal), color: [15, 23, 42] as const },
  ];
  const gap = 3.5;
  const boxW = (contentWidth - gap * (kpiCards.length - 1)) / kpiCards.length;
  kpiCards.forEach((box, idx) => {
    const x = margin + idx * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, boxW, 16, 2, 2, 'FD');

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(box.label, x + 3, cursorY + 5.2, { maxWidth: boxW - 6 });

    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(10);
    doc.setTextColor(box.color[0], box.color[1], box.color[2]);
    doc.text(box.value, x + 3, cursorY + 12.2, { maxWidth: boxW - 6 });
  });

  cursorY += 22;

  if (rows.length === 0) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Listelenecek harcama kaydı bulunmuyor.', margin, cursorY + 6);
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, bottom: 14 },
      styles: {
        font: fontFamily,
        fontSize: 7.8,
        cellPadding: { top: 2, right: 1.6, bottom: 2, left: 1.6 },
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      // Total contentWidth = 281mm -> 22 + 26 + 91 + 28 + 38 + 30 + 18 + 28 = 281mm
      columnStyles: {
        0: { cellWidth: 22 },
        1: { cellWidth: 26 },
        2: { cellWidth: 91 },
        3: { cellWidth: 28 },
        4: { cellWidth: 38 },
        5: { cellWidth: 30 },
        6: { cellWidth: 18 },
        7: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
      },
      head: [['Tarih', 'Dönem', 'Açıklama', 'Kategori', 'Kart / Hesap', 'Kişi', 'Taksit', 'Tutar']],
      body: rows.map((r) => r.cells),
      foot: [['', '', `NET TOPLAM (${rows.length} kayıt)`, '', '', '', '', formatTRY(netTotal)]],
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 8.2,
      },
      didParseCell: (data) => {
        if (data.section === 'head' && data.column.index === 7) {
          data.cell.styles.halign = 'right';
        }
        if (data.section === 'body' && data.column.index === 7) {
          const item = rows[data.row.index];
          if (item?.isRefund) {
            data.cell.styles.textColor = [5, 150, 105];
          } else {
            data.cell.styles.textColor = [190, 18, 60];
          }
        }
        if (data.section === 'foot' && data.column.index === 7) {
          data.cell.styles.halign = 'right';
        }
      },
    });
  }

  addPageFooters(doc, fontFamily, margin, `FinansTakip · Harcamalar Raporu · ${todayLabel}`);
  doc.save(`FinansTakip_Harcamalar_${getTodayDateStr()}.pdf`);
}

export async function exportSingleCardMovementsPdf(params: {
  card: CreditCard;
  selectedMonth: string;
  viewMode: 'period' | 'all';
  slices: Array<{
    expense: Expense;
    sliceIndex: number;
    totalSlices: number;
    amount: number;
  }>;
  cardExpenses: Expense[];
  payments: CardPayment[];
  accounts: Account[];
  people: Person[];
  periodSummary: {
    rawUnpaidTotal: number;
    appliedPayment: number;
    netDue: number;
  };
  overallUsed: number;
}): Promise<void> {
  const {
    card,
    selectedMonth,
    viewMode,
    slices,
    cardExpenses,
    payments,
    accounts,
    people,
    periodSummary,
    overallUsed,
  } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const fontFamily = await applyNotoFonts(doc);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 8;
  const contentWidth = pageWidth - margin * 2; // 194mm
  const todayLabel = formatDateTR(getTodayDateStr());
  const viewLabel = viewMode === 'period' ? formatMonthLabel(selectedMonth) : 'Tüm Hareketler';

  // Header band
  doc.setFillColor(12, 19, 34);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(16, 185, 129);
  doc.roundedRect(margin, 6.5, 8, 8, 1.5, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(13.5);
  doc.text('FinansTakip', margin + 11, 12.5);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`${card.bankName} · ${card.cardLabel} Kart Hareketleri`, margin + 11, 18);

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.setTextColor(248, 250, 252);
  doc.text(`Görünüm: ${viewLabel}`, pageWidth - margin, 11.5, { align: 'right' });

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(`Oluşturma: ${todayLabel}`, pageWidth - margin, 17.5, { align: 'right' });

  let cursorY = 34;
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`${card.bankName} · ${card.cardLabel}`, margin, cursorY);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Kesim: Ayın ${card.cutoffDay}'i · Son Ödeme: Ayın ${card.dueDay}'i · Limit: ${formatTRY(card.limit)}`,
    margin,
    cursorY + 5,
  );

  cursorY += 10;

  if (viewMode === 'period') {
    const periodGross = Number(
      slices.filter((s) => s.amount > 0).reduce((sum, s) => sum + s.amount, 0).toFixed(2),
    );
    const periodRefunds = Number(
      slices.filter((s) => s.amount < 0).reduce((sum, s) => sum + Math.abs(s.amount), 0).toFixed(2),
    );

    const kpis = [
      { label: 'Dönem Harcaması', value: formatTRY(periodGross), color: [15, 23, 42] as const },
      { label: 'Dönem İadesi', value: formatTRY(periodRefunds), color: [16, 185, 129] as const },
      { label: 'Ödeme Mahsubu', value: formatTRY(periodSummary.appliedPayment), color: [5, 150, 105] as const },
      {
        label: 'Net Dönem Borcu',
        value: formatTRY(periodSummary.netDue),
        color: periodSummary.netDue > 0 ? ([225, 29, 72] as const) : ([16, 185, 129] as const),
      },
    ];
    const gap = 3;
    const boxW = (contentWidth - gap * (kpis.length - 1)) / kpis.length;
    kpis.forEach((box, idx) => {
      const x = margin + idx * (boxW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, cursorY, boxW, 17, 2, 2, 'FD');
      doc.setFont(fontFamily, 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(box.label, x + 3, cursorY + 5.5, { maxWidth: boxW - 6 });
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(9.8);
      doc.setTextColor(box.color[0], box.color[1], box.color[2]);
      doc.text(box.value, x + 3, cursorY + 13, { maxWidth: boxW - 6 });
    });

    cursorY += 23;
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${formatMonthLabel(selectedMonth)} Dönemi Kart Hareketleri (${slices.length})`, margin, cursorY);
    cursorY += 2.5;

    if (slices.length === 0) {
      doc.setFont(fontFamily, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text('Bu dönem için kart hareketi bulunmuyor.', margin, cursorY + 6);
    } else {
      const periodNet = Number(slices.reduce((s, sl) => s + sl.amount, 0).toFixed(2));
      autoTable(doc, {
        startY: cursorY,
        margin: { left: margin, right: margin, bottom: 14 },
        styles: {
          font: fontFamily,
          fontSize: 7.8,
          cellPadding: { top: 2, right: 1.6, bottom: 2, left: 1.6 },
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [15, 23, 42],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8,
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        // Total = 194mm -> 20 + 70 + 28 + 26 + 24 + 26 = 194mm
        columnStyles: {
          0: { cellWidth: 20 },
          1: { cellWidth: 70 },
          2: { cellWidth: 28 },
          3: { cellWidth: 26 },
          4: { cellWidth: 24 },
          5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
        },
        head: [['Tarih', 'Açıklama', 'Kategori', 'Kişi', 'Taksit', 'Tutar']],
        body: slices.map((sl) => {
          const exp = sl.expense;
          const isRefund = exp.entryType === 'refund';
          const person = people.find((p) => p.id === exp.personId);
          const sliceLabel =
            sl.totalSlices > 1
              ? `${sl.sliceIndex}/${sl.totalSlices} ${isRefund ? 'İade' : 'Taksit'}`
              : isRefund
              ? 'İade'
              : 'Peşin';
          return [
            formatDateTR(exp.date),
            exp.description,
            exp.category,
            person?.name || (exp.isPersonal ? 'Bana Ait' : 'Ortak'),
            sliceLabel,
            formatTRY(sl.amount),
          ];
        }),
        foot: [['', 'Dönem Hareketleri Net Toplamı', '', '', '', formatTRY(periodNet)]],
        footStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
          fontSize: 8,
        },
        didParseCell: (data) => {
          if ((data.section === 'head' || data.section === 'foot') && data.column.index === 5) {
            data.cell.styles.halign = 'right';
          }
          if (data.section === 'body' && data.column.index === 5) {
            const sl = slices[data.row.index];
            if (sl && sl.amount < 0) {
              data.cell.styles.textColor = [5, 150, 105];
            }
          }
        },
      });
    }
  } else {
    const sortedExps = [...cardExpenses].sort((a, b) => b.date.localeCompare(a.date));
    const sortedPays = [...payments].sort((a, b) => b.date.localeCompare(a.date));
    const grossExps = Number(
      sortedExps
        .filter((e) => e.entryType !== 'refund')
        .reduce((s, e) => s + getSignedExpenseAmount(e), 0)
        .toFixed(2),
    );
    const totalRefs = Number(
      sortedExps
        .filter((e) => e.entryType === 'refund')
        .reduce((s, e) => s + Math.abs(getSignedExpenseAmount(e)), 0)
        .toFixed(2),
    );
    const totalPays = Number(sortedPays.reduce((s, p) => s + p.amount, 0).toFixed(2));

    const kpis = [
      { label: 'Toplam Harcama', value: formatTRY(grossExps), color: [15, 23, 42] as const },
      { label: 'Toplam İade', value: formatTRY(totalRefs), color: [16, 185, 129] as const },
      { label: 'Kart Ödemeleri', value: formatTRY(totalPays), color: [5, 150, 105] as const },
      {
        label: 'Güncel Kalan Borç',
        value: formatTRY(overallUsed),
        color: overallUsed > 0 ? ([225, 29, 72] as const) : ([16, 185, 129] as const),
      },
    ];
    const gap = 3;
    const boxW = (contentWidth - gap * (kpis.length - 1)) / kpis.length;
    kpis.forEach((box, idx) => {
      const x = margin + idx * (boxW + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, cursorY, boxW, 17, 2, 2, 'FD');
      doc.setFont(fontFamily, 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(box.label, x + 3, cursorY + 5.5, { maxWidth: boxW - 6 });
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(9.8);
      doc.setTextColor(box.color[0], box.color[1], box.color[2]);
      doc.text(box.value, x + 3, cursorY + 13, { maxWidth: boxW - 6 });
    });

    cursorY += 23;
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Tüm Kart Harcamaları ve İadeler (${sortedExps.length})`, margin, cursorY);
    cursorY += 2.5;

    if (sortedExps.length > 0) {
      const expNet = Number((grossExps - totalRefs).toFixed(2));
      autoTable(doc, {
        startY: cursorY,
        margin: { left: margin, right: margin, bottom: 14 },
        styles: {
          font: fontFamily,
          fontSize: 7.7,
          cellPadding: { top: 2, right: 1.5, bottom: 2, left: 1.5 },
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [15, 23, 42],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8,
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        // 194mm -> 20 + 24 + 72 + 28 + 24 + 26 = 194mm
        columnStyles: {
          0: { cellWidth: 20 },
          1: { cellWidth: 24 },
          2: { cellWidth: 72 },
          3: { cellWidth: 28 },
          4: { cellWidth: 24 },
          5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
        },
        head: [['Tarih', 'İlk Dönem', 'Açıklama', 'Kategori', 'Taksit', 'Tutar']],
        body: sortedExps.map((exp) => {
          const isRefund = exp.entryType === 'refund';
          const signed = getSignedExpenseAmount(exp);
          const instLabel =
            exp.installmentCount > 1
              ? `${exp.installmentCount} ${isRefund ? 'Dönem İade' : 'Taksit'}`
              : isRefund
              ? 'İade'
              : 'Peşin';
          return [
            formatDateTR(exp.date),
            formatMonthLabel(exp.dueMonth),
            exp.description,
            exp.category,
            instLabel,
            isRefund ? `-${formatTRY(Math.abs(signed))}` : formatTRY(signed),
          ];
        }),
        foot: [['', '', `Net Harcama / İade Toplamı`, '', '', formatTRY(expNet)]],
        footStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
          fontSize: 8,
        },
        didParseCell: (data) => {
          if ((data.section === 'head' || data.section === 'foot') && data.column.index === 5) {
            data.cell.styles.halign = 'right';
          }
          if (data.section === 'body' && data.column.index === 5) {
            const exp = sortedExps[data.row.index];
            if (exp?.entryType === 'refund') {
              data.cell.styles.textColor = [5, 150, 105];
            }
          }
        },
      });
      const lastY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
      cursorY = (lastY ?? cursorY) + 8;
    } else {
      doc.setFont(fontFamily, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text('Bu karta ait harcama bulunmuyor.', margin, cursorY + 6);
      cursorY += 14;
    }

    if (sortedPays.length > 0) {
      if (cursorY > pageHeight - 36) {
        doc.addPage();
        cursorY = 16;
      }
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`Yapılan Kart Ödemeleri (${sortedPays.length})`, margin, cursorY);
      cursorY += 2.5;

      autoTable(doc, {
        startY: cursorY,
        margin: { left: margin, right: margin, bottom: 14 },
        styles: {
          font: fontFamily,
          fontSize: 7.8,
          cellPadding: { top: 2, right: 1.6, bottom: 2, left: 1.6 },
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [15, 23, 42],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8,
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        // 194mm -> 24 + 92 + 50 + 28 = 194mm
        columnStyles: {
          0: { cellWidth: 24 },
          1: { cellWidth: 92 },
          2: { cellWidth: 50 },
          3: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
        },
        head: [['Tarih', 'Açıklama', 'Ödenen Hesap', 'Tutar']],
        body: sortedPays.map((p) => {
          const acc = accounts.find((a) => a.id === p.accountId);
          return [
            formatDateTR(p.date),
            p.note || 'Kart Ödemesi',
            acc?.name || 'Hesaptan düşülmedi',
            formatTRY(p.amount),
          ];
        }),
        foot: [['', 'Toplam Kart Ödemesi', '', formatTRY(totalPays)]],
        footStyles: {
          fillColor: [241, 245, 249],
          textColor: [5, 150, 105],
          fontStyle: 'bold',
          fontSize: 8,
        },
        didParseCell: (data) => {
          if ((data.section === 'head' || data.section === 'foot') && data.column.index === 3) {
            data.cell.styles.halign = 'right';
          }
          if (data.section === 'body' && data.column.index === 3) {
            data.cell.styles.textColor = [5, 150, 105];
          }
        },
      });
    }
  }

  addPageFooters(doc, fontFamily, margin, `FinansTakip · ${card.bankName} ${card.cardLabel} · ${viewLabel}`);
  const cardSlug = sanitizeFileSlug(card.cardLabel) || 'Kart';
  const suffix = viewMode === 'period' ? selectedMonth : 'Tumu';
  doc.save(`FinansTakip_${cardSlug}_Hareketler_${suffix}.pdf`);
}

export async function exportAllCardsMovementsPdf(params: {
  selectedMonth: string;
  cardSummaryRows: Array<{
    card: CreditCard;
    limit: number;
    remainingLimit: number;
    ownUsed: number;
    periodNetDue: number;
    periodSliceCount: number;
  }>;
  periodSlices: Array<{
    card: CreditCard;
    expense: Expense;
    sliceIndex: number;
    totalSlices: number;
    amount: number;
  }>;
  cardPayments: CardPayment[];
  creditCards: CreditCard[];
  accounts: Account[];
  people: Person[];
}): Promise<void> {
  const {
    selectedMonth,
    cardSummaryRows,
    periodSlices,
    cardPayments,
    creditCards,
    accounts,
    people,
  } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const fontFamily = await applyNotoFonts(doc);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 8;
  const contentWidth = pageWidth - margin * 2; // 281mm
  const todayLabel = formatDateTR(getTodayDateStr());
  const monthLabel = formatMonthLabel(selectedMonth);

  // Header band
  doc.setFillColor(12, 19, 34);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setFillColor(16, 185, 129);
  doc.roundedRect(margin, 6, 8, 8, 1.5, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(13.5);
  doc.text('FinansTakip', margin + 11, 11.8);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Kredi Kartları ve Dönem Hareketleri Raporu', margin + 11, 17.2);

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.setTextColor(248, 250, 252);
  doc.text(`Dönem: ${monthLabel}`, pageWidth - margin, 11, { align: 'right' });

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(`Oluşturma: ${todayLabel}`, pageWidth - margin, 16.8, { align: 'right' });

  const totalOwnUsed = Number(cardSummaryRows.reduce((s, r) => s + r.ownUsed, 0).toFixed(2));
  const totalPeriodDue = Number(cardSummaryRows.reduce((s, r) => s + r.periodNetDue, 0).toFixed(2));

  let cursorY = 30;
  const kpis = [
    { label: 'Kayıtlı Kart', value: `${cardSummaryRows.length} Kart`, color: [15, 23, 42] as const },
    { label: 'Toplam Güncel Borç', value: formatTRY(totalOwnUsed), color: [225, 29, 72] as const },
    {
      label: `${monthLabel} Dönem Borcu`,
      value: formatTRY(totalPeriodDue),
      color: totalPeriodDue > 0 ? ([225, 29, 72] as const) : ([16, 185, 129] as const),
    },
    { label: 'Dönem Hareket Sayısı', value: `${periodSlices.length} Hareket`, color: [15, 23, 42] as const },
  ];
  const gap = 3.5;
  const boxW = (contentWidth - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((box, idx) => {
    const x = margin + idx * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, boxW, 16, 2, 2, 'FD');
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(box.label, x + 3, cursorY + 5.2, { maxWidth: boxW - 6 });
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(10);
    doc.setTextColor(box.color[0], box.color[1], box.color[2]);
    doc.text(box.value, x + 3, cursorY + 12.2, { maxWidth: boxW - 6 });
  });

  cursorY += 22;
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Kart Bazlı Dönem Özeti', margin, cursorY);
  cursorY += 2.5;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin, bottom: 14 },
    styles: {
      font: fontFamily,
      fontSize: 8,
      cellPadding: { top: 2.1, right: 1.8, bottom: 2.1, left: 1.8 },
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    // 281mm -> 48 + 48 + 42 + 42 + 42 + 42 + 17 = 281mm
    columnStyles: {
      0: { cellWidth: 48 },
      1: { cellWidth: 48, fontStyle: 'bold' },
      2: { cellWidth: 42, halign: 'right' },
      3: { cellWidth: 42, halign: 'right' },
      4: { cellWidth: 42, halign: 'right' },
      5: { cellWidth: 42, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 17, halign: 'right' },
    },
    head: [['Banka', 'Kart', 'Limit', 'Kalan Limit', 'Güncel Borç', `${monthLabel} Borcu`, 'İşlem']],
    body: cardSummaryRows.map((r) => [
      r.card.bankName,
      r.card.cardLabel,
      formatTRY(r.limit),
      formatTRY(r.remainingLimit),
      formatTRY(r.ownUsed),
      formatTRY(r.periodNetDue),
      String(r.periodSliceCount),
    ]),
    foot: [['TOPLAM', '', '', '', formatTRY(totalOwnUsed), formatTRY(totalPeriodDue), String(periodSlices.length)]],
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8.2,
    },
    didParseCell: (data) => {
      if ((data.section === 'head' || data.section === 'foot') && data.column.index >= 2) {
        data.cell.styles.halign = 'right';
      }
    },
  });

  const afterSummaryY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
  cursorY = (afterSummaryY ?? cursorY) + 8;

  if (cursorY > pageHeight - 36) {
    doc.addPage();
    cursorY = 16;
  }

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`${monthLabel} Dönemi Kart Hareketleri (${periodSlices.length})`, margin, cursorY);
  cursorY += 2.5;

  const sortedSlices = [...periodSlices].sort((a, b) => b.expense.date.localeCompare(a.expense.date));
  if (sortedSlices.length === 0) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`${monthLabel} dönemine ait kart hareketi bulunmuyor.`, margin, cursorY + 6);
    cursorY += 14;
  } else {
    const periodSliceSum = Number(sortedSlices.reduce((s, sl) => s + sl.amount, 0).toFixed(2));
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, bottom: 14 },
      styles: {
        font: fontFamily,
        fontSize: 7.8,
        cellPadding: { top: 2, right: 1.6, bottom: 2, left: 1.6 },
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      // 281mm -> 22 + 38 + 101 + 32 + 34 + 26 + 28 = 281mm
      columnStyles: {
        0: { cellWidth: 22 },
        1: { cellWidth: 38 },
        2: { cellWidth: 101 },
        3: { cellWidth: 32 },
        4: { cellWidth: 34 },
        5: { cellWidth: 26 },
        6: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
      },
      head: [['Tarih', 'Kart', 'Açıklama', 'Kategori', 'Kişi', 'Taksit', 'Tutar']],
      body: sortedSlices.map((sl) => {
        const exp = sl.expense;
        const isRefund = exp.entryType === 'refund';
        const person = people.find((p) => p.id === exp.personId);
        const sliceLabel =
          sl.totalSlices > 1
            ? `${sl.sliceIndex}/${sl.totalSlices} ${isRefund ? 'İade' : 'Taksit'}`
            : isRefund
            ? 'İade'
            : 'Peşin';
        return [
          formatDateTR(exp.date),
          sl.card.cardLabel,
          exp.description,
          exp.category,
          person?.name || (exp.isPersonal ? 'Bana Ait' : 'Ortak'),
          sliceLabel,
          formatTRY(sl.amount),
        ];
      }),
      foot: [['', '', 'Dönem Hareketleri Toplamı', '', '', '', formatTRY(periodSliceSum)]],
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 8,
      },
      didParseCell: (data) => {
        if ((data.section === 'head' || data.section === 'foot') && data.column.index === 6) {
          data.cell.styles.halign = 'right';
        }
        if (data.section === 'body' && data.column.index === 6) {
          const sl = sortedSlices[data.row.index];
          if (sl && sl.amount < 0) {
            data.cell.styles.textColor = [5, 150, 105];
          }
        }
      },
    });
    const afterSlicesY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
    cursorY = (afterSlicesY ?? cursorY) + 8;
  }

  const sortedPayments = [...cardPayments].sort((a, b) => b.date.localeCompare(a.date));
  if (sortedPayments.length > 0) {
    if (cursorY > pageHeight - 36) {
      doc.addPage();
      cursorY = 16;
    }
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Yapılan Kart Ödemeleri (${sortedPayments.length})`, margin, cursorY);
    cursorY += 2.5;

    const totalPays = Number(sortedPayments.reduce((s, p) => s + p.amount, 0).toFixed(2));
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, bottom: 14 },
      styles: {
        font: fontFamily,
        fontSize: 7.8,
        cellPadding: { top: 2, right: 1.6, bottom: 2, left: 1.6 },
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      // 281mm -> 26 + 52 + 115 + 56 + 32 = 281mm
      columnStyles: {
        0: { cellWidth: 26 },
        1: { cellWidth: 52 },
        2: { cellWidth: 115 },
        3: { cellWidth: 56 },
        4: { cellWidth: 32, halign: 'right', fontStyle: 'bold' },
      },
      head: [['Tarih', 'Kart', 'Açıklama', 'Ödenen Hesap', 'Tutar']],
      body: sortedPayments.map((p) => {
        const card = creditCards.find((c) => c.id === p.cardId);
        const acc = accounts.find((a) => a.id === p.accountId);
        return [
          formatDateTR(p.date),
          card ? `${card.bankName} · ${card.cardLabel}` : 'Kart',
          p.note || 'Kart Ödemesi',
          acc?.name || 'Hesaptan düşülmedi',
          formatTRY(p.amount),
        ];
      }),
      foot: [['', '', 'Toplam Kart Ödemesi', '', formatTRY(totalPays)]],
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [5, 150, 105],
        fontStyle: 'bold',
        fontSize: 8,
      },
      didParseCell: (data) => {
        if ((data.section === 'head' || data.section === 'foot') && data.column.index === 4) {
          data.cell.styles.halign = 'right';
        }
        if (data.section === 'body' && data.column.index === 4) {
          data.cell.styles.textColor = [5, 150, 105];
        }
      },
    });
  }

  addPageFooters(doc, fontFamily, margin, `FinansTakip · Kredi Kartları (${monthLabel}) · ${todayLabel}`);
  doc.save(`FinansTakip_Kart_Hareketleri_${selectedMonth}.pdf`);
}

export async function exportCategoryExpensesPdf(params: {
  categoryName: string;
  monthKey: string;
  scopeLabel: string;
  totalAmount: number;
  items: Array<{
    date: string;
    title: string;
    subtitle: string;
    amount: number;
    isRefund: boolean;
  }>;
}): Promise<void> {
  const { categoryName, monthKey, scopeLabel, totalAmount, items } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const fontFamily = await applyNotoFonts(doc);
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 8;
  const contentWidth = pageWidth - margin * 2; // 194mm
  const todayLabel = formatDateTR(getTodayDateStr());
  const monthLabel = formatMonthLabel(monthKey);

  // Header Band
  doc.setFillColor(12, 19, 34);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(16, 185, 129);
  doc.roundedRect(margin, 6.5, 8, 8, 1.5, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(13.5);
  doc.text('FinansTakip', margin + 11, 12.5);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`${categoryName} · Kategori Harcamaları`, margin + 11, 18);

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9);
  doc.setTextColor(248, 250, 252);
  doc.text(`Dönem: ${monthLabel}`, pageWidth - margin, 11.5, { align: 'right' });

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(`Oluşturma: ${todayLabel}`, pageWidth - margin, 17.5, { align: 'right' });

  let cursorY = 33;
  const kpis = [
    { label: 'Kategori / Kapsam', value: `${categoryName} (${scopeLabel})`, color: [15, 23, 42] as const },
    { label: 'İşlem Sayısı', value: `${items.length} işlem`, color: [15, 23, 42] as const },
    { label: 'Net Harcama Toplamı', value: formatTRY(totalAmount), color: [225, 29, 72] as const },
  ];
  const gap = 3;
  const boxW = (contentWidth - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((box, idx) => {
    const x = margin + idx * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, boxW, 17, 2, 2, 'FD');
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(box.label, x + 3, cursorY + 5.5, { maxWidth: boxW - 6 });
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(box.color[0], box.color[1], box.color[2]);
    doc.text(box.value, x + 3, cursorY + 13, { maxWidth: boxW - 6 });
  });

  cursorY += 23;
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`${categoryName} — ${monthLabel} Harcamaları (${items.length})`, margin, cursorY);
  cursorY += 2.5;

  if (items.length === 0) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('Bu kategori için harcama bulunmuyor.', margin, cursorY + 6);
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin, bottom: 14 },
      styles: {
        font: fontFamily,
        fontSize: 7.8,
        cellPadding: { top: 2.1, right: 1.5, bottom: 2.1, left: 1.5 },
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      headStyles: {
        font: fontFamily,
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      // 194mm -> 22 + 68 + 60 + 18 + 26 = 194mm
      columnStyles: {
        0: { cellWidth: 22 },
        1: { cellWidth: 68 },
        2: { cellWidth: 60 },
        3: { cellWidth: 18 },
        4: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
      },
      head: [['Tarih', 'Açıklama', 'Detay / Ödeme', 'Tür', 'Tutar']],
      body: items.map((item) => [
        formatDateTR(item.date),
        item.title,
        item.subtitle,
        item.isRefund ? 'İade' : 'Harcama',
        item.isRefund ? `-${formatTRY(Math.abs(item.amount))}` : formatTRY(item.amount),
      ]),
      foot: [['', `NET TOPLAM (${items.length} işlem)`, '', '', formatTRY(totalAmount)]],
      footStyles: {
        font: fontFamily,
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 8,
      },
      didParseCell: (data) => {
        if ((data.section === 'head' || data.section === 'foot') && data.column.index === 4) {
          data.cell.styles.halign = 'right';
        }
        if (data.section === 'body' && data.column.index === 4) {
          const item = items[data.row.index];
          if (item?.isRefund) {
            data.cell.styles.textColor = [5, 150, 105];
          }
        }
      },
    });
  }

  addPageFooters(doc, fontFamily, margin, `FinansTakip · ${categoryName} (${monthLabel}) · ${todayLabel}`);
  const catSlug = sanitizeFileSlug(categoryName) || 'Kategori';
  doc.save(`FinansTakip_${catSlug}_${monthKey}.pdf`);
}
