'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { addDays, addMonths, endOfMonth, format, isSameMonth, parseISO, startOfMonth, startOfWeek } from 'date-fns';
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock3, FileSpreadsheet, Plus, UsersRound, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import Navbar from '@/components/Navbar';
import CaseFormModal from '@/components/CaseFormModal';
import CaseDetailModal from '@/components/CaseDetailModal';
import { appointmentStatusName, fetchCases, caseDisplayName, caseServiceTypeName, studentName } from '@/lib/cases';
import { useCurrentDateKey, useSessionCaretaker } from '@/lib/session';
import { useLanguage } from '@/lib/language';
import type { itpc_takecare_cases } from '@/types/database';

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const appointmentStatusIndicatorColors = {
  scheduled: '#b5673d',
  attended: '#4d8053',
  no_show: '#b34d4d',
  rescheduled: '#345d94',
} as const;

function caseCreatorName(caseItem: itpc_takecare_cases, fallback: string): string {
  return caseItem.created_by_name ||
    caseItem.caretakers?.find((caretaker) => caretaker.id === caseItem.created_by)?.name ||
    fallback;
}

export default function Home() {
  const router = useRouter();
  const user = useSessionCaretaker();
  const { language, t } = useLanguage();
  const todayKey = useCurrentDateKey();
  const [cases, setCases] = useState<itpc_takecare_cases[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [monthOverride, setMonthOverride] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [selectedCase, setSelectedCase] = useState<itpc_takecare_cases | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [exporting, setExporting] = useState(false);
  const monthKey = monthOverride ?? todayKey.slice(0, 7);
  const month = parseISO(`${monthKey}-01`);

  const loadCases = useCallback(async () => {
    try {
      const result = await fetchCases();
      setError('');
      setCases(result);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t('โหลดเคสไม่สำเร็จ'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (user === undefined) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    void Promise.resolve().then(loadCases);
  }, [loadCases, router, user]);

  const visibleCases = useMemo(() => {
    if (!user) return [];
    if (user.role === 'admin' && showAll) return cases;
    return cases.filter((item) => item.caretakers?.some((caretaker) => caretaker.id === user.id));
  }, [cases, showAll, user]);

  const monthCases = useMemo(
    () => visibleCases.filter((item) => format(new Date(item.scheduled_at), 'yyyy-MM') === monthKey),
    [monthKey, visibleCases],
  );
  const selectedDateCases = useMemo(
    () => selectedDate
      ? visibleCases
        .filter((item) => dayKey(new Date(item.scheduled_at)) === dayKey(selectedDate))
        .sort((first, second) => first.scheduled_at.localeCompare(second.scheduled_at))
      : [],
    [selectedDate, visibleCases],
  );
  const creatorColors = useMemo(() => {
    const firstCaseByCreator = new Map<string, string>();
    for (const item of cases) {
      if (!item.created_by) continue;
      const currentFirstCase = firstCaseByCreator.get(item.created_by);
      if (!currentFirstCase || item.created_at < currentFirstCase) {
        firstCaseByCreator.set(item.created_by, item.created_at);
      }
    }

    const creators = [...firstCaseByCreator.entries()]
      .sort(([firstId, firstDate], [secondId, secondDate]) => firstDate.localeCompare(secondDate) || firstId.localeCompare(secondId));
    return new Map(creators.map(([id], index) => [
      id,
      `hsl(${((index * 137.508) % 360).toFixed(2)} 72% 76%)`,
    ]));
  }, [cases]);
  const monthCreatorLegend = useMemo(() => {
    const creators = new Map<string, { name: string; color: string }>();
    for (const item of monthCases) {
      if (!item.created_by || creators.has(item.created_by)) continue;
      const name = item.created_by_name || item.caretakers?.find((caretaker) => caretaker.id === item.created_by)?.name;
      if (!name) continue;
      creators.set(item.created_by, {
        name,
        color: creatorColors.get(item.created_by) ?? '#6b7280',
      });
    }
    return [...creators.entries()]
      .map(([id, creator]) => ({ id, ...creator }))
      .sort((first, second) => first.name.localeCompare(second.name));
  }, [creatorColors, monthCases]);

  function exportCalendarExcel() {
    setExporting(true);
    setError('');
    try {
      const workbook = XLSX.utils.book_new();
      const createdAt = format(new Date(), 'dd/MM/yyyy HH:mm');
      const summary = XLSX.utils.aoa_to_sheet([
        [t('ปฏิทินเคส ITPC Care')],
        [t('เดือนที่แสดง'), new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', { month: 'long', year: 'numeric' }).format(month)],
        [t('ผู้ส่งออก'), user?.name ?? '-'],
        [t('ขอบเขตข้อมูล'), t(showAll && user?.role === 'admin' ? 'เคสทั้งหมดที่มีสิทธิ์เข้าถึง' : 'เคสที่ผู้ดูแลรับผิดชอบ')],
        [t('จำนวนเคสในเดือน'), monthCases.length],
        [t('นัดหมายแล้ว'), monthCases.filter((item) => item.appointment_status === 'scheduled' || item.appointment_status === 'rescheduled').length],
        [t('มาตามนัด'), monthCases.filter((item) => item.appointment_status === 'attended').length],
        [t('ไม่มาตามนัด'), monthCases.filter((item) => item.appointment_status === 'no_show').length],
        [t('จัดทำเมื่อ'), createdAt],
      ]);
      const caseRows = monthCases.map((item) => ({
        [t('วันนัดหมาย')]: format(new Date(item.scheduled_at), 'dd/MM/yyyy'),
        [t('เวลา')]: format(new Date(item.scheduled_at), 'HH:mm'),
        [t('แบบฟอร์มบริการ')]: t(caseDisplayName(item)),
        [t('สถานะนัดหมาย')]: t(appointmentStatusName(item.appointment_status)),
        [t('สถานะเคส')]: t(item.status === 'done' ? 'เสร็จสิ้น' : 'ยังไม่เสร็จสิ้น'),
        [t('รายละเอียด')]: item.details || '',
        [t('นักเรียน')]: item.students?.map((student) => `${student.first_name_th ?? ''} ${student.last_name_th ?? ''}`.trim() || t('ไม่ระบุชื่อ')).join(', ') || '-',
        [t('รหัสนักเรียน')]: item.students?.map((student) => student.student_id || '-').join(', ') || '-',
        [t('ชั้น / ห้อง')]: item.students?.map((student) => `${student.grade ?? '-'} / ${student.room ?? '-'}`).join(', ') || '-',
        [t('ผู้ดูแล')]: item.caretakers?.map((caretaker) => caretaker.name).join(', ') || '-',
        [t('ผู้สร้าง')]: item.created_by_name || item.caretakers?.find((caretaker) => caretaker.id === item.created_by)?.name || '-',
        [t('สร้างเมื่อ')]: format(new Date(item.created_at), 'dd/MM/yyyy HH:mm'),
      }));
      const studentRows = monthCases.flatMap((item) => (item.students ?? []).map((student) => ({
        [t('วันนัดหมาย')]: format(new Date(item.scheduled_at), 'dd/MM/yyyy'),
        [t('เวลา')]: format(new Date(item.scheduled_at), 'HH:mm'),
        [t('แบบฟอร์มบริการ')]: t(caseDisplayName(item)),
        [t('ชื่อนักเรียน')]: [student.first_name_th, student.last_name_th].filter(Boolean).join(' ') || t('ไม่ระบุชื่อ'),
        [t('ชื่อเล่น')]: student.nickname_th || '-',
        [t('รหัสนักเรียน')]: student.student_id || '-',
        [t('ระดับชั้น')]: student.grade || '-',
        [t('ห้อง')]: student.room ?? '-',
        [t('ปีการศึกษา')]: student.academic_year,
        [t('สถานะนัดหมาย')]: t(appointmentStatusName(item.appointment_status)),
      })));

      const summarySheet = summary;
      const casesSheet = XLSX.utils.json_to_sheet(caseRows);
      const studentsSheet = XLSX.utils.json_to_sheet(studentRows);
      summarySheet['!cols'] = [{ wch: 26 }, { wch: 42 }];
      summarySheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }];
      casesSheet['!cols'] = [
        { wch: 16 }, { wch: 10 }, { wch: 25 }, { wch: 28 }, { wch: 20 }, { wch: 20 }, { wch: 44 },
        { wch: 34 }, { wch: 22 }, { wch: 16 }, { wch: 30 }, { wch: 24 }, { wch: 20 },
      ];
      studentsSheet['!cols'] = [
        { wch: 16 }, { wch: 10 }, { wch: 25 }, { wch: 28 }, { wch: 30 }, { wch: 20 },
        { wch: 18 }, { wch: 16 }, { wch: 10 }, { wch: 16 }, { wch: 18 },
      ];
      if (caseRows.length) casesSheet['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: caseRows.length, c: 12 } }) };
      if (studentRows.length) studentsSheet['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: studentRows.length, c: 10 } }) };
      XLSX.utils.book_append_sheet(workbook, summarySheet, t('สรุป'));
      XLSX.utils.book_append_sheet(workbook, casesSheet, t('รายการเคส'));
      XLSX.utils.book_append_sheet(workbook, studentsSheet, t('นักเรียน'));
      XLSX.writeFile(workbook, `itpctakecare-calendar-${monthKey}.xlsx`);
    } catch (exportError) {
      setError(`${t('ส่งออกปฏิทินไม่สำเร็จ')}: ${exportError instanceof Error ? exportError.message : t('เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ')}`);
    } finally {
      setExporting(false);
    }
  }

  const calendarDays = useMemo(() => {
    const first = startOfWeek(startOfMonth(month), { weekStartsOn: 0 });
    const last = endOfMonth(month);
    const count = Math.ceil((Math.ceil((last.getTime() - first.getTime()) / 86400000) + 1) / 7) * 7;
    return Array.from({ length: count }, (_, index) => addDays(first, index));
  }, [month]);

  if (!user) return <div className="grid min-h-screen place-items-center text-gray-500">{t('กำลังตรวจสอบการเข้าสู่ระบบ...')}</div>;

  return (
    <main className="min-h-screen bg-[#f7f6f8] transition-[padding] duration-300 ease-in-out lg:pl-[var(--sidebar-width,18rem)]">
      <Navbar />
      <section className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-5 lg:py-9">
        <div className="mb-5 flex flex-wrap items-center justify-center gap-1.5 sm:mb-6 sm:gap-2 lg:mb-9">
          <h1 className="sr-only">{t('ปฏิทินเคส')}</h1>
            <button type="button" onClick={() => setShowForm(true)} className="inline-flex items-center gap-1.5 rounded-full bg-[#e2f0d9] px-3 py-1.5 text-xs font-semibold text-[#426844] transition hover:bg-[#d6e9ca] sm:px-3.5 sm:py-2 lg:gap-2 lg:px-4 lg:py-2.5 lg:text-sm">
              <Plus size={17} className="h-3.5 w-3.5 sm:h-4 sm:w-4 lg:h-[17px] lg:w-[17px]" />{t('สร้างเคสใหม่')}
            </button>
            <button type="button" onClick={() => router.push('/students')} className="inline-flex items-center gap-1.5 rounded-full bg-[#f0eff0] px-3 py-1.5 text-xs font-semibold text-[#413c45] transition hover:bg-[#e8e6e9] sm:px-3.5 sm:py-2 lg:gap-2 lg:px-4 lg:py-2.5 lg:text-sm">
              <UsersRound size={17} className="h-3.5 w-3.5 sm:h-4 sm:w-4 lg:h-[17px] lg:w-[17px]" />{t('จัดการนักเรียน')}
            </button>
            <button type="button" onClick={exportCalendarExcel} disabled={loading || exporting} className="inline-flex items-center gap-1.5 rounded-full bg-[#f0eff0] px-3 py-1.5 text-xs font-semibold text-[#413c45] transition hover:bg-[#e8e6e9] disabled:cursor-not-allowed disabled:opacity-50 sm:px-3.5 sm:py-2 lg:gap-2 lg:px-4 lg:py-2.5 lg:text-sm">
              <FileSpreadsheet size={16} className="h-3.5 w-3.5 sm:h-4 sm:w-4 lg:h-4 lg:w-4" />{exporting ? t('กำลังส่งออก...') : t('ดาวน์โหลด Excel')}
            </button>
            {user.role === 'admin' && <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#ebe7ed] bg-white px-3 py-1.5 text-xs font-medium text-gray-600 transition hover:bg-[#faf9fb] sm:px-3.5 sm:py-2 lg:gap-2 lg:px-4 lg:py-2.5 lg:text-sm">
              <input type="checkbox" checked={showAll} onChange={(event) => setShowAll(event.target.checked)} className="h-4 w-4 accent-primary" />
              {t('แสดงเคสทั้งหมด')}
            </label>}
        </div>
        <section aria-labelledby="dashboard-summary-title" className="mb-4 sm:mb-5 lg:mb-6">
          <div className="mb-2 flex flex-wrap items-end justify-between gap-2 sm:mb-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-400 sm:text-[11px] lg:text-xs">{t('ภาพรวมการดูแลนักเรียน')}</p>
              <h2 id="dashboard-summary-title" className="mt-0.5 text-base font-bold text-[#35223f] sm:text-lg lg:mt-1 lg:text-xl">{t('สรุปสถานะเคส')}</h2>
            </div>
            <span className="text-xs text-gray-500 lg:text-sm">{visibleCases.length} {language === 'th' ? 'เคส' : 'cases'}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4 lg:gap-3">
            {[
              { label: t('นัดหมายแล้ว'), value: visibleCases.filter((item) => item.appointment_status === 'scheduled' || item.appointment_status === 'rescheduled').length, icon: Clock3, color: 'bg-[#fff1e8] text-[#b5673d]' },
              { label: t('มาตามนัด'), value: visibleCases.filter((item) => item.appointment_status === 'attended').length, icon: CheckCircle2, color: 'bg-[#eaf4e8] text-[#4d8053]' },
              { label: t('ไม่มาตามนัด'), value: visibleCases.filter((item) => item.appointment_status === 'no_show').length, icon: CalendarDays, color: 'bg-[#fff0f0] text-[#b34d4d]' },
              { label: t('เสร็จสิ้น'), value: visibleCases.filter((item) => item.status === 'done').length, icon: CheckCircle2, color: 'bg-[#f2eaf7] text-primary' },
            ].map(({ label, value, icon: Icon, color }) => (
              <div key={label} className="flex items-center gap-2 rounded-lg border border-[#eee8f1] bg-white p-2 shadow-[0_4px_14px_rgba(49,31,59,0.035)] sm:gap-2.5 sm:rounded-xl sm:p-2.5 lg:gap-3 lg:rounded-2xl lg:p-3">
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-md sm:h-8 sm:w-8 lg:h-9 lg:w-9 ${color}`}><Icon size={17} className="h-[15px] w-[15px] sm:h-4 sm:w-4 lg:h-[17px] lg:w-[17px]" /></span>
                <span className="min-w-0"><span className="block text-[10px] leading-tight font-medium text-gray-500 sm:text-[11px] lg:text-xs">{label}</span><span className="mt-0.5 block text-base leading-tight font-bold text-[#35223f] sm:text-lg lg:text-xl">{value}</span></span>
              </div>
            ))}
          </div>
        </section>
        <div className="overflow-hidden rounded-3xl border border-[#eee8f1] bg-white p-3 shadow-[0_12px_36px_rgba(49,31,59,0.055)] sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#35223f]">{t('ปฏิทินเคส')}</h2>
              <p className="mt-0.5 text-xs text-gray-500">{t('ติดตามการนัดหมายและความคืบหน้า')}</p>
            </div>
            <div className="flex items-center gap-2">
              <button aria-label={language === 'th' ? 'เดือนก่อนหน้า' : 'Previous month'} onClick={() => setMonthOverride(format(addMonths(month, -1), 'yyyy-MM'))} className="grid h-10 w-10 place-items-center rounded-xl border border-gray-100 text-gray-600 transition hover:border-[#e2d4e9] hover:bg-[#f8f4fa] hover:text-primary"><ChevronLeft size={19} /></button>
              <h2 className="min-w-36 text-center text-lg font-bold text-[#35223f]">{new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', { month: 'long', year: 'numeric' }).format(month)}</h2>
              <button aria-label={language === 'th' ? 'เดือนถัดไป' : 'Next month'} onClick={() => setMonthOverride(format(addMonths(month, 1), 'yyyy-MM'))} className="grid h-10 w-10 place-items-center rounded-xl border border-gray-100 text-gray-600 transition hover:border-[#e2d4e9] hover:bg-[#f8f4fa] hover:text-primary"><ChevronRight size={19} /></button>
            </div>
          </div>
          <div className="grid grid-cols-7 rounded-t-xl border-y border-[#eee8f1] bg-[#f7f6f8] py-3 text-center text-[length:var(--app-text-11)] font-bold text-gray-500 sm:text-sm">
            {(language === 'th' ? ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']).map((day) => <div key={day}>{day}</div>)}
          </div>
          {error && <p role="alert" className="my-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error} <button onClick={() => { setLoading(true); void loadCases(); }} className="ml-2 underline">{t('ลองอีกครั้ง')}</button></p>}
          {loading && <p className="py-2 text-center text-xs text-gray-400">{t('กำลังโหลดเคส...')}</p>}
          <div className="grid grid-cols-7">
            {calendarDays.map((date) => {
              const daysCases = visibleCases.filter((item) => dayKey(new Date(item.scheduled_at)) === dayKey(date));
              return <div key={dayKey(date)} className={`relative isolate min-h-20 border-b border-r border-[#f0edf2] p-1.5 transition-colors hover:bg-[#fcfaff] sm:min-h-28 sm:p-2 ${!isSameMonth(date, month) ? 'bg-[#f7f6f8]' : ''}`}>
                <button type="button" onClick={() => setSelectedDate(date)} aria-label={`${t('แสดงเคสวันที่')} ${format(date, 'dd/MM/yyyy')}`} className="absolute inset-0 z-0 rounded-none bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary" />
                <span aria-hidden="true" className={`pointer-events-none relative z-10 grid h-7 w-7 place-items-center rounded-full text-xs font-semibold ${dayKey(date) === todayKey ? 'bg-primary text-white shadow-sm' : isSameMonth(date, month) ? 'text-gray-700' : 'text-gray-300'}`}>{format(date, 'd')}</span>
                <div className="pointer-events-none relative z-10 mt-1.5 space-y-1">
                  {daysCases.slice(0, 3).map((item) => {
                    const creatorName = caseCreatorName(item, t('ไม่ระบุชื่อ'));
                    return <button key={item.id} onClick={() => setSelectedCase(item)} title={`${caseDisplayName(item)} · ${appointmentStatusName(item.appointment_status)} · ${t('ผู้สร้าง')}: ${creatorName} - ${(item.students ?? []).map((student) => student.first_name_th).join(', ')}`} style={{ backgroundColor: creatorColors.get(item.created_by) ?? '#e5e7eb', color: '#2b2132' }} className="pointer-events-auto block w-full truncate rounded-md px-1.5 py-1 text-left text-[length:var(--app-text-10)] leading-tight sm:text-xs">
                      <span aria-hidden="true" className="mr-1 inline-block h-1.5 w-1.5 rounded-full ring-1 ring-white" style={{ backgroundColor: appointmentStatusIndicatorColors[item.appointment_status] }} />
                      {format(new Date(item.scheduled_at), 'HH:mm')} {caseServiceTypeName(item.service_type)}
                    </button>;
                  })}
                  {daysCases.length > 3 && <p className="pl-1 text-[length:var(--app-text-10)] text-gray-500">{language === 'th' ? `อีก ${daysCases.length - 3} เคส` : `${daysCases.length - 3} more`}</p>}
                </div>
              </div>;
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-xs text-gray-500">
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: appointmentStatusIndicatorColors.scheduled }} />{t('นัดหมายแล้ว')}</span>
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: appointmentStatusIndicatorColors.attended }} />{t('มาตามนัด')}</span>
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: appointmentStatusIndicatorColors.no_show }} />{t('ไม่มาตามนัด')}</span>
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: appointmentStatusIndicatorColors.rescheduled }} />{t('เลื่อนนัด')}</span>
            <span className="ml-auto rounded-full bg-[#f7f3f9] px-3 py-1 font-semibold text-[#594563]">{visibleCases.length} {language === 'th' ? 'เคส' : 'cases'}</span>
          </div>
          {monthCreatorLegend.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 px-1 text-xs text-gray-500">
            <span className="font-semibold">{t('ผู้สร้าง')}:</span>
            {monthCreatorLegend.map((creator) => <span key={creator.id} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: creator.color }} />
              {creator.name}
            </span>)}
          </div>}
        </div>
      </section>
      {showForm && <CaseFormModal onClose={() => setShowForm(false)} onSaved={() => void loadCases()} />}
      {selectedDate && <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#211a27]/35 p-3 backdrop-blur-[2px] sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedDate(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="calendar-date-cases-title" className="max-h-[85vh] w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-gray-100 p-5">
            <div>
              <h2 id="calendar-date-cases-title" className="text-lg font-bold text-gray-800">
                {new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', { dateStyle: 'full' }).format(selectedDate)}
              </h2>
              <p className="mt-1 text-sm text-gray-500">{selectedDateCases.length} {t('เคส')}</p>
            </div>
            <button type="button" onClick={() => setSelectedDate(null)} aria-label={t('ปิด')} className="rounded-full p-2 text-gray-500 transition hover:bg-gray-100"><X size={20} /></button>
          </div>
          <div className="max-h-[65vh] space-y-2 overflow-y-auto p-4 sm:p-5">
            {selectedDateCases.length === 0
              ? <p className="py-8 text-center text-sm text-gray-500">{t('ไม่มีเคสในวันนี้')}</p>
              : selectedDateCases.map((item) => <button
                key={item.id}
                type="button"
                onClick={() => { setSelectedDate(null); setSelectedCase(item); }}
                className="flex w-full items-start justify-between gap-3 rounded-2xl border border-gray-100 border-l-4 bg-white p-3 text-left transition hover:bg-[#faf8fc]"
                style={{ borderLeftColor: creatorColors.get(item.created_by) ?? '#9ca3af' }}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-gray-800">{format(new Date(item.scheduled_at), 'HH:mm')} · {caseDisplayName(item)}</span>
                  <span className="mt-1 block truncate text-xs text-gray-600">{t('นักเรียน')}: {(item.students ?? []).map(studentName).join(', ') || t('ไม่ระบุ')}</span>
                  <span className="mt-1 block truncate text-xs text-gray-500">{t('ผู้สร้าง')}: {caseCreatorName(item, t('ไม่ระบุชื่อ'))}</span>
                </span>
                <span className="shrink-0 rounded-full bg-gray-50 px-2 py-1 text-xs text-gray-600">{t(appointmentStatusName(item.appointment_status))}</span>
              </button>)}
          </div>
        </section>
      </div>}
      {selectedCase && <CaseDetailModal caseItem={selectedCase} onClose={() => setSelectedCase(null)} onUpdated={() => void loadCases()} />}
    </main>
  );
}
