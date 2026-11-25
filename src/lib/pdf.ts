import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Account,
  CollectionEntry,
  CreditCard,
  PeriodPreset,
  Person,
} from '../types/finance';
import {
  formatDateTR,
  formatMonthLabel,
  formatTRY,
  getPeriodSubtitle,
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
  expenseRows: PersonStatementExpenseRow[];
  collections: CollectionEntry[];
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
  date: string;
  periodMonth: string;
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
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function getNotoFonts(): Promise<{ regular: string; bold: string }> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = Promise.all([
      fetchFontBase64('/fonts/NotoSans-Regular.ttf'),
      fetchFontBase64('/fonts/NotoSans-Bold.ttf'),
    ]).then(([regular, bold]) => ({ regular, bold }));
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
    expenseRows,
    collections,
    summary,
  } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  try {
    const fonts = await getNotoFonts();
    doc.addFileToVFS('NotoSans-Regular.ttf', fonts.regular);
    doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal');
    doc.addFileToVFS('NotoSans-Bold.ttf', fonts.bold);
    doc.addFont('NotoSans-Bold.ttf', 'NotoSans', 'bold');
    doc.setFont('NotoSans', 'normal');
  } catch {
    // Fallback to default font if local font file could not be loaded
  }

  const fontFamily = doc.getFontList().NotoSans ? 'NotoSans' : 'helvetica';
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
  doc.text(person.relation ? `Yakınlık / Rol: ${person.relation}` : 'Cari Hesap Özeti', margin, cursorY + 5);

  // Summary KPI Cards
  cursorY += 10;
  const isPeriodFiltered = preset !== 'all_time';
  const cardsData = isPeriodFiltered
    ? [
        { label: `Toplam Borç (${periodLabel})`, value: formatTRY(summary.periodSpent), color: [15, 23, 42] as const },
        { label: `Toplam Alacak / Tahsilat`, value: formatTRY(summary.periodCollected), color: [16, 185, 129] as const },
        { label: `Dönem Bakiyesi`, value: formatTRY(summary.periodRemaining), color: [217, 119, 6] as const },
        { label: `Genel Toplam Bakiye`, value: formatTRY(summary.totalRemaining), color: [225, 29, 72] as const },
      ]
    : [
        { label: 'Toplam Borç', value: formatTRY(summary.periodSpent), color: [15, 23, 42] as const },
        { label: 'Toplam Alacak / Tahsilat', value: formatTRY(summary.periodCollected), color: [16, 185, 129] as const },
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

  // Build unified chronological ledger (Tarih | Dönem | Açıklama | Borç | Alacak | Bakiye)
  const rawEntries: Array<{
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
      kind: 'debit' as const,
      description: row.description,
      debit: row.amount,
      credit: 0,
    })),
    ...collections.map((col) => ({
      date: col.date,
      periodMonth: col.periodMonth || col.date.slice(0, 7),
      kind: 'credit' as const,
      description: col.note || 'Tahsilat',
      debit: 0,
      credit: col.amount,
    })),
  ];

  // Sort chronologically (oldest first so running balance is natural); debits before credits on same date
  rawEntries.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    if (a.kind !== b.kind) return a.kind === 'debit' ? -1 : 1;
    return a.description.localeCompare(b.description, 'tr-TR');
  });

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
      margin: { left: margin, right: margin },
      styles: {
        font: fontFamily,
        fontSize: 7.8,
        cellPadding: { top: 2.1, right: 1.6, bottom: 2.1, left: 1.6 },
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
      // Total contentWidth = 194mm -> 18.5 + 21.5 + 90 + 21 + 21 + 22 = 194mm
      columnStyles: {
        0: { cellWidth: 18.5 },
        1: { cellWidth: 21.5 },
        2: { cellWidth: 90 },
        3: { cellWidth: 21, halign: 'right' },
        4: { cellWidth: 21, halign: 'right' },
        5: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
      },
      head: [['Tarih', 'Dönem', 'Açıklama', 'Borç', 'Alacak', 'Bakiye']],
      body: ledgerRows.map((row) => [
        formatDateTR(row.date),
        formatMonthLabel(row.periodMonth),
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
