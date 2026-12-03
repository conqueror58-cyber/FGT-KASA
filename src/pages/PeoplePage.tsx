import React, { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileDown,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useFinans } from '../context/FinansContext';
import {
  AvatarColor,
  CollectionDirection,
  CollectionEntry,
  PeriodPreset,
  Person,
} from '../types/finance';
import {
  addMonths,
  formatDateTR,
  formatMonthLabel,
  formatTRY,
  getExpenseInstallmentSlices,
  getMonthOptions,
  getPeriodSubtitle,
  getSignedExpenseAmount,
  getTodayDateStr,
  isMonthInPeriod,
} from '../lib/format';
import { exportPersonStatementPdf, PersonStatementExpenseRow } from '../lib/pdf';
import { exportPersonStatementExcel } from '../lib/excel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PeriodSelector } from '../components/PeriodSelector';

type StatementPeriodMode = PeriodPreset | 'custom_range' | 'date_range';

const STATEMENT_PERIOD_OPTIONS: { value: StatementPeriodMode; label: string }[] = [
  { value: 'this_month', label: 'Bu ay' },
  { value: 'last_month', label: 'Geçen ay' },
  { value: 'last_3_months', label: 'Son 3 ay' },
  { value: 'this_year', label: 'Bu yıl' },
  { value: 'custom_range', label: 'Dönem aralığı (Ay)' },
  { value: 'date_range', label: 'Tarih aralığı (Gün)' },
  { value: 'all_time', label: 'Tüm zamanlar' },
];

const AVATAR_STYLES: Record<AvatarColor, string> = {
  emerald: 'bg-emerald-500 text-white',
  blue: 'bg-blue-500 text-white',
  pink: 'bg-pink-500 text-white',
  orange: 'bg-orange-500 text-white',
  violet: 'bg-violet-500 text-white',
  teal: 'bg-teal-500 text-white',
  slate: 'bg-slate-600 text-white',
};

const AVATAR_COLORS: { value: AvatarColor; label: string; dot: string }[] = [
  { value: 'emerald', label: 'Zümrüt', dot: 'bg-emerald-500' },
  { value: 'blue', label: 'Mavi', dot: 'bg-blue-500' },
  { value: 'pink', label: 'Pembe', dot: 'bg-pink-500' },
  { value: 'orange', label: 'Turuncu', dot: 'bg-orange-500' },
  { value: 'violet', label: 'Mor', dot: 'bg-violet-500' },
  { value: 'teal', label: 'Deniz', dot: 'bg-teal-500' },
  { value: 'slate', label: 'Arduvaz', dot: 'bg-slate-600' },
];

