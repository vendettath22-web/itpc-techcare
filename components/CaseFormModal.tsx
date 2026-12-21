'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Brain, ChevronLeft, ChevronRight, Eye, HandHeart, MessageCircle, Sparkles, UsersRound, Search, X } from 'lucide-react';
import { addDays, addMonths, differenceInCalendarDays, endOfMonth, format, isSameMonth, parseISO, startOfMonth, startOfWeek } from 'date-fns';
import { useConfirmDialog } from '@/components/ConfirmDialog';
import { useLanguage } from '@/lib/language';
import { requestApi } from '@/lib/api';
import { appointmentStatusName, caseDisplayName, studentName } from '@/lib/cases';
import { CASE_SERVICES, type CaseServiceType } from '@/lib/case-services';
import { useSessionCaretaker } from '@/lib/session';
import type { itpc_takecare_caretakers, itpc_takecare_cases, itpc_takecare_students } from '@/types/database';

type Props = {
  onClose: () => void;
  onSaved: () => void;
  caseToEdit?: itpc_takecare_cases;
  existingCases?: itpc_takecare_cases[];
  appointmentsLoading?: boolean;
};

const serviceIcons = [UsersRound, MessageCircle, Eye, HandHeart, Brain, Sparkles, Sparkles] as const;

export default function CaseFormModal({ onClose, onSaved, caseToEdit, existingCases, appointmentsLoading = false }: Props) {
  const [students, setStudents] = useState<itpc_takecare_students[]>([]);
  const [caretakers, setCaretakers] = useState<itpc_takecare_caretakers[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<itpc_takecare_students[]>(caseToEdit?.students ?? []);
  const [caretakerChoices, setCaretakerChoices] = useState<string[]>(caseToEdit?.caretakers?.map((caretaker) => caretaker.id) ?? []);
  const [academicYears, setAcademicYears] = useState<string[]>([]);
  const [academicYear, setAcademicYear] = useState(caseToEdit?.students?.[0]?.academic_year ?? '2569');
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [roomFilter, setRoomFilter] = useState('');
  const caseType = caseToEdit?.case_type ?? 'low_confidence';
  const [serviceType, setServiceType] = useState<CaseServiceType | null>(caseToEdit?.service_type ?? null);
  const [otherText] = useState(caseToEdit?.other_text ?? '');
  const [details, setDetails] = useState(caseToEdit?.details ?? '');
  const [location, setLocation] = useState(caseToEdit?.location ?? '');
  const [scheduledAt, setScheduledAt] = useState(() => {
    const date = new Date(caseToEdit?.scheduled_at ?? Date.now());
    date.setTime(date.getTime() - date.getTimezoneOffset() * 60000);
    return date.toISOString().slice(0, 16);
  });
  const [calendarMonth, setCalendarMonth] = useState(() => startOfMonth(new Date(caseToEdit?.scheduled_at ?? Date.now())));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const currentUser = useSessionCaretaker();
  const { confirm, dialog } = useConfirmDialog();
  const { language, t } = useLanguage();
  const isAdmin = currentUser?.role === 'admin';
  const selectedCaretakers = currentUser
    ? (isAdmin ? caretakerChoices : [...new Set([currentUser.id, ...caretakerChoices])])
    : caretakerChoices;
  const assignableCaretakers = caretakers.filter((caretaker) => caretaker.role === 'caretaker');

  useEffect(() => {
    let active = true;
    async function loadOptions() {
      try {
        const [yearData, caretakerData] = await Promise.all([
          requestApi<string[]>('listAcademicYears'),
          requestApi<itpc_takecare_caretakers[]>('listCaretakers'),
        ]);
        if (!active) return;
        const selectedYear = caseToEdit?.students?.[0]?.academic_year ?? yearData[0] ?? '2569';
        const studentData = await requestApi<itpc_takecare_students[]>('listStudents', { academicYear: selectedYear });
        if (!active) return;
        setAcademicYears(yearData);
        setAcademicYear(selectedYear);
        setStudents(studentData);
        setCaretakers(caretakerData);
      } catch (loadError) {
        if (!active) return;
        setError(`โหลดรายชื่อนักเรียนหรือผู้ดูแลไม่สำเร็จ: ${loadError instanceof Error ? loadError.message : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ'}`);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadOptions();
    return () => { active = false; };
  }, [caseToEdit]);

  async function changeAcademicYear(value: string) {
    setAcademicYear(value);
    setSelectedStudents([]);
    setGradeFilter('');
    setRoomFilter('');
    setLoading(true);
    setError('');
    try {
      setStudents(await requestApi<itpc_takecare_students[]>('listStudents', { academicYear: value }));
    } catch (loadError) {
      setError(`โหลดรายชื่อนักเรียนไม่สำเร็จ: ${loadError instanceof Error ? loadError.message : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ'}`);
    } finally {
      setLoading(false);
    }
  }

  const grades = useMemo(
    () => [...new Set(students.map((student) => student.grade).filter((grade): grade is string => Boolean(grade)))].sort(),
    [students],
  );
  const rooms = useMemo(
    () => [...new Set(students.filter((student) => !gradeFilter || student.grade === gradeFilter).map((student) => student.room).filter((room): room is number => room !== null))].sort((a, b) => a - b),
    [students, gradeFilter],
  );
  const filteredStudents = students.filter((student) => {
    const haystack = [student.student_id, student.first_name_th, student.last_name_th, student.nickname_th]
      .filter(Boolean).join(' ').toLocaleLowerCase('th');
    return haystack.includes(search.toLocaleLowerCase('th')) &&
      (!gradeFilter || student.grade === gradeFilter) &&
      (!roomFilter || String(student.room) === roomFilter);
  });
  const showAppointmentCalendar = !caseToEdit && existingCases !== undefined;
  const selectedDateKey = scheduledAt.slice(0, 10);
  const appointmentsByDate = useMemo(() => {
    const grouped = new Map<string, itpc_takecare_cases[]>();
    for (const item of existingCases ?? []) {
      const key = format(new Date(item.scheduled_at), 'yyyy-MM-dd');
      grouped.set(key, [...(grouped.get(key) ?? []), item]);
    }
    return grouped;
  }, [existingCases]);
  const selectedDayCases = appointmentsByDate.get(selectedDateKey) ?? [];
  const calendarDays = useMemo(() => {
    const first = startOfWeek(startOfMonth(calendarMonth), { weekStartsOn: 0 });
    const count = Math.ceil((differenceInCalendarDays(endOfMonth(calendarMonth), first) + 1) / 7) * 7;
    return Array.from({ length: count }, (_, index) => addDays(first, index));
  }, [calendarMonth]);

  function toggleStudent(student: itpc_takecare_students) {
    setSelectedStudents((current) => current.some((item) => item.id === student.id)
      ? current.filter((item) => item.id !== student.id)
      : [...current, student]);
  }

  function toggleCaretaker(id: string) {
    setCaretakerChoices((current) => current.includes(id)
      ? (id === currentUser?.id ? current : current.filter((item) => item !== id))
      : [...current, id]);
  }

  function updateScheduledAt(value: string) {
    setScheduledAt(value);
    if (value) setCalendarMonth(startOfMonth(parseISO(value)));
  }

  function selectCalendarDate(date: Date) {
    setScheduledAt(`${format(date, 'yyyy-MM-dd')}${scheduledAt.slice(10)}`);
    setCalendarMonth(startOfMonth(date));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!currentUser) {
      setError('ไม่พบข้อมูลผู้ใช้ กรุณาเข้าสู่ระบบใหม่');
      return;
    }
    if (!selectedStudents.length) {
      setError('กรุณาเลือกนักเรียนอย่างน้อย 1 คน');
      return;
    }
    if (!serviceType) {
      setError('กรุณาเลือกบริการที่ต้องการ');
      return;
    }
    if (!selectedCaretakers.length) {
      setError('กรุณาเลือกผู้ดูแลที่รับผิดชอบอย่างน้อย 1 คน');
      return;
    }
    if (!isAdmin && !selectedCaretakers.includes(currentUser.id)) {
      setError('ต้องมีผู้สร้างเคสเป็นผู้ดูแลในเคสด้วย');
      return;
    }
    if (!await confirm({
      title: caseToEdit ? 'ยืนยันแก้ไขเคส?' : 'ยืนยันบันทึกเคส?',
      description: `นักเรียนที่เลือก: ${selectedStudents.map(studentName).join(', ')}`,
      confirmLabel: caseToEdit ? 'บันทึกการแก้ไข' : 'บันทึกเคส',
    })) return;
    setSaving(true);
    try {
      if (caseToEdit) {
        await requestApi<null>('updateCase', {
          caseId: caseToEdit.id,
          caseType,
          serviceType,
          otherText: caseType === 'other' ? otherText.trim() : null,
          details: details.trim() || null,
          scheduledAt: new Date(scheduledAt).toISOString(),
          location: location.trim() || null,
          studentIds: selectedStudents.map((student) => student.id),
          caretakerIds: selectedCaretakers,
        });
      } else {
        await requestApi<null>('createCase', {
          caseType,
          serviceType,
          otherText: caseType === 'other' ? otherText.trim() : null,
          details: details.trim() || null,
          scheduledAt: new Date(scheduledAt).toISOString(),
          location: location.trim() || null,
          createdBy: currentUser.id,
          studentIds: selectedStudents.map((student) => student.id),
          caretakerIds: selectedCaretakers,
        });
      }
    } catch (saveError) {
      setError(`${caseToEdit ? t('แก้ไขเคสไม่สำเร็จ') : t('บันทึกเคสไม่สำเร็จ')}: ${saveError instanceof Error ? saveError.message : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ'}`);
      setSaving(false);
      return;
    } finally {
      setSaving(false);
    }
    onSaved();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#211a27]/35 p-3 backdrop-blur-[2px] sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      {dialog}
      <section role="dialog" aria-modal="true" aria-labelledby="new-case-title" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-7">
        <div className="mb-5 flex items-start justify-between">
          <div>
            <p className="text-sm font-medium text-primary">{t('บันทึกการดูแล')}</p>
            <h2 id="new-case-title" className="text-xl font-bold text-gray-800">{t(caseToEdit ? 'แก้ไขเคส' : 'สร้างเคสใหม่')}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={t('ปิด')} className="rounded-full p-2 text-gray-500 transition hover:bg-gray-100"><X size={20} /></button>
        </div>
        {loading ? <p className="py-10 text-center text-gray-500">{t('กำลังโหลดข้อมูล...')}</p> : (
          <form onSubmit={submit} className="space-y-5">
            <div>
              <label className="mb-2 block text-sm font-semibold">{t('นักเรียนที่เกี่ยวข้อง')} <span className="text-red-500">*</span></label>
              <label className="mb-2 block text-xs text-gray-500">{t('ปีการศึกษา')}
                <select value={academicYear} onChange={(event) => void changeAcademicYear(event.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-800">
                  {[...new Set([academicYear, ...academicYears])].sort((a, b) => b.localeCompare(a)).map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </label>
              <div className="grid gap-2 sm:grid-cols-[1fr_140px_110px]">
                <div className="flex items-center gap-2 rounded-full border border-gray-200 px-4">
                  <Search size={17} className="text-gray-400" />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('ค้นหาชื่อ / รหัส / ชื่อเล่น')} className="w-full py-2.5 text-sm outline-none" />
                </div>
                <select value={gradeFilter} onChange={(event) => { setGradeFilter(event.target.value); setRoomFilter(''); }} className="rounded-full border border-gray-200 px-4 py-2 text-sm">
                  <option value="">{t('ทุกระดับชั้น')}</option>
                  {grades.map((grade) => <option key={grade} value={grade}>{grade}</option>)}
                </select>
                <select value={roomFilter} onChange={(event) => setRoomFilter(event.target.value)} className="rounded-full border border-gray-200 px-4 py-2 text-sm">
                  <option value="">{t('ทุกห้อง')}</option>
                  {rooms.map((room) => <option key={room} value={room}>{room}</option>)}
                </select>
              </div>
              <div className="mt-2 max-h-40 overflow-y-auto rounded-2xl border border-gray-100">
                {filteredStudents.length ? filteredStudents.map((student) => {
                  const checked = selectedStudents.some((item) => item.id === student.id);
                  return <label key={student.id} className="flex cursor-pointer items-center gap-3 border-b border-gray-100 px-3 py-2.5 last:border-0 hover:bg-[#faf8fb]">
                    <input type="checkbox" checked={checked} onChange={() => toggleStudent(student)} className="accent-primary" />
                    <span className="flex-1 text-sm">{studentName(student)}{student.nickname_th ? ` (${student.nickname_th})` : ''}</span>
                    <span className="text-xs text-gray-400">{student.grade ?? '-'} / {student.room ?? '-'}</span>
                  </label>;
                }) : <p className="p-4 text-center text-sm text-gray-400">{t('ไม่พบนักเรียน')}</p>}
              </div>
              {selectedStudents.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{selectedStudents.map((student) => <span key={student.id} className="flex items-center gap-1 rounded-full bg-primary-light px-3 py-1 text-xs text-primary">{studentName(student)}<button type="button" onClick={() => toggleStudent(student)} aria-label={`นำ ${studentName(student)} ออก`}><X size={13} /></button></span>)}</div>}
            </div>
            <section aria-labelledby="case-service-title" className="rounded-3xl border border-primary/15 bg-[#fcfbfd] p-4 sm:p-5">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <h3 id="case-service-title" className="text-sm font-bold text-gray-800">{t('เลือกรูปแบบบริการ')} <span className="text-red-500">*</span></h3>
                  <p className="mt-1 text-xs text-gray-500">{t('เลือกบริการที่ต้องการดำเนินการสำหรับเคสนี้')}</p>
                </div>
                <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-primary ring-1 ring-primary/15">{t('เลือก 1 รายการ')}</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {CASE_SERVICES.map((service, index) => {
                  const Icon = serviceIcons[index];
                  const selected = serviceType === service.value;
                  return <button
                    key={service.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => { setServiceType(service.value); setError(''); }}
                    className={`flex min-h-[88px] items-start gap-3 rounded-2xl border p-3 text-left transition-colors ${selected ? 'border-primary bg-primary-light/60 ring-2 ring-primary/20' : 'border-gray-200 bg-white hover:border-primary/40 hover:bg-primary-light/20'}`}
                  >
                    <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg ${selected ? 'bg-primary text-white' : 'bg-[#f3eff6] text-primary'}`}><Icon size={18} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-snug text-gray-800">{t(service.label)}</span>
                      <span className="mt-1 block text-xs leading-relaxed text-gray-500">{t(service.description)}</span>
                    </span>
                    {selected && <span className="mt-1 size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />}
                  </button>;
                })}
              </div>
            </section>
            <div className={`grid gap-4 ${showAppointmentCalendar ? 'md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]' : 'sm:grid-cols-2'}`}>
              <div>
                <label htmlFor="scheduled-at" className="mb-2 block text-sm font-semibold">{t('วันและเวลานัดหมาย')}</label>
                <input id="scheduled-at" type="datetime-local" required value={scheduledAt} onChange={(event) => updateScheduledAt(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5" />
              </div>
              {showAppointmentCalendar && <section aria-labelledby="case-appointment-calendar-title" className="rounded-2xl border border-[#eee8f1] bg-[#faf9fb] p-3 sm:p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div>
                    <h3 id="case-appointment-calendar-title" className="text-sm font-bold text-[#35223f]">{t('ปฏิทินนัดหมาย')}</h3>
                    <p className="text-[11px] text-gray-500">{t('เลือกวันที่เพื่อดูนัดและตั้งวันนัด')}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label={language === 'th' ? 'เดือนก่อนหน้า' : 'Previous month'} onClick={() => setCalendarMonth((current) => startOfMonth(addMonths(current, -1)))} className="grid h-8 w-8 place-items-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"><ChevronLeft size={16} /></button>
                    <span className="min-w-24 text-center text-xs font-semibold text-gray-700">{new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', { month: 'short', year: 'numeric' }).format(calendarMonth)}</span>
                    <button type="button" aria-label={language === 'th' ? 'เดือนถัดไป' : 'Next month'} onClick={() => setCalendarMonth((current) => startOfMonth(addMonths(current, 1)))} className="grid h-8 w-8 place-items-center rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"><ChevronRight size={16} /></button>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-gray-500">
                  {(language === 'th' ? ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']).map((day) => <span key={day} className="py-1">{day}</span>)}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {calendarDays.map((date) => {
                    const dateKey = format(date, 'yyyy-MM-dd');
                    const dateCases = appointmentsByDate.get(dateKey) ?? [];
                    const selected = dateKey === selectedDateKey;
                    return <button
                      key={dateKey}
                      type="button"
                      aria-pressed={selected}
                      aria-label={`${language === 'th' ? 'เลือกวันที่' : 'Select date'} ${format(date, 'dd/MM/yyyy')}${dateCases.length ? `, ${dateCases.length} ${t('นัดหมาย')}` : ''}`}
                      onClick={() => selectCalendarDate(date)}
                      className={`flex min-h-10 flex-col items-center justify-center rounded-lg text-xs transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${selected ? 'bg-primary text-white' : isSameMonth(date, calendarMonth) ? dateCases.length ? 'bg-[#fff1e8] text-[#95542e] hover:bg-[#ffe8d8]' : 'bg-white text-gray-700 hover:bg-[#f1eaf5]' : 'bg-transparent text-gray-300 hover:bg-gray-100'}`}
                    >
                      <span className="leading-4">{format(date, 'd')}</span>
                      {dateCases.length > 0 && <span className={`min-w-4 rounded-full px-1 text-[9px] font-bold leading-3 ${selected ? 'bg-white/20 text-white' : 'bg-[#f3d9c8] text-[#8b4b28]'}`}>{dateCases.length}</span>}
                    </button>;
                  })}
                </div>
                <div aria-live="polite" className="mt-3 border-t border-[#eee8f1] pt-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <p className="font-semibold text-gray-700">{selectedDateKey ? new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', { dateStyle: 'medium' }).format(new Date(`${selectedDateKey}T12:00:00`)) : t('วันและเวลานัดหมาย')}</p>
                    {!appointmentsLoading && <span className="text-gray-500">{selectedDayCases.length} {t('นัดหมาย')}</span>}
                  </div>
                  {appointmentsLoading
                    ? <p className="mt-2 text-xs text-gray-400">{t('กำลังโหลดเคส...')}</p>
                    : selectedDayCases.length
                      ? <div className="mt-2 max-h-24 space-y-1 overflow-y-auto">
                        {selectedDayCases.map((item) => <div key={item.id} className="rounded-lg bg-white px-2.5 py-1.5 text-xs">
                          <p className="font-medium text-gray-700">{format(new Date(item.scheduled_at), 'HH:mm')} · {t(caseDisplayName(item))} <span className="font-normal text-gray-500">({t(appointmentStatusName(item.appointment_status))})</span></p>
                          <p className="mt-0.5 truncate text-gray-500">{(item.students ?? []).map(studentName).join(', ') || t('ไม่ระบุชื่อ')}</p>
                        </div>)}
                      </div>
                      : <p className="mt-2 text-xs text-gray-400">{t('ไม่มีนัดหมายในวันที่เลือก')}</p>}
                </div>
              </section>}
            </div>
            <div>
              <label htmlFor="case-location" className="mb-2 block text-sm font-semibold">{t('สถานที่นัดหมาย')}</label>
              <input id="case-location" value={location} onChange={(event) => setLocation(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5" placeholder={t('เช่น ห้องกิจกรรม, ห้องบำบัด, ออนไลน์')} />
            </div>
            <div>
              <label htmlFor="details" className="mb-2 block text-sm font-semibold">{t('รายละเอียด')}</label>
              <textarea id="details" rows={3} value={details} onChange={(event) => setDetails(event.target.value)} className="w-full resize-y rounded-xl border border-gray-200 px-3 py-2.5" placeholder={t('ระบุรายละเอียดเบื้องต้น...')} />
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold">{t('ผู้ดูแลที่รับผิดชอบ')} <span className="text-red-500">*</span></p>
              {isAdmin && <p className="mb-2 text-xs text-gray-500">{t('บัญชี admin ดูแลภาพรวมทุกเคส แต่ไม่ถูกเพิ่มเป็นผู้ดูแลประจำเคส')}</p>}
              <div className="grid max-h-36 gap-2 overflow-y-auto rounded-xl border border-gray-100 p-3 sm:grid-cols-2">
                {assignableCaretakers.map((caretaker) => <label key={caretaker.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={selectedCaretakers.includes(caretaker.id)} disabled={caretaker.id === currentUser?.id} onChange={() => toggleCaretaker(caretaker.id)} className="accent-primary" />
                  {caretaker.name}{caretaker.id === currentUser?.id ? ' (ผู้สร้างเคส)' : ''}
                </label>)}
                {!assignableCaretakers.length && <p className="text-sm text-gray-500">{t('ไม่มีผู้ดูแลที่พร้อมรับผิดชอบเคส')}</p>}
              </div>
            </div>
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
              <button type="button" onClick={onClose} className="rounded-full px-5 py-2.5 text-sm text-gray-600 transition hover:bg-gray-50">{t('ยกเลิก')}</button>
              <button type="submit" disabled={saving || !currentUser} className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60">{saving ? t('กำลังบันทึก...') : t(caseToEdit ? 'บันทึกการแก้ไข' : 'บันทึกเคส')}</button>
            </div>
          </form>
        )}
        {loading && error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </section>
    </div>
  );
}
