'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { ChevronDown, Headset, Languages, LogOut, Menu, NotebookTabs, Shield, UserRound, UsersRound, X } from 'lucide-react';
import { useConfirmDialog } from '@/components/ConfirmDialog';
import ImagePreview from '@/components/ImagePreview';
import AdminContactDialog from '@/components/AdminContactDialog';
import { useLanguage } from '@/lib/language';
import { clearSession, notifySessionChange, SESSION_KEY, useSessionCaretaker } from '@/lib/session';
import { requestApi } from '@/lib/api';
import { prepareProfilePhoto } from '@/lib/profile-image';

const TEXT_SIZE_KEY = 'itpc-text-size';
const TEXT_SIZE_EVENT = 'itpc-text-size-change';
const TEXT_SCALE_MIN = 85;
const TEXT_SCALE_MAX = 120;
const TEXT_SCALE_STEP = 5;

function parseTextScale(value: string | null): number {
  if (value === 'small') return 90;
  if (value === 'normal') return 100;
  if (value === 'large') return 115;
  const scale = Number(value);
  return Number.isInteger(scale) &&
    scale >= TEXT_SCALE_MIN &&
    scale <= TEXT_SCALE_MAX &&
    (scale - TEXT_SCALE_MIN) % TEXT_SCALE_STEP === 0
    ? scale
    : 100;
}

function subscribeToTextSize(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  window.addEventListener(TEXT_SIZE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(TEXT_SIZE_EVENT, callback);
  };
}

function getTextSizeSnapshot(): number {
  const saved = window.localStorage.getItem(TEXT_SIZE_KEY);
  return parseTextScale(saved);
}

function getDefaultTextSize(): number {
  return 100;
}

