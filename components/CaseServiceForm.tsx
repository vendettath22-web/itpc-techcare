'use client';

import { useState, type FormEvent } from 'react';
import Image from 'next/image';
import { FileText, Save } from 'lucide-react';
import { CASE_SERVICE_FORM_SECTIONS, CASE_SERVICE_FORM_TITLES, createInitialCaseServiceFormData, type CaseServiceFormData } from '@/lib/case-service-forms';
import type { CaseServiceType } from '@/lib/case-services';
import { useLanguage } from '@/lib/language';
import type { itpc_takecare_caretakers } from '@/types/database';

export type CaseServiceFormOutcome = 'draft' | 'completed' | 'next_appointment';

type Props = {
  serviceType: CaseServiceType;
  scheduledAt: string;
  caseStatus: 'planned' | 'done';
  location: string | null;
  studentDefaults: { studentAge: string; homeroomTeacher: string };
  initialData: CaseServiceFormData | null;
  caretakers: itpc_takecare_caretakers[];
  saving: boolean;
  exporting: boolean;
  feedback: { message: string; tone: 'error' | 'success' } | null;
  onSave: (formData: CaseServiceFormData, outcome: CaseServiceFormOutcome, nextAppointmentAt?: string) => void;
  onExport: (formData: CaseServiceFormData, outcome: CaseServiceFormOutcome, nextAppointmentAt?: string) => void;
  onDirty: () => void;
};

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function toLocalDateTimeValue(value: string): string {
  const date = new Date(value);
  date.setTime(date.getTime() - date.getTimezoneOffset() * 60000);
  return date.toISOString().slice(0, 16);
}

function localDateTimeValueNow(): string {
  return toLocalDateTimeValue(new Date().toISOString());
}