export function PeoplePage() {
  const {
    people,
    personMetricsMap,
    expenses,
    collections,
    accounts,
    creditCards,
    periodPreset,
    setPeriodPreset,
    anchorMonth,
    setAnchorMonth,
    savePerson,
    deletePerson,
    saveCollection,
    deleteCollection,
    pushToast,
  } = useFinans();

  const [formOpen, setFormOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('');
  const [avatarColor, setAvatarColor] = useState<AvatarColor>('emerald');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [submitting, setSubmitting] = useState(false);

  const [statementPersonId, setStatementPersonId] = useState<string | null>(null);
  const statementPerson = useMemo(
    () => (statementPersonId ? people.find((p) => p.id === statementPersonId) ?? null : null),
    [people, statementPersonId],
  );
  const [stmtMode, setStmtMode] = useState<StatementPeriodMode>(periodPreset);
  const [stmtAnchorMonth, setStmtAnchorMonth] = useState<string>(anchorMonth);
  const [stmtStartMonth, setStmtStartMonth] = useState<string>(() => addMonths(anchorMonth, -2));
  const [stmtEndMonth, setStmtEndMonth] = useState<string>(anchorMonth);
  const [stmtStartDate, setStmtStartDate] = useState<string>(() => `${anchorMonth}-01`);
  const [stmtEndDate, setStmtEndDate] = useState<string>(() => getTodayDateStr());
  const [exportingPdf, setExportingPdf] = useState(false);

  const collectionFormRef = useRef<HTMLFormElement | null>(null);
  const [editingCollection, setEditingCollection] = useState<CollectionEntry | null>(null);
  const [colDirection, setColDirection] = useState<CollectionDirection>('collection');
  const [colAmount, setColAmount] = useState('');
  const [colDate, setColDate] = useState(getTodayDateStr());
  const [colPeriodMonth, setColPeriodMonth] = useState(anchorMonth);
  const [colPeriodTouched, setColPeriodTouched] = useState(false);
  const [colAccountId, setColAccountId] = useState('');
  const [colNote, setColNote] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Person | null>(null);

  const cardMap = useMemo(
    () => new Map(creditCards.map((c) => [c.id, c])),
    [creditCards],
  );
  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );

  const openAddModal = () => {
    setEditingPerson(null);
    setName('');
    setRelation('');
    setAvatarColor('emerald');
    setOpeningBalance('0');
    setFormOpen(true);
  };

  const openEditModal = (person: Person) => {
    setEditingPerson(person);
    setName(person.name);
    setRelation(person.relation);
    setAvatarColor(person.avatarColor);
    setOpeningBalance(String(person.openingBalance ?? 0));
    setFormOpen(true);
  };

  const openStatementModal = (person: Person) => {
    setStatementPersonId(person.id);
    setStmtMode(periodPreset);
    setStmtAnchorMonth(anchorMonth);
    setStmtStartMonth(addMonths(anchorMonth, -2));
    setStmtEndMonth(anchorMonth);
    const today = getTodayDateStr();
    const [ay, am] = anchorMonth.split('-').map(Number);
    const lastDayNum = ay && am ? new Date(ay, am, 0).getDate() : 28;
    const anchorMonthEnd = `${anchorMonth}-${String(lastDayNum).padStart(2, '0')}`;
    setStmtStartDate(`${anchorMonth}-01`);
    setStmtEndDate(anchorMonth === today.slice(0, 7) ? today : anchorMonthEnd);
    const currentNet = personMetricsMap[person.id]?.remainingReceivable || 0;
    setEditingCollection(null);
    setColDirection(currentNet < 0 ? 'payment' : 'collection');
    setColDate(today);
    setColPeriodMonth(periodPreset === 'all_time' ? today.slice(0, 7) : anchorMonth);
    setColPeriodTouched(false);
    setColAccountId('');
    setColAmount('');
    setColNote('');
  };

  const handleSavePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const parsedOpening = Number(openingBalance);
      await savePerson(
        {
          name: name.trim().toLocaleUpperCase('tr-TR'),
          relation: relation.trim().toLocaleUpperCase('tr-TR'),
          avatarColor,
          openingBalance: Number.isFinite(parsedOpening) ? parsedOpening : 0,
        },
        editingPerson?.id,
      );
      setFormOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const collectionMonthOptions = useMemo(() => {
    const set = new Set<string>(getMonthOptions(stmtAnchorMonth));
    set.add(colDate.slice(0, 7));
    set.add(colPeriodMonth);
    return Array.from(set).sort();
  }, [stmtAnchorMonth, colDate, colPeriodMonth]);

  const normalizedRange = useMemo(() => {
    const a = /^\d{4}-\d{2}$/.test(stmtStartMonth) ? stmtStartMonth : stmtAnchorMonth;
    const b = /^\d{4}-\d{2}$/.test(stmtEndMonth) ? stmtEndMonth : stmtAnchorMonth;
    return a <= b ? { start: a, end: b } : { start: b, end: a };
  }, [stmtStartMonth, stmtEndMonth, stmtAnchorMonth]);

  const normalizedDateRange = useMemo(() => {
    const fallbackStart = `${stmtAnchorMonth}-01`;
    const fallbackEnd = getTodayDateStr();
    const a = /^\d{4}-\d{2}-\d{2}$/.test(stmtStartDate) ? stmtStartDate : fallbackStart;
    const b = /^\d{4}-\d{2}-\d{2}$/.test(stmtEndDate) ? stmtEndDate : fallbackEnd;
    return a <= b ? { start: a, end: b } : { start: b, end: a };
  }, [stmtStartDate, stmtEndDate, stmtAnchorMonth]);

  const statementPeriodLabel = useMemo(() => {
    if (stmtMode === 'custom_range') {
      if (normalizedRange.start === normalizedRange.end) {
        return formatMonthLabel(normalizedRange.start);
      }
      return `${formatMonthLabel(normalizedRange.start)} – ${formatMonthLabel(normalizedRange.end)}`;
    }
    if (stmtMode === 'date_range') {
      if (normalizedDateRange.start === normalizedDateRange.end) {
        return formatDateTR(normalizedDateRange.start);
      }
      return `${formatDateTR(normalizedDateRange.start)} – ${formatDateTR(normalizedDateRange.end)}`;
    }
    return getPeriodSubtitle(stmtMode, stmtAnchorMonth);
  }, [stmtMode, stmtAnchorMonth, normalizedRange, normalizedDateRange]);

  const statementData = useMemo(() => {
    if (!statementPerson) {
      return {
        openingBalance: 0,
        expenseRows: [] as PersonStatementExpenseRow[],
        filteredCollections: [] as typeof collections,
        personPaymentRows: [] as PersonStatementExpenseRow[],
        periodSpent: 0,
        periodCollected: 0,
        periodPaidToPerson: 0,
        incomingCount: 0,
        outgoingCount: 0,
        periodRemaining: 0,
        totalRemaining: 0,
      };
    }

    const openingBal = Number(statementPerson.openingBalance) || 0;
    const personExpenses = expenses.filter((e) => e.personId === statementPerson.id);
    const personCollections = collections.filter((c) => c.personId === statementPerson.id);

    const matchesStatementMonth = (monthKey: string) => {
      if (stmtMode === 'custom_range') {
        return monthKey >= normalizedRange.start && monthKey <= normalizedRange.end;
      }
      if (stmtMode === 'date_range') return true;
      return isMonthInPeriod(monthKey, stmtMode, stmtAnchorMonth);
    };

    const resolvePaymentLabel = (exp: (typeof expenses)[number]) => {
      if (exp.paymentMethod === 'cash') {
        const acc = exp.accountId ? accountMap.get(exp.accountId) : undefined;
        return acc ? `Nakit · ${acc.name}` : 'Nakit';
      }
      if (exp.paymentMethod === 'person') {
        return 'Kişiler';
      }
      const card = exp.cardId ? cardMap.get(exp.cardId) : undefined;
      return card ? card.cardLabel : 'Kredi Kartı';
    };

    const expenseRows: PersonStatementExpenseRow[] = [];
    for (const exp of personExpenses) {
      if (stmtMode === 'all_time' || stmtMode === 'date_range') {
        if (
          stmtMode === 'date_range' &&
          (exp.date < normalizedDateRange.start || exp.date > normalizedDateRange.end)
        ) {
          continue;
        }
        const effectiveTotal = getSignedExpenseAmount(exp);
        expenseRows.push({
          id: exp.id,
          date: exp.date,
          dueMonth: exp.dueMonth,
          description: exp.description,
          category: exp.category,
          paymentLabel: resolvePaymentLabel(exp),
          installmentLabel:
            exp.installmentCount > 1
              ? `${exp.installmentCount} ${exp.entryType === 'refund' ? 'dönem iade' : 'taksit'}`
              : exp.entryType === 'refund'
              ? 'İade'
              : 'Peşin',
          amount: effectiveTotal,
        });
      } else {
        const slices = getExpenseInstallmentSlices(exp);
        for (const sl of slices) {
          if (!matchesStatementMonth(sl.dueMonth)) continue;
          expenseRows.push({
            id: `${exp.id}-slice-${sl.sliceIndex}`,
            date: exp.date,
            dueMonth: sl.dueMonth,
            description: exp.description,
            category: exp.category,
            paymentLabel: resolvePaymentLabel(exp),
            installmentLabel:
              sl.totalSlices > 1
                ? `${sl.sliceIndex}/${sl.totalSlices} ${exp.entryType === 'refund' ? 'iade' : 'taksit'}`
                : exp.entryType === 'refund'
                ? 'İade'
                : 'Peşin',
            amount: sl.amount,
          });
        }
      }
    }

    expenseRows.sort((a, b) => b.date.localeCompare(a.date));

    const filteredCollections = personCollections
      .filter((c) => {
        if (stmtMode === 'date_range') {
          return c.date >= normalizedDateRange.start && c.date <= normalizedDateRange.end;
        }
        return matchesStatementMonth(c.periodMonth || c.date.slice(0, 7));
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const personPaidExpenses = expenses.filter(
      (e) => e.paymentMethod === 'person' && (e.payerPersonId || '') === statementPerson.id,
    );
    const personPaymentRows: PersonStatementExpenseRow[] = [];
    for (const exp of personPaidExpenses) {
      if (stmtMode === 'all_time' || stmtMode === 'date_range') {
        if (
          stmtMode === 'date_range' &&
          (exp.date < normalizedDateRange.start || exp.date > normalizedDateRange.end)
        ) {
          continue;
        }
        const effectiveTotal = getSignedExpenseAmount(exp);
        personPaymentRows.push({
          id: `payer-${exp.id}`,
          date: exp.date,
          dueMonth: exp.dueMonth,
          description: exp.description,
          category: exp.category,
          paymentLabel: `Kişiler · ${statementPerson.name}`,
          installmentLabel:
            exp.installmentCount > 1
              ? `${exp.installmentCount} ${exp.entryType === 'refund' ? 'dönem iade' : 'taksit'}`
              : exp.entryType === 'refund'
              ? 'İade'
              : 'Kişi Ödemesi',
          amount: effectiveTotal,
        });
      } else {
        const slices = getExpenseInstallmentSlices(exp);
        for (const sl of slices) {
          if (!matchesStatementMonth(sl.dueMonth)) continue;
          personPaymentRows.push({
            id: `payer-${exp.id}-slice-${sl.sliceIndex}`,
            date: exp.date,
            dueMonth: sl.dueMonth,
            description: exp.description,
            category: exp.category,
            paymentLabel: `Kişiler · ${statementPerson.name}`,
            installmentLabel:
              sl.totalSlices > 1
                ? `${sl.sliceIndex}/${sl.totalSlices} Kişi Ödemesi`
                : 'Kişi Ödemesi',
            amount: sl.amount,
          });
        }
      }
    }
    personPaymentRows.sort((a, b) => b.date.localeCompare(a.date));

    const incomingFiltered = filteredCollections.filter(
      (c) => (c.direction ?? 'collection') === 'collection',
    );
    const outgoingFiltered = filteredCollections.filter((c) => c.direction === 'payment');

    const periodSpent = Number(expenseRows.reduce((s, r) => s + r.amount, 0).toFixed(2));
    const periodCollectedRaw = Number(incomingFiltered.reduce((s, c) => s + c.amount, 0).toFixed(2));
    const periodPaidToPerson = Number(outgoingFiltered.reduce((s, c) => s + c.amount, 0).toFixed(2));
    const periodPaidByPerson = Number(personPaymentRows.reduce((s, r) => s + r.amount, 0).toFixed(2));
    const periodCollected = Number((periodCollectedRaw + periodPaidByPerson).toFixed(2));
    const periodRemaining = Number((periodSpent + periodPaidToPerson - periodCollected).toFixed(2));

    const totalSpent = personExpenses.reduce(
      (sum, e) => sum + getSignedExpenseAmount(e),
      0,
    );
    const totalCollected = personCollections
      .filter((c) => (c.direction ?? 'collection') === 'collection')
      .reduce((sum, c) => sum + c.amount, 0);
    const totalPaidToPerson = personCollections
      .filter((c) => c.direction === 'payment')
      .reduce((sum, c) => sum + c.amount, 0);
    const totalPaidByPerson = personPaidExpenses.reduce(
      (sum, e) => sum + getSignedExpenseAmount(e),
      0,
    );
    const totalRemaining = Number(
      (
        openingBal +
        totalSpent +
        totalPaidToPerson -
        totalCollected -
        totalPaidByPerson
      ).toFixed(2),
    );

    return {
      openingBalance: Number(openingBal.toFixed(2)),
      expenseRows,
      filteredCollections,
      personPaymentRows,
      periodSpent,
      periodCollected,
      periodPaidToPerson,
      incomingCount: incomingFiltered.length,
      outgoingCount: outgoingFiltered.length,
      periodRemaining,
      totalRemaining,
    };
  }, [
    statementPerson,
    expenses,
    collections,
    stmtMode,
    stmtAnchorMonth,
    normalizedRange,
    normalizedDateRange,
    accountMap,
    cardMap,
  ]);

  const handleSaveCollectionEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statementPerson) return;
    const amt = Number(colAmount);
    if (!amt || amt <= 0) return;
    setSubmitting(true);
    try {
      const targetPeriod = colPeriodMonth || colDate.slice(0, 7);
      const defaultNote = colDirection === 'payment' ? 'Kişiye Ödeme' : 'Tahsilat';
      await saveCollection(
        {
          personId: statementPerson.id,
          direction: colDirection,
          amount: amt,
          date: colDate,
          periodMonth: targetPeriod,
          accountId: colAccountId,
          note: colNote.trim() || defaultNote,
        },
        editingCollection?.id,
      );
      setEditingCollection(null);
      setColAmount('');
      setColNote('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEditCollection = (entry: CollectionEntry) => {
    setEditingCollection(entry);
    setColDirection(entry.direction === 'payment' ? 'payment' : 'collection');
    setColAmount(String(entry.amount));
    setColDate(entry.date);
    setColPeriodMonth(entry.periodMonth || entry.date.slice(0, 7));
    setColPeriodTouched(true);
    setColAccountId(entry.accountId || '');
    setColNote(entry.note || '');
    setTimeout(() => {
      collectionFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 0);
  };

  const handleCancelEditCollection = () => {
    setEditingCollection(null);
    const today = getTodayDateStr();
    setColDate(today);
    setColPeriodMonth(stmtMode === 'all_time' ? today.slice(0, 7) : stmtAnchorMonth);
    setColPeriodTouched(false);
    setColAccountId('');
    setColAmount('');
    setColNote('');
  };

  const handleExportPdf = async () => {
    if (!statementPerson) return;
    setExportingPdf(true);
    try {
      await exportPersonStatementPdf({
        person: statementPerson,
        preset: stmtMode === 'custom_range' || stmtMode === 'date_range' ? 'this_month' : stmtMode,
        anchorMonth: stmtAnchorMonth,
        periodLabelOverride: statementPeriodLabel,
        openingBalance: statementData.openingBalance,
        expenseRows: statementData.expenseRows,
        collections: statementData.filteredCollections,
        personPayments: statementData.personPaymentRows,
        accounts,
        cards: creditCards,
        summary: {
          periodSpent: statementData.periodSpent,
          periodCollected: statementData.periodCollected,
          periodRemaining: statementData.periodRemaining,
          totalRemaining: statementData.totalRemaining,
        },
      });
      pushToast('Kişi ekstresi PDF olarak indirildi.');
    } catch {
      pushToast('PDF oluşturulurken bir hata oluştu.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = () => {
    if (!statementPerson) return;
    try {
      exportPersonStatementExcel({
        person: statementPerson,
        periodLabel: statementPeriodLabel,
        includeOpeningRow: stmtMode === 'all_time',
        openingBalance: statementData.openingBalance,
        expenseRows: statementData.expenseRows,
        collections: statementData.filteredCollections,
        personPayments: statementData.personPaymentRows,
        accounts,
        summary: {
          periodSpent: statementData.periodSpent,
          periodCollected: statementData.periodCollected,
          periodRemaining: statementData.periodRemaining,
          totalRemaining: statementData.totalRemaining,
        },
      });
      pushToast('Kişi ekstresi Excel olarak indirildi.');
    } catch {
      pushToast('Excel oluşturulurken bir hata oluştu.', 'error');
    }
  };

  const isPeriodFiltered = periodPreset !== 'all_time';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Kişiler
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Harcamaları, tahsilatları ve dönem bazlı bakiyeleri takip edin
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Kişi Ekle
        </button>
      </div>

      <PeriodSelector
        preset={periodPreset}
        onPresetChange={setPeriodPreset}
        anchorMonth={anchorMonth}
        onAnchorMonthChange={setAnchorMonth}
      />

      {people.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-500">
            <Users className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
            Henüz kişi eklenmedi
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Başkaları adına yaptığınız harcamaları ve geri tahsilatları takip etmek için kişi ekleyin.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
          >
            <Plus className="h-4 w-4" />
            İlk Kişiyi Ekle
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {people.map((person) => {
            const m = personMetricsMap[person.id];
            const initial = person.name.trim().charAt(0).toLocaleUpperCase('tr-TR') || 'K';
            const displaySpent = isPeriodFiltered ? m?.periodSpent || 0 : m?.totalSpent || 0;
            const displayCollected = isPeriodFiltered ? m?.periodCollected || 0 : m?.totalCollected || 0;
            const displayPaidToPerson = isPeriodFiltered
              ? m?.periodPaidToPerson || 0
              : m?.totalPaidToPerson || 0;
            const displayPaidByPerson = isPeriodFiltered
              ? m?.periodPaidByPerson || 0
              : m?.totalPaidByPerson || 0;
            const displayCredit = Number((displayCollected + displayPaidByPerson).toFixed(2));
            const displayCount = isPeriodFiltered
              ? m?.periodTransactionCount || 0
              : m?.transactionCount || 0;
            const netRemaining = m?.remainingReceivable || 0;

            return (
              <div
                key={person.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0c1322] p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                        AVATAR_STYLES[person.avatarColor]
                      }`}
                    >
                      {initial}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {person.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {person.relation || '—'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num truncate">
                        Açılış bakiyesi {formatTRY(person.openingBalance || 0)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {netRemaining < 0 ? 'Genel Borcum' : netRemaining > 0 ? 'Genel Alacak' : 'Genel Bakiye'}
                    </div>
                    <div
                      className={`text-xs font-bold font-mono-num ${
                        netRemaining > 0
                          ? 'text-amber-500'
                          : netRemaining < 0
                          ? 'text-rose-500'
                          : 'text-emerald-500'
                      }`}
                    >
                      {formatTRY(netRemaining)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-50 dark:bg-[#11192b] px-3.5 py-2.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isPeriodFiltered ? 'Dönem Harcama' : 'Toplam Harcama'}
                    </div>
                    <div className="mt-1 text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                      {formatTRY(displaySpent)}
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                      {displayCount} işlem
                      {displayPaidToPerson > 0 ? ` · Ödenen ${formatTRY(displayPaidToPerson)}` : ''}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-[#11192b] px-3.5 py-2.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isPeriodFiltered ? 'Dönem Tahsilat' : 'Toplam Tahsilat'}
                    </div>
                    <div className="mt-1 text-sm font-bold font-mono-num text-emerald-500">
                      {formatTRY(displayCredit)}
                    </div>
                    {displayPaidByPerson !== 0 && (
                      <div className="mt-0.5 text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                        Kişi ödemesi: {formatTRY(displayPaidByPerson)}
                      </div>
                    )}
                    {isPeriodFiltered && (
                      <div
                        className={`mt-0.5 text-[11px] font-mono-num ${
                          (m?.periodRemaining || 0) > 0
                            ? 'text-amber-500'
                            : (m?.periodRemaining || 0) < 0
                            ? 'text-rose-500'
                            : 'text-emerald-500'
                        }`}
                      >
                        {(m?.periodRemaining || 0) < 0 ? 'Dönem Borcum: ' : 'Dönem Kalan: '}
                        {formatTRY(m?.periodRemaining || 0)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openStatementModal(person)}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors"
                  >
                    <FileText className="h-4 w-4" />
                    Ekstre
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(person)}
                    aria-label="Kişiyi düzenle"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(person)}
                    aria-label="Kişiyi sil"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/8 text-rose-500 hover:bg-rose-500/15 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Person Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editingPerson ? 'Kişiyi Düzenle' : 'Yeni Kişi Ekle'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSavePerson} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Ad Soyad
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Örn: AHMET YILMAZ"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Yakınlık / Rol (Opsiyonel)
                </label>
                <input
                  type="text"
                  value={relation}
                  onChange={(e) => setRelation(e.target.value)}
                  placeholder="Örn: MÜŞTERİ, PATRON, ARKADAŞ"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Açılış Bakiyesi (TL)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#11192b] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Önceki dönemlerden devreden alacak (+) veya fazla tahsilat / borç (-) tutarı.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Avatar Rengi
                </label>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setAvatarColor(c.value)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                        avatarColor === c.value
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span className={`h-3 w-3 rounded-full ${c.dot}`} />
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-emerald-500 hover:bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition-colors"
                >
                  {submitting ? 'Kaydediliyor...' : editingPerson ? 'Güncelle' : 'Kişi Ekle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Statement & Collections Modal */}
      {statementPerson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1322] shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {statementPerson.name} — Ekstre
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {statementPerson.relation || 'Kişi bazlı dönemlik harcama ve tahsilat özeti'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(statementPerson)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#11192b] hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Açılış Bakiyesi
                </button>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 px-3.5 py-2 text-xs font-semibold text-sky-600 dark:text-sky-400 transition-colors"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Excel İndir
                </button>
                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={exportingPdf}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 transition-colors disabled:opacity-50"
                >
                  <FileDown className="h-4 w-4" />
                  {exportingPdf ? 'Hazırlanıyor...' : 'PDF İndir'}
                </button>
                <button
                  type="button"
                  onClick={() => setStatementPersonId(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Statement Period Selector (with custom range support) */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#11192b] px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
                  <select
                    value={stmtMode}
                    onChange={(e) => {
                      const nextMode = e.target.value as StatementPeriodMode;
                      setStmtMode(nextMode);
                      if (!colPeriodTouched && nextMode !== 'all_time') {
                        setColPeriodMonth(
                          nextMode === 'custom_range'
                            ? stmtEndMonth
                            : nextMode === 'date_range'
                              ? stmtEndDate.slice(0, 7)
                              : stmtAnchorMonth,
                        );
                      }
                    }}
                    aria-label="Ekstre dönem filtresi"
                    className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0c1322] px-3 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  >
                    {STATEMENT_PERIOD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {stmtMode === 'custom_range' ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Başlangıç:</span>
                      <input
                        type="month"
                        value={stmtStartMonth}
                        onChange={(e) => {
                          if (e.target.value) setStmtStartMonth(e.target.value);
                        }}
                        aria-label="Başlangıç dönemi"
                        className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0c1322] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 dark:[color-scheme:dark]"
                      />
                    </div>
                    <span className="text-slate-400 text-xs">–</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Bitiş:</span>
                      <input
                        type="month"
                        value={stmtEndMonth}
                        onChange={(e) => {
                          if (e.target.value) {
                            setStmtEndMonth(e.target.value);
                            if (!colPeriodTouched) setColPeriodMonth(e.target.value);
                          }
                        }}
                        aria-label="Bitiş dönemi"
                        className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0c1322] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 dark:[color-scheme:dark]"
                      />
                    </div>
                  </div>
                ) : stmtMode === 'date_range' ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Başlangıç:</span>
                      <input
                        type="date"
                        value={stmtStartDate}
                        onChange={(e) => {
                          if (e.target.value) setStmtStartDate(e.target.value);
                        }}
                        aria-label="Başlangıç tarihi"
                        className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0c1322] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 dark:[color-scheme:dark]"
                      />
                    </div>
                    <span className="text-slate-400 text-xs">–</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Bitiş:</span>
                      <input
                        type="date"
                        value={stmtEndDate}
                        onChange={(e) => {
                          if (e.target.value) {
                            setStmtEndDate(e.target.value);
                            if (!colPeriodTouched) setColPeriodMonth(e.target.value.slice(0, 7));
                          }
                        }}
                        aria-label="Bitiş tarihi"
                        className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0c1322] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 dark:[color-scheme:dark]"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const delta = stmtMode === 'this_year' ? -12 : -1;
                        const nextMonth = addMonths(stmtAnchorMonth, delta);
                        setStmtAnchorMonth(nextMonth);
                        if (!colPeriodTouched) setColPeriodMonth(nextMonth);
                      }}
                      disabled={stmtMode === 'all_time'}
                      aria-label="Önceki dönem"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0c1322] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>

                    <span className="min-w-[120px] text-center text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {statementPeriodLabel}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        const delta = stmtMode === 'this_year' ? 12 : 1;
                        const nextMonth = addMonths(stmtAnchorMonth, delta);
                        setStmtAnchorMonth(nextMonth);
                        if (!colPeriodTouched) setColPeriodMonth(nextMonth);
                      }}
                      disabled={stmtMode === 'all_time'}
                      aria-label="Sonraki dönem"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0c1322] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Summary KPIs */}
              <div
                className={`grid gap-3 ${
                  stmtMode === 'all_time' ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
                }`}
              >
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-3.5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {stmtMode === 'all_time' ? 'Toplam Harcama' : 'Dönem Harcama'}
                  </div>
                  <div className="mt-1 text-base font-bold font-mono-num text-slate-900 dark:text-slate-100">
                    {formatTRY(statementData.periodSpent)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400 font-mono-num">
                    {statementData.periodPaidToPerson > 0
                      ? `+ ${formatTRY(statementData.periodPaidToPerson)} kişiye ödeme`
                      : statementPeriodLabel}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-3.5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {stmtMode === 'all_time' ? 'Tahsil Edilen' : 'Dönem Tahsilat'}
                  </div>
                  <div className="mt-1 text-base font-bold font-mono-num text-emerald-500">
                    {formatTRY(statementData.periodCollected)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {statementData.incomingCount} tahsilat
                    {statementData.outgoingCount > 0
                      ? ` · ${statementData.outgoingCount} ödeme`
                      : ''}
                    {statementData.personPaymentRows.length > 0
                      ? ` · ${statementData.personPaymentRows.length} kişi ödemesi`
                      : ''}
                  </div>
                </div>

                {stmtMode !== 'all_time' && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-3.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {statementData.periodRemaining < 0 ? 'Dönem Borcum' : 'Dönem Kalan'}
                    </div>
                    <div
                      className={`mt-1 text-base font-bold font-mono-num ${
                        statementData.periodRemaining > 0
                          ? 'text-amber-500'
                          : statementData.periodRemaining < 0
                          ? 'text-rose-500'
                          : 'text-emerald-500'
                      }`}
                    >
                      {formatTRY(statementData.periodRemaining)}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      Harcama + Ödeme - Tahsilat
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-3.5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {statementData.totalRemaining < 0
                      ? 'Genel Borcum'
                      : statementData.totalRemaining > 0
                      ? 'Genel Kalan Alacak'
                      : 'Genel Bakiye'}
                  </div>
                  <div
                    className={`mt-1 text-base font-bold font-mono-num ${
                      statementData.totalRemaining > 0
                        ? 'text-amber-500'
                        : statementData.totalRemaining < 0
                        ? 'text-rose-500'
                        : 'text-emerald-500'
                    }`}
                  >
                    {formatTRY(statementData.totalRemaining)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400 font-mono-num">
                    {statementData.openingBalance !== 0
                      ? `Açılış ${formatTRY(statementData.openingBalance)} dahil`
                      : 'Tüm zamanlar net'}
                  </div>
                </div>
              </div>

              {statementData.openingBalance !== 0 && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#11192b]/70 px-4 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Açılış / Devir Bakiyesi
                    </span>
                    <span className="ml-2 text-slate-500 dark:text-slate-400">
                      Genel bakiye hesabına otomatik dahil edilir
                    </span>
                  </div>
                  <span
                    className={`font-bold font-mono-num shrink-0 ${
                      statementData.openingBalance > 0
                        ? 'text-amber-500'
                        : statementData.openingBalance < 0
                        ? 'text-rose-500'
                        : 'text-emerald-500'
                    }`}
                  >
                    {formatTRY(statementData.openingBalance)}
                  </span>
                </div>
              )}

              {/* Add / Edit Collection or Payment Form */}
              <form
                ref={collectionFormRef}
                onSubmit={handleSaveCollectionEntry}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11192b] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {editingCollection
                      ? colDirection === 'payment'
                        ? 'Kişi Ödemesini Düzenle'
                        : 'Tahsilatı Düzenle'
                      : 'Tahsilat / Kişiye Ödeme Ekle'}
                  </div>
                  <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] p-0.5">
                    <button
                      type="button"
                      onClick={() => setColDirection('collection')}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        colDirection === 'collection'
                          ? 'bg-emerald-500 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Tahsilat (Gelen)
                    </button>
                    <button
                      type="button"
                      onClick={() => setColDirection('payment')}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        colDirection === 'payment'
                          ? 'bg-rose-500 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Ödeme (Giden)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Tutar (TL)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={colAmount}
                      onChange={(e) => setColAmount(e.target.value)}
                      placeholder="Örn: 1500"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      {colDirection === 'payment' ? 'Ödeme Tarihi' : 'Tahsilat Tarihi'}
                    </label>
                    <input
                      type="date"
                      required
                      value={colDate}
                      onChange={(e) => {
                        const nextDate = e.target.value;
                        setColDate(nextDate);
                        if (!colPeriodTouched && /^\d{4}-\d{2}/.test(nextDate)) {
                          setColPeriodMonth(nextDate.slice(0, 7));
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      İlgili Dönem
                    </label>
                    <select
                      value={colPeriodMonth}
                      onChange={(e) => {
                        setColPeriodMonth(e.target.value);
                        setColPeriodTouched(true);
                      }}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      {collectionMonthOptions.map((mKey) => (
                        <option key={mKey} value={mKey}>
                          {formatMonthLabel(mKey)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      {colDirection === 'payment' ? 'Ödenen Hesap (Çıkış)' : 'Aktarılacak Hesap (Giriş)'}
                    </label>
                    <select
                      value={colAccountId}
                      onChange={(e) => setColAccountId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">
                        {colDirection === 'payment'
                          ? 'Hesaptan düşme (Sadece kaydet)'
                          : 'Hesaba aktarma (Sadece kaydet)'}
                      </option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.type === 'cash' ? 'Kasa' : 'Banka'})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Açıklama (Opsiyonel)
                    </label>
                    <input
                      type="text"
                      value={colNote}
                      onChange={(e) => setColNote(e.target.value)}
                      placeholder={
                        colDirection === 'payment'
                          ? 'Örn: Borç kapama havalesi'
                          : 'Örn: Kasım dönemi havale'
                      }
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c1322] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {colDirection === 'payment'
                      ? 'Kişiye yapılan ödeme borcunuzu kapatır ve seçili hesaptan düşer.'
                      : 'Kişiden alınan tahsilat alacağınızı azaltır ve seçili hesaba eklenir.'}
                  </span>
                  <div className="flex items-center gap-2 ml-auto">
                    {editingCollection && (
                      <button
                        type="button"
                        onClick={handleCancelEditCollection}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        İptal
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={submitting}
                      className={`rounded-xl px-4 py-2 text-xs font-semibold text-white transition-colors ${
                        colDirection === 'payment'
                          ? 'bg-rose-500 hover:bg-rose-600'
                          : 'bg-emerald-500 hover:bg-emerald-600'
                      }`}
                    >
                      {submitting
                        ? 'Kaydediliyor...'
                        : editingCollection
                        ? colDirection === 'payment'
                          ? 'Ödemeyi Güncelle'
                          : 'Tahsilatı Güncelle'
                        : colDirection === 'payment'
                        ? 'Ödeme Kaydet'
                        : 'Tahsilat Kaydet'}
                    </button>
                  </div>
                </div>
              </form>

              {/* Collections, Outgoing Payments & Person-Paid Expenses */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Tahsilatlar &amp; Ödemeler (
                  {statementData.filteredCollections.length + statementData.personPaymentRows.length})
                </h3>
                {statementData.filteredCollections.length === 0 &&
                statementData.personPaymentRows.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-3 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                    Bu dönem için tahsilat veya ödeme kaydı bulunmuyor.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {statementData.filteredCollections.map((c) => {
                      const isPayment = c.direction === 'payment';
                      const isEditing = editingCollection?.id === c.id;
                      const colPeriod = c.periodMonth || c.date.slice(0, 7);
                      const acc = c.accountId ? accountMap.get(c.accountId) : undefined;
                      return (
                        <div
                          key={c.id}
                          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors ${
                            isPayment
                              ? 'border-rose-500/20 bg-rose-500/5'
                              : 'border-emerald-500/20 bg-emerald-500/5'
                          } ${isEditing ? 'ring-2 ring-emerald-500/40' : ''}`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {c.note || (isPayment ? 'Kişiye Ödeme' : 'Tahsilat')}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              <span
                                className={
                                  isPayment
                                    ? 'font-medium text-rose-500'
                                    : 'font-medium text-emerald-500'
                                }
                              >
                                {isPayment ? 'Kişiye Ödeme (Giden)' : 'Tahsilat (Gelen)'}
                              </span>{' '}
                              · Tarih: {formatDateTR(c.date)} · Dönem: {formatMonthLabel(colPeriod)}
                              {acc ? ` · ${acc.name}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span
                              className={`font-bold font-mono-num ${
                                isPayment ? 'text-rose-500' : 'text-emerald-500'
                              }`}
                            >
                              {isPayment ? `-${formatTRY(c.amount)}` : `+${formatTRY(c.amount)}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleStartEditCollection(c)}
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 hover:text-emerald-500 transition-colors"
                              aria-label={isPayment ? 'Ödemeyi düzenle' : 'Tahsilatı düzenle'}
                              title="Düzenle"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (editingCollection?.id === c.id) {
                                  handleCancelEditCollection();
                                }
                                await deleteCollection(c.id);
                              }}
                              className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 transition-colors"
                              aria-label={isPayment ? 'Ödemeyi sil' : 'Tahsilatı sil'}
                              title="Sil"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {statementData.personPaymentRows.map((pp) => (
                      <div
                        key={pp.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-2.5 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            Kişi Ödemesi · {pp.description}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {formatDateTR(pp.date)} · {pp.category} · {pp.installmentLabel} · Dönem:{' '}
                            {formatMonthLabel(pp.dueMonth)}
                          </div>
                        </div>
                        <span className="font-bold font-mono-num text-emerald-500 shrink-0">
                          {pp.amount >= 0 ? `+${formatTRY(pp.amount)}` : formatTRY(pp.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Expenses */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Kişi Harcamaları ({statementData.expenseRows.length})
                </h3>
                {statementData.expenseRows.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                    Seçilen dönem için bu kişi adına kayıtlı harcama bulunmuyor.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {statementData.expenseRows.map((row) => {
                      const isRefundRow = row.amount < 0;
                      return (
                        <div
                          key={row.id}
                          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
                            isRefundRow
                              ? 'border-emerald-500/20 bg-emerald-500/5'
                              : 'border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {row.description}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {formatDateTR(row.date)} · {row.category} · {row.paymentLabel} ·{' '}
                              {row.installmentLabel} · Dönem: {formatMonthLabel(row.dueMonth)}
                            </div>
                          </div>
                          <span
                            className={`font-semibold font-mono-num shrink-0 ${
                              isRefundRow ? 'text-emerald-500' : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {formatTRY(row.amount)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Kişiyi Sil"
        description={`${deleteTarget?.name} kaydını silmek istediğinizden emin misiniz?`}
        confirmLabel="Sil"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await deletePerson(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