export default function Navbar() {
  const caretaker = useSessionCaretaker();
  const pathname = usePathname();
  const router = useRouter();
  const [logoutError, setLogoutError] = useState('');
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState(caretaker?.name ?? '');
  const [profilePhone, setProfilePhone] = useState(caretaker?.phone ?? '');
  const [profileAge, setProfileAge] = useState(caretaker?.age ? String(caretaker.age) : '');
  const [profilePhoto, setProfilePhoto] = useState('');
  const [profileError, setProfileError] = useState('');
  const [profileNotice, setProfileNotice] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [changingPin, setChangingPin] = useState(false);
  const [showAdminContact, setShowAdminContact] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profilePhotoError, setProfilePhotoError] = useState('');
  const [textScalePanelOpen, setTextScalePanelOpen] = useState(false);
  const textScale = useSyncExternalStore(subscribeToTextSize, getTextSizeSnapshot, getDefaultTextSize);
  const { confirm, dialog } = useConfirmDialog();
  const { language, setLanguage, t } = useLanguage();

  useEffect(() => {
    document.documentElement.style.setProperty('--app-text-scale', String(textScale / 100));
  }, [textScale]);

  useEffect(() => {
    if (!caretaker?.id) return;
    let active = true;
    void requestApi<Pick<NonNullable<typeof caretaker>, 'id' | 'name' | 'role' | 'phone' | 'age' | 'profile_photo_url'>>('getSession')
      .then((current) => {
        if (!active) return;
        window.localStorage.setItem(SESSION_KEY, JSON.stringify(current));
        notifySessionChange();
        setProfilePhotoError('');
      })
      .catch((error: unknown) => {
        if (active) setProfilePhotoError(error instanceof Error ? error.message : 'โหลดรูปโปรไฟล์ไม่สำเร็จ');
      });
    return () => { active = false; };
  }, [caretaker?.id]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)');
    const syncSidebar = () => setSidebarOpen(desktop.matches);
    syncSidebar();
    desktop.addEventListener('change', syncSidebar);
    return () => desktop.removeEventListener('change', syncSidebar);
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty('--sidebar-width', sidebarOpen ? '18rem' : '0rem');
  }, [sidebarOpen]);

  async function logout() {
    try {
      await requestApi<null>('logout');
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'ออกจากระบบไม่สำเร็จ');
      return;
    }
    clearSession();
    router.replace('/login');
  }

  function setTextSize(scale: number) {
    window.localStorage.setItem(TEXT_SIZE_KEY, String(scale));
    window.dispatchEvent(new Event(TEXT_SIZE_EVENT));
  }

  async function openProfile() {
    try {
      const current = await requestApi<Pick<NonNullable<typeof caretaker>, 'id' | 'name' | 'role' | 'phone' | 'age' | 'profile_photo_url'>>('getSession');
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(current));
      notifySessionChange();
      setProfileName(current.name);
      setProfilePhone(current.phone ?? '');
      setProfileAge(current.age ? String(current.age) : '');
      setProfilePhoto('');
      setProfileError('');
      setProfileNotice('');
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setEditingProfile(true);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'โหลดข้อมูลโปรไฟล์ไม่สำเร็จ');
      setEditingProfile(true);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!await confirm({
      title: 'บันทึกการแก้ไขโปรไฟล์?',
      description: 'ชื่อ เบอร์โทร อายุ และรูปโปรไฟล์จะถูกอัปเดต',
      confirmLabel: 'บันทึก',
    })) return;
    setProfileError('');
    try {
      const updated = await requestApi<Pick<NonNullable<typeof caretaker>, 'id' | 'name' | 'role' | 'phone' | 'age' | 'profile_photo_url'>>(
        'updateCaretakerProfile',
        {
          name: profileName,
          phone: profilePhone,
          age: profileAge,
          photoDataUrl: profilePhoto || null,
        },
      );
      window.localStorage.setItem(SESSION_KEY, JSON.stringify(updated));
      notifySessionChange();
      setEditingProfile(false);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'บันทึกข้อมูลส่วนตัวไม่สำเร็จ');
    }
  }

  async function changeOwnPin() {
    if (!/^\d{4,12}$/.test(currentPin) || !/^\d{4,12}$/.test(newPin)) {
      setProfileError(t('PIN ต้องเป็นตัวเลข 4-12 หลัก'));
      return;
    }
    if (newPin !== confirmPin) {
      setProfileError(t('PIN ใหม่และ PIN ยืนยันไม่ตรงกัน'));
      return;
    }
    setChangingPin(true);
    setProfileError('');
    setProfileNotice('');
    try {
      await requestApi<null>('changeOwnCaretakerPin', { currentPin, newPin });
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setProfileNotice(t('เปลี่ยน PIN สำเร็จ'));
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : t('เปลี่ยน PIN ไม่สำเร็จ'));
    } finally {
      setChangingPin(false);
    }
  }

  const navItems = [
    { href: '/', label: t('ปฏิทินเคส'), icon: NotebookTabs },
    { href: '/students', label: t('จัดการนักเรียน'), icon: UsersRound },
    ...(caretaker?.role === 'admin' ? [{ href: '/admin', label: t('ผู้ดูแลระบบ'), icon: Shield }] : []),
  ];

  const actionButtonClass = 'flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#e2d9ed] transition hover:bg-white/10 hover:text-white';
  const activeNavClass = 'bg-[#624278] text-white shadow-[inset_3px_0_0_#d8b7ee]';

  function renderNavItems() {
    return navItems.map(({ href, label, icon: Icon }) => {
      const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
      return (
        <Link
          key={href}
          href={href}
          aria-current={active ? 'page' : undefined}
          onClick={() => {
            if (window.matchMedia('(max-width: 1023px)').matches) setSidebarOpen(false);
          }}
          className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold transition duration-200 ${
            active ? activeNavClass : 'text-[#d4c8df] hover:bg-white/10 hover:text-white'
          } w-full`}
        >
          <Icon size={19} strokeWidth={active ? 2.2 : 1.8} />
          {label}
        </Link>
      );
    });
  }

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[#eee8f0] bg-white/95 shadow-[0_4px_18px_rgba(49,31,59,0.04)] backdrop-blur-xl lg:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <button
            type="button"
            aria-label={sidebarOpen ? t('ปิดเมนู') : t('เปิดเมนู')}
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#392747] transition hover:bg-[#f2eaf7]"
          >
            <Menu size={21} />
          </button>
          <Link href="/" aria-label="ITPC Care : ระบบช่วยเหลือดูแลนักเรียน" className="flex min-w-0 flex-1 items-center justify-center gap-2">
            <Image
              src="/cmuds-itpc-school-logo.png"
              alt="ตราสัญลักษณ์โรงเรียนสาธิตมหาวิทยาลัยเชียงใหม่"
              width={768}
              height={768}
              priority
              className="h-10 w-10 shrink-0 rounded-full border border-[#eee8f0] bg-white object-contain"
            />
            <span className="min-w-0 text-left leading-tight">
              <span className="block text-xs font-bold text-[#392747]">ITPC Care :</span>
              <span className="block text-[10px] text-[#76598a]">ระบบช่วยเหลือดูแลนักเรียน</span>
            </span>
          </Link>
          <span aria-hidden="true" className="h-10 w-10 shrink-0" />
        </div>
      </header>

      {sidebarOpen && <button
        type="button"
        aria-label={t('ปิดเมนู')}
        onClick={() => setSidebarOpen(false)}
        className="fixed inset-0 z-40 bg-[#160d20]/50 backdrop-blur-[2px] lg:hidden"
      />}
      <aside
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen}
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(18rem,85vw)] flex-col overflow-y-auto border-r border-white/10 bg-gradient-to-b from-[#30203e] via-[#291a36] to-[#21152c] px-4 py-4 shadow-[12px_0_36px_rgba(20,10,30,0.3)] transition-transform duration-300 ease-in-out lg:z-40 lg:w-72 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="relative mb-5 flex items-center rounded-2xl border border-[#eee8f0] bg-gradient-to-br from-white via-white to-[#faf6fc] p-3 shadow-[0_8px_24px_rgba(49,31,59,0.08)]">
          <Link href="/" aria-label="ITPC Care : ระบบช่วยเหลือดูแลนักเรียน" className="flex min-w-0 flex-1 items-center justify-start gap-3 pr-9">
            <Image
              src="/cmuds-itpc-school-logo.png"
              alt="ตราสัญลักษณ์โรงเรียนสาธิตมหาวิทยาลัยเชียงใหม่"
              width={768}
              height={768}
              priority
              className="h-[76px] w-[76px] shrink-0 rounded-full border border-[#eee8f0] bg-white object-contain shadow-sm"
            />
            <span className="min-w-0 text-left leading-tight">
              <span className="block text-sm font-bold text-[#392747]">ITPC Care :</span>
              <span className="block text-[11px] leading-snug text-[#76598a]">ระบบช่วยเหลือดูแลนักเรียน</span>
            </span>
          </Link>
          <button
            type="button"
            aria-label={t('ปิดเมนู')}
            onClick={() => setSidebarOpen(false)}
            className="absolute right-3 top-3 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#392747] transition hover:bg-[#f2eaf7] lg:hidden"
          >
            <X size={19} />
          </button>
          <button
            type="button"
            aria-label={t('ซ่อนเมนู')}
            onClick={() => setSidebarOpen(false)}
            className="absolute right-3 top-3 hidden h-8 w-8 shrink-0 place-items-center rounded-lg text-[#392747] transition hover:bg-[#f2eaf7] lg:grid"
          >
            <X size={18} />
          </button>
        </div>
        <div className="mb-5 rounded-2xl border border-white/10 bg-white/[0.07] px-4 py-3.5">
          <div className="flex items-center gap-3">
            {caretaker?.profile_photo_url ? (
              <Image
                src={caretaker.profile_photo_url}
                alt={`${t('รูปโปรไฟล์')} ${caretaker.name}`}
                width={44}
                height={44}
                unoptimized
                className="h-11 w-11 shrink-0 rounded-xl object-cover"
              />
            ) : (
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#76598a] text-sm font-bold text-white">
                {caretaker?.name?.trim().charAt(0) || 'U'}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{caretaker?.name ?? ''}</p>
              <p className="mt-0.5 text-xs text-[#c8bad4]">{caretaker?.role === 'admin' ? 'Admin' : t('ผู้ดูแล')}</p>
            </div>
          </div>
        </div>
        <div className="mb-2 px-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[#ad9cba]">{t('เมนูหลัก')}</div>
        <nav aria-label={t('เมนูหลัก')} className="flex flex-col gap-1">
          {renderNavItems()}
        </nav>
        <div className="mt-8">
          {profilePhotoError && <p role="alert" className="mb-2 px-2 text-xs text-red-300">{profilePhotoError}</p>}
          <div className="grid grid-cols-1 gap-1">
            <button type="button" aria-label="Change language" onClick={() => setLanguage(language === 'th' ? 'en' : 'th')} className={actionButtonClass}>
              <Languages size={17} />{language === 'th' ? 'EN' : 'ไทย'}
            </button>
            <button type="button" onClick={() => void openProfile()} className={actionButtonClass}>
              <UserRound size={17} />{t('แก้ไขโปรไฟล์')}
            </button>
            <button type="button" onClick={() => setShowAdminContact(true)} className={actionButtonClass}>
              <Headset size={17} />{t('ติดต่อแอดมิน')}
            </button>
            <button type="button" onClick={() => void logout()} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#e2d9ed] transition hover:bg-red-500/15 hover:text-red-200">
              <LogOut size={17} />{t('ออกจากระบบ')}
            </button>
          </div>
          {logoutError && <p role="alert" className="mt-3 px-2 text-sm text-red-300">{logoutError}</p>}
        </div>
        <div className="mt-auto pt-5">
          <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-3">
            <button
              type="button"
              aria-expanded={textScalePanelOpen}
              aria-controls="text-size-slider"
              onClick={() => setTextScalePanelOpen(!textScalePanelOpen)}
              className="flex w-full items-center justify-between rounded-xl px-1 py-1 text-left transition hover:bg-white/5"
            >
              <span className="text-sm font-semibold text-[#e2d9ed]">{t('ปรับขนาดข้อความ')}</span>
              <span className="flex items-center gap-2">
                <span aria-live="polite" className="text-[length:var(--app-text-10)] font-medium tabular-nums text-[#ad9cba]">
                  {textScale}%
                </span>
                <ChevronDown
                  aria-hidden="true"
                  size={16}
                  className={`text-[#ad9cba] transition-transform ${textScalePanelOpen ? 'rotate-180' : ''}`}
                />
              </span>
            </button>
            <div id="text-size-slider" hidden={!textScalePanelOpen} className="mt-3 border-t border-white/10 pt-3">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-[#e2d9ed]">{t('ขนาดข้อความ')}</span>
                <span className="text-[length:var(--app-text-10)] font-medium tabular-nums text-[#ad9cba]">
                  {textScale}%
                </span>
              </div>
              <div className="flex items-center gap-2 rounded-xl bg-black/10 px-2.5 py-2">
                <span aria-hidden="true" className="text-xs font-bold text-[#ad9cba]">A−</span>
                <input
                  type="range"
                  min={TEXT_SCALE_MIN}
                  max={TEXT_SCALE_MAX}
                  step={TEXT_SCALE_STEP}
                  value={textScale}
                  aria-label={t('ขนาดข้อความ')}
                  aria-valuetext={`${textScale}%`}
                  onChange={(event) => setTextSize(Number(event.currentTarget.value))}
                  className="h-2 min-w-0 flex-1 cursor-pointer accent-[#d8b7ee] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d8b7ee]"
                />
                <span aria-hidden="true" className="text-sm font-bold text-[#e2d9ed]">A+</span>
              </div>
              <div className="mt-1 flex justify-between px-1 text-[length:var(--app-text-10)] text-[#ad9cba]">
                <span>{t('เล็ก')}</span>
                <span>{t('ใหญ่')}</span>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {!sidebarOpen && <button
        type="button"
        aria-label={t('เปิดเมนู')}
        aria-expanded={sidebarOpen}
        onClick={() => setSidebarOpen(true)}
        className="fixed left-4 top-4 z-40 hidden h-10 w-10 place-items-center rounded-xl bg-[#30203e] text-white shadow-lg transition hover:bg-[#422c54] lg:grid"
      >
        <Menu size={20} />
      </button>}
      {logoutError && <p role="alert" className="fixed left-4 top-16 z-50 hidden rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 lg:block">{logoutError}</p>}
      {dialog}
      <AdminContactDialog open={showAdminContact} onClose={() => setShowAdminContact(false)} />
      {editingProfile && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/40 p-4">
        <form onSubmit={saveProfile} className="my-auto max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
          <h2 className="text-lg font-bold text-gray-800">{t('แก้ไขข้อมูลส่วนตัว')}</h2>
          <label className="mt-4 block text-sm text-gray-600">{t('ชื่อที่แสดง')}
            <input required value={profileName} onChange={(event) => setProfileName(event.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-gray-800" />
          </label>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm text-gray-600">{t('เบอร์มือถือ')}
              <input type="tel" inputMode="tel" pattern="[0-9+() -]{8,20}" value={profilePhone} onChange={(event) => setProfilePhone(event.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-gray-800" />
            </label>
            <label className="block text-sm text-gray-600">{t('อายุ')}
              <input type="number" min={18} max={120} value={profileAge} onChange={(event) => setProfileAge(event.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-gray-800" />
            </label>
          </div>
          <label className="mt-3 block text-sm text-gray-600">{t('รูปโปรไฟล์')}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void prepareProfilePhoto(file).then(setProfilePhoto).catch((photoError: unknown) => setProfileError(photoError instanceof Error ? photoError.message : 'เตรียมรูปภาพไม่สำเร็จ'));
            }} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm" />
          </label>
          {profilePhoto && <ImagePreview src={profilePhoto} alt="ตัวอย่างรูปโปรไฟล์" width={64} height={64} className="mt-3 h-16 w-16" />}
          <div className="mt-5 border-t border-gray-100 pt-4">
            <h3 className="font-semibold text-gray-800">{t('เปลี่ยน PIN')}</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm text-gray-600">{t('PIN ปัจจุบัน')}
                <input type="password" autoComplete="current-password" inputMode="numeric" maxLength={12} value={currentPin} onChange={(event) => setCurrentPin(event.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-gray-800" />
              </label>
              <label className="block text-sm text-gray-600">{t('PIN ใหม่')}
                <input type="password" autoComplete="new-password" inputMode="numeric" maxLength={12} value={newPin} onChange={(event) => setNewPin(event.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-gray-800" />
              </label>
              <label className="block text-sm text-gray-600 sm:col-span-2">{t('ยืนยัน PIN ใหม่')}
                <input type="password" autoComplete="new-password" inputMode="numeric" maxLength={12} value={confirmPin} onChange={(event) => setConfirmPin(event.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-gray-800" />
              </label>
            </div>
            <button type="button" onClick={() => void changeOwnPin()} disabled={changingPin} className="mt-3 rounded-lg border border-primary px-3 py-2 text-sm font-medium text-primary hover:bg-primary-light disabled:opacity-60">
              {changingPin ? t('กำลังเปลี่ยน PIN...') : t('เปลี่ยน PIN')}
            </button>
          </div>
          {profileNotice && <p role="status" className="mt-3 text-sm text-green-700">{profileNotice}</p>}
          {profileError && <p role="alert" className="mt-3 text-sm text-red-600">{profileError}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" disabled={changingPin} onClick={() => setEditingProfile(false)} className="rounded-lg px-3 py-2 text-sm text-gray-600 disabled:opacity-60">{t('ยกเลิก')}</button>
            <button disabled={changingPin} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{t('บันทึก')}</button>
          </div>
        </form>
      </div>}
    </>
  );
}