export default function CaseServiceForm({
  serviceType,
  scheduledAt,
  caseStatus,
  location,
  studentDefaults,
  initialData,
  caretakers,
  saving,
  exporting,
  feedback,
  onSave,
  onExport,
  onDirty,
}: Props) {
  const { t } = useLanguage();
  const [formData, setFormData] = useState<CaseServiceFormData>(() => ({
    ...createInitialCaseServiceFormData(serviceType, scheduledAt),
    ...(location ? { location } : {}),
    ...initialData,
    studentAge: typeof initialData?.studentAge === 'string' && initialData.studentAge
      ? initialData.studentAge
      : studentDefaults.studentAge,
    homeroomTeacher: typeof initialData?.homeroomTeacher === 'string' && initialData.homeroomTeacher
      ? initialData.homeroomTeacher
      : studentDefaults.homeroomTeacher,
  }));
  const [outcome, setOutcome] = useState<CaseServiceFormOutcome>(caseStatus === 'done' ? 'completed' : 'draft');
  const [nextAppointmentAt, setNextAppointmentAt] = useState(() => toLocalDateTimeValue(scheduledAt));
  const sections = CASE_SERVICE_FORM_SECTIONS[serviceType];

  function setValue(id: string, value: string | string[]) {
    onDirty();
    setFormData((current) => ({ ...current, [id]: value }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(formData, outcome, outcome === 'next_appointment' ? nextAppointmentAt : undefined);
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-5 rounded-2xl border border-primary/20 bg-white p-4 sm:p-6">
      <header className="border-b border-gray-200 pb-5 text-center">
        <Image
          src="/cmuds-itpc-school-logo.png"
          alt="ตราสัญลักษณ์โรงเรียนสาธิตมหาวิทยาลัยเชียงใหม่"
          width={768}
          height={768}
          className="mx-auto h-16 w-16 object-contain"
        />
        <p className="mt-3 text-sm text-gray-700">{t('ฝ่ายส่งเสริมพัฒนาการและกิจการนักเรียน')}</p>
        <p className="text-sm text-gray-700">{t('โรงเรียนสาธิตมหาวิทยาลัยเชียงใหม่ ระดับอนุบาลและประถมศึกษา')}</p>
        <h4 className="mt-2 text-lg font-bold text-gray-900">{t(CASE_SERVICE_FORM_TITLES[serviceType])}</h4>
      </header>
      {sections.map((section, sectionIndex) => (
        <fieldset key={section.title} className="border-t border-gray-100 pt-4">
          <legend className="px-1 text-sm font-bold text-primary">
            <span className="mr-2 inline-grid h-7 w-7 place-items-center rounded-lg bg-primary-light text-sm text-primary">{sectionIndex + 1}</span>
            {t(section.title)}
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {section.fields.map((item) => {
              const value = formData[item.id];
              const isWide = item.type === 'textarea' || item.type === 'checkboxes';
              const otherSelected = item.type === 'select'
                ? value === 'อื่น ๆ'
                : isStringArray(value) && value.includes('อื่น ๆ');
              return (
                <div key={item.id} className={isWide ? 'sm:col-span-2' : ''}>
                  <label className="mb-1.5 block text-xs font-semibold text-gray-700">{t(item.label)}</label>
                  {item.type === 'textarea' ? (
                    <textarea
                      rows={3}
                      value={typeof value === 'string' ? value : ''}
                      onChange={(event) => setValue(item.id, event.target.value)}
                      className="w-full resize-y rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-primary focus:outline-none"
                    />
                  ) : item.type === 'checkboxes' ? (
                    <div className="grid gap-2 rounded-xl border border-gray-100 bg-[#fcfbfd] p-3 sm:grid-cols-2">
                      {item.options?.map((option) => (
                        <label key={option} className="flex items-start gap-2 text-sm text-gray-700">
                          <input
                            type="checkbox"
                            checked={isStringArray(value) && value.includes(option)}
                            onChange={(event) => {
                              const current = isStringArray(value) ? value : [];
                              setValue(item.id, event.target.checked
                                ? [...current, option]
                                : current.filter((selected) => selected !== option));
                            }}
                            className="mt-0.5 accent-primary"
                          />
                          {t(option)}
                        </label>
                      ))}
                    </div>
                  ) : item.type === 'select' ? (
                    <select
                      value={typeof value === 'string' ? value : ''}
                      onChange={(event) => setValue(item.id, event.target.value)}
                      className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm"
                    >
                      <option value="">{t('เลือกข้อมูล')}</option>
                      {item.options?.map((option) => <option key={option} value={option}>{t(option)}</option>)}
                    </select>
                  ) : item.type === 'caretaker' ? (
                    caretakers.length ? (
                      <select
                        value={typeof value === 'string' ? value : ''}
                        onChange={(event) => setValue(item.id, event.target.value)}
                        className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm"
                      >
                        <option value="">{t('เลือกผู้ให้บริการ')}</option>
                        {caretakers.map((caretaker) => <option key={caretaker.id} value={caretaker.name}>{caretaker.name}</option>)}
                      </select>
                    ) : (
                      <input
                        value={typeof value === 'string' ? value : ''}
                        onChange={(event) => setValue(item.id, event.target.value)}
                        className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm"
                      />
                    )
                  ) : (
                    <input
                      type={item.type}
                      min={item.type === 'number' ? 1 : undefined}
                      value={typeof value === 'string' ? value : ''}
                      onChange={(event) => setValue(item.id, event.target.value)}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm"
                    />
                  )}
                  {otherSelected && (
                    <input
                      aria-label={t('ระบุรายละเอียดอื่น ๆ')}
                      value={typeof formData[`${item.id}Other`] === 'string' ? formData[`${item.id}Other`] : ''}
                      onChange={(event) => setValue(`${item.id}Other`, event.target.value)}
                      placeholder={t('ระบุรายละเอียดอื่น ๆ')}
                      className="mt-2 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
      <fieldset className="space-y-3 border-t border-gray-100 pt-4">
        <legend className="px-1 text-sm font-bold text-primary">{t('สรุปผลเคส')}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {([
            ['draft', 'บันทึกแบบร่าง'],
            ['completed', 'เรียบร้อยแล้ว'],
            ['next_appointment', 'นัดครั้งต่อไป'],
          ] as const).map(([value, label]) => (
            <label key={value} className="flex cursor-pointer items-start gap-2 rounded-xl border border-gray-200 p-3 text-sm text-gray-700">
              <input
                type="radio"
                name="caseServiceOutcome"
                value={value}
                checked={outcome === value}
                onChange={() => {
                  onDirty();
                  setOutcome(value);
                }}
                className="mt-0.5 accent-primary"
              />
              <span>{t(label)}</span>
            </label>
          ))}
        </div>
        {outcome === 'next_appointment' && (
          <label className="block max-w-sm text-xs font-semibold text-gray-600">
            {t('วันและเวลานัดครั้งต่อไป')}
            <input
              type="datetime-local"
              required
              min={localDateTimeValueNow()}
              value={nextAppointmentAt}
              onChange={(event) => {
                onDirty();
                setNextAppointmentAt(event.target.value);
              }}
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm"
            />
          </label>
        )}
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-3">
        {feedback && (
          <p
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            className={`basis-full rounded-xl p-3 text-sm ${feedback.tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}
          >
            {feedback.message}
          </p>
        )}
        <button type="button" disabled={saving || exporting} onClick={() => onExport(formData, outcome, outcome === 'next_appointment' ? nextAppointmentAt : undefined)} className="flex items-center gap-2 rounded-full border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-60">
          <FileText size={16} />{exporting ? t('กำลังเตรียมเอกสารพิมพ์...') : t('พิมพ์ / บันทึกเป็น PDF')}
        </button>
        <button type="submit" disabled={saving} className="flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-hover disabled:opacity-60">
          <Save size={16} />{saving ? t('กำลังบันทึก...') : t('บันทึกแบบฟอร์มบริการ')}
        </button>
      </div>
    </form>
  );
}
