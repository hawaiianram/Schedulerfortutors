import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense, lazy } from 'react';
import {
    Appointment,
    PersonalHolidays,
    Language,
    SchedulerStore,
    AcademicYearData,
    CalendarEvent,
    ClientProfile
} from './types';
import { CONSTANTS } from './constants';
import { Logic } from './utils/helpers';
import { DayColumn } from './components/DayColumn';
import type { LinkedSheetInfo, SyncStatus } from './components/GoogleSheetsModal';
import { User } from 'firebase/auth';
import { initGoogleAuth, clearAccessToken, appSignOut, googleSignIn } from './utils/googleAuth';
import { AuthGate } from './components/AuthGate';
import {
    computeSyncFingerprint,
    fetchSpreadsheetMetadata,
    pullYearsFromSheet,
    pushStoreToSheet,
    SheetsApiError
} from './utils/googleSheets';
import {
    Calendar,
    LayoutGrid,
    AlertTriangle,
    FileSpreadsheet,
    Save,
    Upload,
    Trash2,
    Check,
    Globe,
    CalendarPlus,
    Wand2,
    CalendarRange,
    Search,
    MapPin,
    Tag,
    RotateCcw,
    Keyboard,
    X,
    Loader2,
    Lock,
    ChevronDown,
    MoreHorizontal,
    RefreshCw,
    Plus,
    SlidersHorizontal
} from 'lucide-react';
import { initialData } from './data';

// Lazy-load secondary views & modals so the initial Planner view loads rapidly
const AppointmentModal = lazy(() => import('./components/AppointmentModal').then(m => ({ default: m.AppointmentModal })));
const YearlyView = lazy(() => import('./components/YearlyView').then(m => ({ default: m.YearlyView })));
const ReportsView = lazy(() => import('./components/ReportsView').then(m => ({ default: m.ReportsView })));
const AppointmentPrintView = lazy(() => import('./components/AppointmentPrintView').then(m => ({ default: m.AppointmentPrintView })));
const RolloverModal = lazy(() => import('./components/RolloverModal').then(m => ({ default: m.RolloverModal })));
const WeekByWeekView = lazy(() => import('./components/WeekByWeekView').then(m => ({ default: m.WeekByWeekView })));
const SchedulingWizardModal = lazy(() => import('./components/SchedulingWizardModal').then(m => ({ default: m.SchedulingWizardModal })));
const GoogleSheetsModal = lazy(() => import('./components/GoogleSheetsModal').then(m => ({ default: m.GoogleSheetsModal })));
const GoogleCalendarSyncModal = lazy(() => import('./components/GoogleCalendarSyncModal').then(m => ({ default: m.GoogleCalendarSyncModal })));
const PdfExportModal = lazy(() => import('./components/PdfExportModal').then(m => ({ default: m.PdfExportModal })));

const STORAGE_KEY_V4 = 'efl_scheduler_years_v4';
const TEMPLATE_KEY = 'efl_msg_template';
const SHEET_LINK_KEY = 'efl_gsheet_link_v1';
const LANG_KEY = 'efl_lang_v1';

// Safe storage wrappers prevent crashes in restricted iframes or private browsing
const safeStorageGet = (key: string): string | null => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};

const safeStorageSet = (key: string, value: string): void => {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Ignore quota / privacy sandbox errors gracefully
    }
};

const safeStorageRemove = (key: string): void => {
    try {
        localStorage.removeItem(key);
    } catch {
        // Ignore privacy sandbox errors gracefully
    }
};

const ViewFallback = () => (
    <div className="flex-1 flex items-center justify-center py-16 text-[#53657D]">
        <Loader2 size={24} className="animate-spin text-[#0081D5]" />
    </div>
);

type ViewState = 'Planner' | 'Calendar' | 'Reports';

const loadInitialStore = (): SchedulerStore => {
    try {
        const savedV4 = safeStorageGet(STORAGE_KEY_V4);
        if (savedV4) {
            const parsed = JSON.parse(savedV4) as SchedulerStore;
            if (parsed && parsed.years && typeof parsed.years === 'object') {
                const cleanedYears: Record<string, AcademicYearData> = {};
                Object.entries(parsed.years).forEach(([yearKey, yearData]) => {
                    cleanedYears[yearKey] = {
                        appointments: Array.isArray(yearData.appointments)
                            ? yearData.appointments.map(Logic.sanitizeAppointment)
                            : [],
                        personalHolidays: yearData.personalHolidays || {},
                        events: Array.isArray(yearData.events)
                            ? yearData.events.map(Logic.sanitizeCalendarEvent).filter(ev => ev.startDate)
                            : []
                    };
                });
                // Always keep 2027-2028 accessible in the selector
                if (!cleanedYears['2027']) {
                    cleanedYears['2027'] = {
                        appointments: [],
                        personalHolidays: Logic.getDefaultPersonalHolidays(2027, { includeObon: true, includeWinter: true }),
                        events: []
                    };
                }
                const activeYear = typeof parsed.activeYear === 'number' && cleanedYears[String(parsed.activeYear)]
                    ? parsed.activeYear
                    : CONSTANTS.DEFAULT_ACADEMIC_YEAR;
                const cleanedClients: ClientProfile[] = Array.isArray(parsed.clients)
                    ? parsed.clients.map(Logic.sanitizeClientProfile).filter(c => c.name)
                    : [];
                return { version: 'v4', activeYear, years: cleanedYears, clients: cleanedClients };
            }
        }
    } catch {
        // Fallback to migration / defaults
    }

    // Migrate from legacy v3 storage if available
    let appts2026: Appointment[] = [];
    let holidays2026: PersonalHolidays = {};
    try {
        const savedAppts = safeStorageGet('efl_appts_v3');
        const savedHols = safeStorageGet('efl_holidays_v3');
        const rawAppts = savedAppts ? JSON.parse(savedAppts) : initialData.appointments;
        appts2026 = Array.isArray(rawAppts) ? rawAppts.map(Logic.sanitizeAppointment) : [];
        holidays2026 = savedHols ? JSON.parse(savedHols) : { ...initialData.personalHolidays };
    } catch {
        appts2026 = initialData.appointments.map(Logic.sanitizeAppointment);
        holidays2026 = { ...initialData.personalHolidays };
    }

    return {
        version: 'v4',
        activeYear: CONSTANTS.DEFAULT_ACADEMIC_YEAR,
        years: {
            '2026': {
                appointments: appts2026,
                personalHolidays: holidays2026
            },
            '2027': {
                appointments: [],
                personalHolidays: Logic.getDefaultPersonalHolidays(2027, { includeObon: true, includeWinter: true })
            }
        },
        clients: []
    };
};

const Header = ({
    conflictCount,
    currentView,
    setCurrentView,
    activeYear,
    availableYears,
    onSelectYear,
    onNewClass,
    onOpenRollover,
    onBackup,
    onRestore,
    onClear,
    onOpenSheets,
    onOpenCalendarSync,
    onReconnectGoogle,
    onJumpToConflict,
    onOpenShortcuts,
    onLock,
    isSheetLinked,
    hasGoogleToken,
    googleEmail,
    syncStatus,
    lang,
    setLang
}: {
    conflictCount: number;
    currentView: ViewState;
    setCurrentView: (v: ViewState) => void;
    activeYear: number;
    availableYears: number[];
    onSelectYear: (y: number) => void;
    onNewClass: () => void;
    onOpenRollover: () => void;
    onBackup: () => void;
    onRestore: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onClear: () => void;
    onOpenSheets: () => void;
    onOpenCalendarSync: () => void;
    onReconnectGoogle: () => void;
    onJumpToConflict: () => void;
    onOpenShortcuts: () => void;
    onLock: () => void;
    isSheetLinked: boolean;
    hasGoogleToken: boolean;
    googleEmail?: string | null;
    syncStatus: SyncStatus;
    lang: Language;
    setLang: (l: Language) => void;
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const [openMenu, setOpenMenu] = useState<'sync' | 'tools' | null>(null);
    const menuAreaRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!openMenu) return;
        const onDown = (e: MouseEvent) => {
            if (!menuAreaRef.current?.contains(e.target as Node)) {
                setOpenMenu(null);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpenMenu(null);
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [openMenu]);

    const syncStatusLabel = (() => {
        if (!hasGoogleToken) return lang === 'ja' ? '未接続' : 'Reconnect';
        if (syncStatus === 'syncing') return lang === 'ja' ? '同期中' : 'Syncing';
        if (syncStatus === 'conflict') return lang === 'ja' ? '要確認' : 'Conflict';
        if (syncStatus === 'error') return lang === 'ja' ? 'エラー' : 'Error';
        if (isSheetLinked && syncStatus === 'synced') return lang === 'ja' ? '同期済' : 'Synced';
        return lang === 'ja' ? '接続中' : 'Ready';
    })();

    const syncDotColor =
        !hasGoogleToken
            ? 'bg-[#FF9947]'
            : syncStatus === 'syncing'
                ? 'bg-[#0081D5] animate-pulse'
                : syncStatus === 'conflict' || syncStatus === 'error'
                    ? 'bg-[#D1335B]'
                    : isSheetLinked
                        ? 'bg-[#0F9D58]'
                        : 'bg-[#0081D5]';

    return (
        <header className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-4 z-30 relative no-print">
            {/* Zone 1: Brand & Academic Year */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#0081D5]/10 text-[#0081D5] flex items-center justify-center flex-shrink-0">
                    <Calendar size={17} />
                </div>
                <div className="min-w-0">
                    <h1 className="text-sm sm:text-base font-brand font-semibold text-slate-900 leading-tight truncate whitespace-nowrap">
                        Yearly Scheduler for Tutors
                    </h1>
                    <p className="hidden xl:block text-[11px] text-slate-500 leading-tight truncate">
                        {Logic.formatAcademicYearHeader(activeYear, lang)}
                    </p>
                </div>
                <select
                    value={activeYear}
                    onChange={(e) => onSelectYear(Number(e.target.value))}
                    aria-label={t.acad_year}
                    className="ml-1 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 focus:ring-2 focus:ring-[#0081D5]/30 focus:border-[#0081D5] outline-none cursor-pointer tabular-nums flex-shrink-0"
                >
                    {availableYears.map(y => (
                        <option key={y} value={y}>
                            {Logic.formatAcademicYear(y)}
                        </option>
                    ))}
                </select>
            </div>

            {/* Zone 2: Unified View Switcher */}
            <nav className="bg-slate-100 p-0.5 rounded-lg border border-slate-200/80 flex items-center order-3 sm:order-2 w-full sm:w-auto justify-center" aria-label="Primary views">
                <button
                    type="button"
                    onClick={() => setCurrentView('Planner')}
                    className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 ${currentView === 'Planner' ? 'bg-white shadow-sm text-slate-900 font-semibold' : 'text-slate-600 hover:text-slate-900'}`}
                >
                    <LayoutGrid size={14} className={currentView === 'Planner' ? 'text-[#0081D5]' : 'text-slate-400'} /> {t.weekly}
                </button>
                <button
                    type="button"
                    onClick={() => setCurrentView('Calendar')}
                    className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 ${currentView === 'Calendar' ? 'bg-white shadow-sm text-slate-900 font-semibold' : 'text-slate-600 hover:text-slate-900'}`}
                >
                    <Calendar size={14} className={currentView === 'Calendar' ? 'text-[#0081D5]' : 'text-slate-400'} /> {t.yearly}
                </button>
                <button
                    type="button"
                    onClick={() => setCurrentView('Reports')}
                    className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 ${currentView === 'Reports' ? 'bg-white shadow-sm text-slate-900 font-semibold' : 'text-slate-600 hover:text-slate-900'}`}
                >
                    <FileSpreadsheet size={14} className={currentView === 'Reports' ? 'text-[#0081D5]' : 'text-slate-400'} /> {t.reports}
                </button>
            </nav>

            {/* Zone 3: Conflicts, Sync, Primary + New Class & Menu */}
            <div ref={menuAreaRef} className="flex items-center gap-1.5 sm:gap-2 order-2 sm:order-3 relative flex-shrink-0">
                {conflictCount > 0 && (
                    <button
                        type="button"
                        onClick={onJumpToConflict}
                        title={t.conflicts_found_hint}
                        className="flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums"
                    >
                        <AlertTriangle size={13} />
                        <span className="hidden md:inline">{conflictCount} {t.conflicts}</span>
                        <span className="md:hidden">{conflictCount}</span>
                    </button>
                )}

                {/* Sync dropdown */}
                <div className="relative">
                    <button
                        type="button"
                        onClick={() => setOpenMenu(m => m === 'sync' ? null : 'sync')}
                        title={syncStatusLabel}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                            syncStatus === 'conflict' || syncStatus === 'error'
                                ? 'border-rose-200 bg-rose-50 text-rose-700'
                                : !hasGoogleToken
                                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                                    : isSheetLinked && syncStatus === 'synced'
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                    >
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${syncDotColor}`} />
                        <span className="hidden lg:inline">{syncStatusLabel}</span>
                        <span className="lg:hidden">{lang === 'ja' ? '同期' : 'Sync'}</span>
                    </button>

                    {openMenu === 'sync' && (
                        <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 text-xs">
                            <div className="px-3.5 py-2 border-b border-slate-100">
                                <div className="font-semibold text-slate-900">
                                    {hasGoogleToken
                                        ? (googleEmail || (lang === 'ja' ? 'Google 接続済み' : 'Google connected'))
                                        : (lang === 'ja' ? 'Google 同期はオフラインです' : 'Google sync paused')}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">{syncStatusLabel}</div>
                            </div>

                            {!hasGoogleToken && (
                                <button
                                    type="button"
                                    onClick={() => { setOpenMenu(null); onReconnectGoogle(); }}
                                    className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left font-bold text-[#0081D5] hover:bg-[#0081D5]/10 transition-colors"
                                >
                                    <RefreshCw size={14} />
                                    <span>{lang === 'ja' ? 'Google にワンクリック再接続' : 'Reconnect Google (1 click)'}</span>
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={() => { setOpenMenu(null); onOpenSheets(); }}
                                className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left font-bold text-[#374355] hover:bg-[#EBEFF3] transition-colors"
                            >
                                <FileSpreadsheet size={15} className="text-[#0F9D58]" />
                                <div className="min-w-0 flex-1">
                                    <div>{t.sheets_btn}</div>
                                    <div className="text-[10px] font-medium text-[#53657D] truncate">
                                        {isSheetLinked ? (lang === 'ja' ? 'リンク済み' : 'Spreadsheet linked') : (lang === 'ja' ? '未リンク' : 'Not linked yet')}
                                    </div>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => { setOpenMenu(null); onOpenCalendarSync(); }}
                                className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left font-bold text-[#374355] hover:bg-[#EBEFF3] transition-colors"
                            >
                                <Calendar size={15} className="text-[#0081D5]" />
                                <div>
                                    <div>{t.gcal_btn}</div>
                                    <div className="text-[10px] font-medium text-[#53657D]">
                                        {lang === 'ja' ? 'レッスン予定をカレンダーへ反映' : 'Preview & push lesson events'}
                                    </div>
                                </div>
                            </button>
                        </div>
                    )}
                </div>

                {/* Primary Action: + New Class */}
                <button
                    type="button"
                    onClick={onNewClass}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0081D5] hover:bg-[#0070ba] text-white shadow-sm transition-colors whitespace-nowrap shrink-0"
                >
                    <Plus size={14} strokeWidth={2.5} />
                    <span className="hidden sm:inline">{t.add_class}</span>
                </button>

                {/* Tools / More menu */}
                <div className="relative">
                    <button
                        type="button"
                        onClick={() => setOpenMenu(m => m === 'tools' ? null : 'tools')}
                        title={lang === 'ja' ? 'ツール・設定' : 'Tools & settings'}
                        aria-label={lang === 'ja' ? 'ツール・設定' : 'Tools & settings'}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap shrink-0"
                    >
                        <MoreHorizontal size={15} />
                        <span className="hidden md:inline">{lang === 'ja' ? 'メニュー' : 'More'}</span>
                    </button>

                    {openMenu === 'tools' && (
                        <div className="absolute right-0 mt-1.5 w-60 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 text-xs">
                            <button
                                type="button"
                                onClick={() => { setOpenMenu(null); onOpenRollover(); }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left font-medium text-[#374355] hover:bg-[#EBEFF3]"
                            >
                                <CalendarPlus size={14} className="text-[#0081D5]" />
                                <span>{t.prepare_next_year}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => { setOpenMenu(null); onBackup(); }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left font-medium text-[#374355] hover:bg-[#EBEFF3]"
                            >
                                <Save size={14} className="text-[#53657D]" />
                                <span>{t.backup_data}</span>
                            </button>
                            <label className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left font-medium text-[#374355] hover:bg-[#EBEFF3] cursor-pointer">
                                <Upload size={14} className="text-[#53657D]" />
                                <span>{t.restore_data}</span>
                                <input
                                    type="file"
                                    accept=".json"
                                    onChange={(e) => { setOpenMenu(null); onRestore(e); }}
                                    className="hidden"
                                />
                            </label>
                            <div className="my-1 border-t border-[#EBEFF3]" />
                            <button
                                type="button"
                                onClick={() => { setOpenMenu(null); setLang(lang === 'en' ? 'ja' : 'en'); }}
                                className="w-full px-3.5 py-2 flex items-center justify-between text-left font-medium text-[#374355] hover:bg-[#EBEFF3]"
                            >
                                <span className="flex items-center gap-2.5">
                                    <Globe size={14} className="text-[#0081D5]" />
                                    <span>{lang === 'ja' ? '言語 (Language)' : 'Language'}</span>
                                </span>
                                <span className="font-bold text-[#0081D5]">{lang === 'en' ? 'EN → JP' : 'JP → EN'}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => { setOpenMenu(null); onOpenShortcuts(); }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left font-medium text-[#374355] hover:bg-[#EBEFF3]"
                            >
                                <Keyboard size={14} className="text-[#53657D]" />
                                <span>{t.shortcuts_title}</span>
                            </button>
                            <div className="my-1 border-t border-[#EBEFF3]" />
                            <button
                                type="button"
                                onClick={() => { setOpenMenu(null); onClear(); }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left font-medium text-[#D1335B] hover:bg-[#D1335B]/10"
                            >
                                <Trash2 size={14} />
                                <span>{t.clear_data}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => { setOpenMenu(null); onLock(); }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left font-medium text-[#53657D] hover:bg-[#EBEFF3]"
                            >
                                <Lock size={14} />
                                <span>{lang === 'ja' ? 'サインアウト' : 'Sign out'}</span>
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
};

export default function App() {
    const [currentView, setCurrentView] = useState<ViewState>('Planner');
    const [printingAppts, setPrintingAppts] = useState<Appointment[] | null>(null);
    const [isClearModalOpen, setIsClearModalOpen] = useState(false);
    const [isRolloverModalOpen, setIsRolloverModalOpen] = useState(false);
    const [isWizardOpen, setIsWizardOpen] = useState(false);
    const [isSheetsModalOpen, setIsSheetsModalOpen] = useState(false);
    const [isCalendarModalOpen, setIsCalendarModalOpen] = useState(false);
    const [pdfExportConfig, setPdfExportConfig] = useState<{ appts: Appointment[]; client?: ClientProfile } | null>(null);
    const [linkedSheet, setLinkedSheet] = useState<LinkedSheetInfo | null>(() => {
        try {
            const raw = safeStorageGet(SHEET_LINK_KEY);
            return raw ? (JSON.parse(raw) as LinkedSheetInfo) : null;
        } catch {
            return null;
        }
    });
    const [wizardTargetAppt, setWizardTargetAppt] = useState<Appointment | null>(null);
    const [plannerMode, setPlannerMode] = useState<'template' | 'weekByWeek'>('template');
    const [weekPattern, setWeekPattern] = useState<'all' | 'weekA' | 'weekB'>('all');
    const [selectedWeekIndex, setSelectedWeekIndex] = useState(0);
    const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
    const [weeklySearch, setWeeklySearch] = useState('');
    const [weeklyLocationFilter, setWeeklyLocationFilter] = useState<string>('all');
    const [weeklyTagFilter, setWeeklyTagFilter] = useState<string>('all');
    const [showSunday, setShowSunday] = useState(false);
    const [isWeeklyFiltersOpen, setIsWeeklyFiltersOpen] = useState(false);
    const weeklyFiltersRef = useRef<HTMLDivElement>(null);
    const [clearHolidays, setClearHolidays] = useState(false);

    useEffect(() => {
        if (!isWeeklyFiltersOpen) return;
        const onDown = (e: MouseEvent) => {
            if (!weeklyFiltersRef.current?.contains(e.target as Node)) {
                setIsWeeklyFiltersOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsWeeklyFiltersOpen(false);
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [isWeeklyFiltersOpen]);
    const [lang, setLang] = useState<Language>(() => {
        const saved = safeStorageGet(LANG_KEY);
        return saved === 'ja' ? 'ja' : 'en';
    });
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
    const toastTimerRef = useRef<number | null>(null);

    const [store, setStore] = useState<SchedulerStore>(loadInitialStore);
    const [messageTemplate, setMessageTemplate] = useState<string>(() =>
        Logic.migrateTemplate(safeStorageGet(TEMPLATE_KEY))
    );

    // App password access + Google Sheets OAuth & Two-Way Sync state (Sheets token lives strictly in memory)
    const [appUser, setAppUser] = useState<User | null>(null);
    const [googleUser, setGoogleUser] = useState<User | null>(null);
    const [googleToken, setGoogleToken] = useState<string | null>(null);
    const [isCheckingAuth, setIsCheckingAuth] = useState(true);
    const [needsAuth, setNeedsAuth] = useState(true);
    const [allowLocalSession, setAllowLocalSession] = useState(false);
    const [isPostLoginSheetsPrompt, setIsPostLoginSheetsPrompt] = useState(false);
    const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
    const [syncError, setSyncError] = useState<string | null>(null);

    const syncInFlightRef = useRef(false);
    const skipNextAutoPushRef = useRef(false);
    const storeRef = useRef(store);
    const templateRef = useRef(messageTemplate);
    const linkedSheetRef = useRef(linkedSheet);
    const tokenRef = useRef(googleToken);
    const syncStatusRef = useRef(syncStatus);
    const langRef = useRef(lang);

    useEffect(() => { storeRef.current = store; }, [store]);
    useEffect(() => { templateRef.current = messageTemplate; }, [messageTemplate]);
    useEffect(() => { linkedSheetRef.current = linkedSheet; }, [linkedSheet]);
    useEffect(() => { tokenRef.current = googleToken; }, [googleToken]);
    useEffect(() => { syncStatusRef.current = syncStatus; }, [syncStatus]);
    useEffect(() => { langRef.current = lang; }, [lang]);

    useEffect(() => {
        safeStorageSet(STORAGE_KEY_V4, JSON.stringify(store));
    }, [store]);

    useEffect(() => {
        safeStorageSet(LANG_KEY, lang);
    }, [lang]);

    useEffect(() => {
        if (linkedSheet) {
            safeStorageSet(SHEET_LINK_KEY, JSON.stringify(linkedSheet));
        } else {
            safeStorageRemove(SHEET_LINK_KEY);
        }
    }, [linkedSheet]);

    useEffect(() => {
        return () => {
            if (toastTimerRef.current !== null) {
                window.clearTimeout(toastTimerRef.current);
            }
        };
    }, []);

    useEffect(() => {
        const unsubscribe = initGoogleAuth(({ appUser: signedInAppUser, sheetsUser, accessToken }) => {
            setAppUser(signedInAppUser);
            setGoogleUser(sheetsUser);
            setGoogleToken(accessToken);
            setNeedsAuth(!accessToken);
            setIsCheckingAuth(false);

            if (!signedInAppUser) {
                setAllowLocalSession(false);
                setIsPostLoginSheetsPrompt(false);
                setIsSheetsModalOpen(false);
                setSyncStatus('idle');
                return;
            }

            if (accessToken) {
                setSyncError(null);
                setSyncStatus(prev => (prev === 'needs_auth' ? 'idle' : prev));
            } else if (linkedSheetRef.current?.autoSync) {
                setSyncStatus('needs_auth');
            }
        });
        return unsubscribe;
    }, []);

    const handleUnlocked = (user: User, accessToken?: string | null) => {
        setAppUser(user);
        setIsCheckingAuth(false);
        if (accessToken) {
            setGoogleUser(user);
            setGoogleToken(accessToken);
            setNeedsAuth(false);
            setAllowLocalSession(false);
            setSyncError(null);
            setSyncStatus(prev => (prev === 'needs_auth' ? 'idle' : prev));
        } else {
            // Email/password sign-in opens the scheduler directly without hijacking the screen with a second popup.
            setAllowLocalSession(true);
            setNeedsAuth(true);
        }
        setIsPostLoginSheetsPrompt(false);
    };

    const handleReconnectGoogle = async () => {
        try {
            const result = await googleSignIn();
            setAppUser(result.user);
            setGoogleUser(result.user);
            setGoogleToken(result.accessToken);
            setNeedsAuth(false);
            setAllowLocalSession(false);
            setSyncError(null);
            setSyncStatus(prev => (prev === 'needs_auth' ? 'idle' : prev));
            showToast(lang === 'ja' ? 'Google アカウントに再接続しました' : 'Reconnected to Google', 'success');
        } catch {
            showToast(lang === 'ja' ? '接続がキャンセルされました' : 'Google sign-in was cancelled', 'error');
        }
    };

    const handleLockApp = async () => {
        try {
            await appSignOut();
        } catch {
            clearAccessToken();
        }
        setAppUser(null);
        setGoogleUser(null);
        setGoogleToken(null);
        setNeedsAuth(true);
        setAllowLocalSession(false);
        setIsPostLoginSheetsPrompt(false);
        setIsSheetsModalOpen(false);
        setPrintingAppts(null);
        setSyncStatus('idle');
        setSyncError(null);
    };

    const handleGoogleAuthChange = (u: User | null, tok: string | null) => {
        setGoogleUser(u);
        setGoogleToken(tok);
        setNeedsAuth(!tok);
        if (!tok) {
            setSyncStatus(linkedSheetRef.current?.autoSync ? 'needs_auth' : 'idle');
        } else {
            setSyncError(null);
            setIsPostLoginSheetsPrompt(false);
            if (syncStatus === 'needs_auth') setSyncStatus('idle');
        }
    };

    const handleApplyPulledData = (
        years: Record<string, AcademicYearData>,
        scope: 'all' | 'active',
        opts?: { messageTemplate?: string; activeYear?: number; hash?: string; clients?: ClientProfile[] }
    ) => {
        skipNextAutoPushRef.current = true;
        setStore(prev => {
            if (scope === 'active') {
                const key = String(prev.activeYear);
                const pulledActive = years[key] || { appointments: [], personalHolidays: {}, events: [] };
                return {
                    ...prev,
                    years: {
                        ...prev.years,
                        [key]: {
                            appointments: pulledActive.appointments.map(Logic.sanitizeAppointment),
                            personalHolidays: { ...pulledActive.personalHolidays },
                            events: (pulledActive.events || []).map(Logic.sanitizeCalendarEvent).filter(ev => ev.startDate)
                        }
                    },
                    clients: Array.isArray(opts?.clients) && opts.clients.length > 0
                        ? opts.clients.map(Logic.sanitizeClientProfile).filter(c => c.name)
                        : prev.clients
                };
            }

            const cleanedYears: Record<string, AcademicYearData> = {};
            Object.entries(years).forEach(([yearKey, yearData]) => {
                cleanedYears[yearKey] = {
                    appointments: (yearData.appointments || []).map(Logic.sanitizeAppointment),
                    personalHolidays: { ...(yearData.personalHolidays || {}) },
                    events: (yearData.events || []).map(Logic.sanitizeCalendarEvent).filter(ev => ev.startDate)
                };
            });

            if (Object.keys(cleanedYears).length === 0) return prev;
            const preferredYear = opts?.activeYear && cleanedYears[String(opts.activeYear)]
                ? opts.activeYear
                : prev.activeYear;
            const nextActiveYear = cleanedYears[String(preferredYear)]
                ? preferredYear
                : Number(Object.keys(cleanedYears).sort()[0]) || prev.activeYear;

            return {
                version: 'v4',
                activeYear: nextActiveYear,
                years: cleanedYears,
                clients: Array.isArray(opts?.clients)
                    ? opts.clients.map(Logic.sanitizeClientProfile).filter(c => c.name)
                    : (prev.clients || [])
            };
        });

        if (scope === 'all' && opts?.messageTemplate !== undefined) {
            setMessageTemplate(Logic.migrateTemplate(opts.messageTemplate));
        }

        setSyncStatus('synced');
        setSyncError(null);
    };

    const runTwoWaySync = async () => {
        const currentToken = tokenRef.current;
        const currentLink = linkedSheetRef.current;
        if (!currentToken || !currentLink?.spreadsheetId) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        if (syncInFlightRef.current) return;

        syncInFlightRef.current = true;
        setSyncStatus('syncing');
        setSyncError(null);

        const tNow = CONSTANTS.TRANSLATIONS[langRef.current];
        try {
            const meta = await fetchSpreadsheetMetadata(currentLink.spreadsheetId, currentToken);
            const pulled = await pullYearsFromSheet(meta, currentToken);
            const currentStore = storeRef.current;
            const currentTemplate = templateRef.current;

            const localHash = computeSyncFingerprint(currentStore.years, currentTemplate, currentStore.clients || []);
            const remoteHash = pulled.fingerprint;
            const baseHash = currentLink.lastSyncedHash;
            const remoteHasData = pulled.classCount > 0 || pulled.personalHolidayCount > 0 || pulled.messageTemplate !== undefined;

            const markDone = (hash: string) => {
                const nowIso = new Date().toLocaleString(langRef.current === 'ja' ? 'ja-JP' : 'en-US');
                setLinkedSheet(prev => prev ? {
                    ...prev,
                    title: meta.title,
                    spreadsheetUrl: meta.spreadsheetUrl,
                    lastSynced: nowIso,
                    lastSyncedHash: hash
                } : prev);
                setSyncStatus('synced');
            };

            // Already in exact sync
            if (localHash === remoteHash) {
                markDone(remoteHash);
                return;
            }

            // First sync with this sheet (no prior baseline hash)
            if (!baseHash) {
                if (!remoteHasData) {
                    const pushed = await pushStoreToSheet(meta, currentStore, 'all', currentToken, currentTemplate);
                    markDone(pushed.fingerprint);
                } else {
                    setSyncStatus('conflict');
                    showToast(tNow.sheets_auto_conflict_toast, 'error', 4000);
                }
                return;
            }

            const localChanged = localHash !== baseHash;
            const remoteChanged = remoteHash !== baseHash;

            if (localChanged && !remoteChanged) {
                // Only app changed -> safe automatic backup push
                const pushed = await pushStoreToSheet(meta, currentStore, 'all', currentToken, currentTemplate);
                markDone(pushed.fingerprint);
            } else if (!localChanged && remoteChanged) {
                // Only Google Sheet changed -> safe automatic pull into app
                handleApplyPulledData(pulled.years, 'all', {
                    messageTemplate: pulled.messageTemplate,
                    activeYear: pulled.activeYear,
                    clients: pulled.clients,
                    hash: remoteHash
                });
                markDone(remoteHash);
                showToast(tNow.sheets_auto_pulled_toast, 'success', 3500);
            } else if (localChanged && remoteChanged) {
                // Both sides changed -> pause safely and let user pick
                setSyncStatus('conflict');
                showToast(tNow.sheets_auto_conflict_toast, 'error', 4500);
            } else {
                setSyncStatus('synced');
            }
        } catch (err) {
            if (err instanceof SheetsApiError && err.status === 401) {
                clearAccessToken();
                setGoogleToken(null);
                setNeedsAuth(true);
                setSyncStatus('needs_auth');
                setSyncError(tNow.sheets_reauth_notice);
            } else {
                setSyncStatus('error');
                setSyncError(err instanceof Error ? err.message : 'Sync failed.');
            }
        } finally {
            syncInFlightRef.current = false;
        }
    };

    // Debounced auto-push whenever local data changes while Two-Way Auto-Sync is ON
    useEffect(() => {
        if (!linkedSheet?.autoSync || !googleToken) return;
        if (skipNextAutoPushRef.current) {
            skipNextAutoPushRef.current = false;
            return;
        }
        if (syncStatusRef.current === 'conflict') return;

        const timer = setTimeout(() => {
            if (linkedSheetRef.current?.autoSync && tokenRef.current && syncStatusRef.current !== 'conflict') {
                runTwoWaySync();
            }
        }, 2500);

        return () => clearTimeout(timer);
    }, [store, messageTemplate, linkedSheet?.autoSync, googleToken]);

    // Check Google Sheet for external edits on tab focus & every 60s when Auto-Sync is ON
    useEffect(() => {
        if (!linkedSheet?.autoSync || !googleToken) return;

        const handleFocus = () => {
            if (document.visibilityState === 'visible' && syncStatusRef.current !== 'conflict') {
                runTwoWaySync();
            }
        };

        window.addEventListener('focus', handleFocus);
        window.addEventListener('online', handleFocus);
        document.addEventListener('visibilitychange', handleFocus);
        const intervalId = window.setInterval(() => {
            if (document.visibilityState === 'visible' && syncStatusRef.current !== 'conflict') {
                runTwoWaySync();
            }
        }, 60000);

        return () => {
            window.removeEventListener('focus', handleFocus);
            window.removeEventListener('online', handleFocus);
            document.removeEventListener('visibilitychange', handleFocus);
            window.clearInterval(intervalId);
        };
    }, [linkedSheet?.autoSync, linkedSheet?.spreadsheetId, googleToken]);

    useEffect(() => {
        safeStorageSet(TEMPLATE_KEY, messageTemplate);
    }, [messageTemplate]);

    const showToast = useCallback((message: string, type: 'success' | 'error' = 'success', durationMs = 3000) => {
        if (toastTimerRef.current !== null) {
            window.clearTimeout(toastTimerRef.current);
        }
        setToast({ message, type });
        toastTimerRef.current = window.setTimeout(() => {
            setToast(null);
            toastTimerRef.current = null;
        }, durationMs);
    }, []);

    const activeYear = store.activeYear;
    const activeYearData: AcademicYearData = store.years[String(activeYear)] || {
        appointments: [],
        personalHolidays: {},
        events: []
    };
    const appointments = activeYearData.appointments;
    const personalHolidays = activeYearData.personalHolidays;
    const events = activeYearData.events || [];
    const clients = useMemo(() => store.clients || [], [store.clients]);
    const effectiveHolidays = useMemo(() => {
        // Keep the global client blackout rules engine synchronized before any child view calculates lesson dates
        Logic.setActiveClients(clients);
        // Return a fresh object reference whenever clients changes so dependent memos recompute immediately
        return { ...Logic.getEffectiveHolidays(personalHolidays, events) };
    }, [personalHolidays, events, clients]);

    useEffect(() => {
        setWeeklySearch('');
        setWeeklyLocationFilter('all');
        setWeeklyTagFilter('all');
        const weeks = Logic.getAcademicYearWeeks(activeYear);
        const todayStr = Logic.formatDateStr(new Date());
        const yearMin = `${activeYear}-04-01`;
        const yearMax = `${activeYear + 1}-03-31`;
        if (todayStr >= yearMin && todayStr <= yearMax) {
            setSelectedWeekIndex(Logic.getWeekIndexForDate(todayStr, weeks));
        } else {
            setSelectedWeekIndex(0);
        }
    }, [activeYear]);

    const openWizard = (appt?: Appointment | null) => {
        setWizardTargetAppt(appt || null);
        setIsWizardOpen(true);
    };

    const handleWizardApplyBatch = (appts: Appointment[], jumpToDate?: string) => {
        if (appts.length === 0) return;
        const cleanList = appts.map(a => Logic.sanitizeAppointment(a));
        const cleanById = new Map(cleanList.map(a => [a.id, a]));

        updateActiveYearData(prev => {
            const existingIds = new Set(prev.appointments.map(a => a.id));
            const updated = prev.appointments.map(a => cleanById.get(a.id) || a);
            const added = cleanList.filter(a => !existingIds.has(a.id));
            return {
                ...prev,
                appointments: [...updated, ...added]
            };
        });
        setIsWizardOpen(false);
        setWizardTargetAppt(null);

        if (cleanList.length === 1) {
            const only = cleanList[0];
            const count = Logic.getAnnualLessonDates(only, effectiveHolidays, activeYear).length;
            showToast(`${CONSTANTS.TRANSLATIONS[lang].wizard_applied_toast} ${only.title} (${count}/${only.targetLessons})`);
        } else {
            const first = cleanList[0];
            const count = Logic.getAnnualLessonDates(first, effectiveHolidays, activeYear).length;
            showToast(`${CONSTANTS.TRANSLATIONS[lang].wizard_applied_toast} ${cleanList.length} ${CONSTANTS.TRANSLATIONS[lang].wizard_series_badge} (${count}/${first.targetLessons})`);
        }

        if (jumpToDate) {
            const weeks = Logic.getAcademicYearWeeks(activeYear);
            setSelectedWeekIndex(Logic.getWeekIndexForDate(jumpToDate, weeks));
            setPlannerMode('weekByWeek');
            setCurrentView('Planner');
        }
    };

    const handleWizardApply = (appt: Appointment, jumpToDate?: string) => {
        handleWizardApplyBatch([appt], jumpToDate);
    };

    const availableYears = useMemo(() => {
        return Object.keys(store.years)
            .map(Number)
            .filter(y => !isNaN(y))
            .sort((a, b) => a - b);
    }, [store.years]);

    const updateActiveYearData = (updater: (prev: AcademicYearData) => AcademicYearData) => {
        setStore(prev => {
            const key = String(prev.activeYear);
            const current: AcademicYearData = prev.years[key] || { appointments: [], personalHolidays: {} };
            return {
                ...prev,
                years: {
                    ...prev.years,
                    [key]: updater(current)
                }
            };
        });
    };

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingAppt, setEditingAppt] = useState<Appointment | null>(null);
    const calendarRef = useRef<HTMLDivElement>(null);

    const appointmentStats = useMemo(() => {
        const stats: Record<string, any[]> = {};
        appointments.forEach(a => {
            stats[a.id] = Logic.getAnnualLessonDates(a, effectiveHolidays, activeYear);
        });
        return stats;
    }, [appointments, effectiveHolidays, activeYear]);

    const allTags = useMemo(() => {
        const set = new Set<string>();
        appointments.forEach(a => {
            (a.tags || []).forEach(tag => {
                const clean = tag.trim();
                if (clean) set.add(clean);
            });
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [appointments]);

    const weeklyLocations = useMemo(() => {
        const set = new Set<string>();
        let hasEmpty = false;
        appointments.forEach(a => {
            const loc = (a.location || '').trim();
            if (loc) set.add(loc);
            else hasEmpty = true;
        });
        return { values: Array.from(set).sort((a, b) => a.localeCompare(b)), hasEmpty };
    }, [appointments]);

    const hasWeeklyFilter = weeklySearch.trim() !== '' || weeklyLocationFilter !== 'all' || weeklyTagFilter !== 'all';

    const filteredWeeklyAppointments = useMemo(() => {
        if (!hasWeeklyFilter) return appointments;
        const q = weeklySearch.trim().toLowerCase();
        return appointments.filter(appt => {
            if (weeklyLocationFilter === '__none__') {
                if ((appt.location || '').trim() !== '') return false;
            } else if (weeklyLocationFilter !== 'all') {
                if ((appt.location || '').trim() !== weeklyLocationFilter) return false;
            }

            if (weeklyTagFilter === '__none__') {
                if ((appt.tags || []).length > 0) return false;
            } else if (weeklyTagFilter !== 'all') {
                if (!(appt.tags || []).some(tg => tg.trim().toLowerCase() === weeklyTagFilter.toLowerCase())) return false;
            }

            if (q) {
                const haystack = [
                    appt.title || '',
                    appt.location || '',
                    ...(appt.tags || []),
                    ...(appt.roster || []),
                    ...(appt.textbooks || [])
                ].join(' ').toLowerCase();
                if (!haystack.includes(q)) return false;
            }
            return true;
        });
    }, [appointments, hasWeeklyFilter, weeklySearch, weeklyLocationFilter, weeklyTagFilter]);

    const handleSave = (appt: Appointment) => {
        const cleanAppt = Logic.sanitizeAppointment(appt);
        updateActiveYearData(prev => {
            const exists = prev.appointments.some(a => a.id === cleanAppt.id);
            return {
                ...prev,
                appointments: exists
                    ? prev.appointments.map(a => a.id === cleanAppt.id ? cleanAppt : a)
                    : [...prev.appointments, cleanAppt]
            };
        });
        setIsModalOpen(false);
    };

    const handleDelete = (id: string) => {
        updateActiveYearData(prev => ({
            ...prev,
            appointments: prev.appointments.filter(a => a.id !== id)
        }));
        setIsModalOpen(false);
    };

    const handleBulkDelete = (ids: string[]) => {
        const idSet = new Set(ids);
        updateActiveYearData(prev => ({
            ...prev,
            appointments: prev.appointments.filter(a => !idSet.has(a.id))
        }));
        showToast(`${ids.length} ${CONSTANTS.TRANSLATIONS[lang].classes_deleted_toast}`, 'success');
    };

    const handleDuplicate = (appt: Appointment) => {
        const copy: Appointment = Logic.sanitizeAppointment({
            ...appt,
            id: Math.random().toString(36).slice(2, 11),
            title: appt.title ? `${appt.title} (Copy)` : ''
        });
        updateActiveYearData(prev => ({
            ...prev,
            appointments: [...prev.appointments, copy]
        }));
        showToast(CONSTANTS.TRANSLATIONS[lang].class_duplicated_toast, 'success');
    };

    const handleUpsertHolidays = (entries: Record<string, string>) => {
        const count = Object.keys(entries).length;
        if (count === 0) return;
        updateActiveYearData(prev => ({
            ...prev,
            personalHolidays: { ...prev.personalHolidays, ...entries }
        }));
        showToast(`${count} ${CONSTANTS.TRANSLATIONS[lang].days_added_toast}`, 'success');
    };

    const handleEditHoliday = (oldDate: string, newDate: string, label: string) => {
        updateActiveYearData(prev => {
            const next = { ...prev.personalHolidays };
            if (oldDate !== newDate) {
                delete next[oldDate];
            }
            next[newDate] = label;
            return { ...prev, personalHolidays: next };
        });
        showToast(CONSTANTS.TRANSLATIONS[lang].holiday_updated_toast, 'success');
    };

    const handleDeleteHolidays = (dates: string[]) => {
        if (dates.length === 0) return;
        updateActiveYearData(prev => {
            const next = { ...prev.personalHolidays };
            dates.forEach(d => delete next[d]);
            return { ...prev, personalHolidays: next };
        });
        showToast(`${dates.length} ${CONSTANTS.TRANSLATIONS[lang].holiday_deleted_toast}`, 'success');
    };

    const handleUpsertEvent = (ev: CalendarEvent) => {
        const clean = Logic.sanitizeCalendarEvent(ev);
        if (!clean.startDate) return;
        updateActiveYearData(prev => {
            const list = prev.events || [];
            const exists = list.some(item => item.id === clean.id);
            return {
                ...prev,
                events: exists
                    ? list.map(item => item.id === clean.id ? clean : item)
                    : [...list, clean]
            };
        });
        showToast(CONSTANTS.TRANSLATIONS[lang].event_added_toast, 'success');
    };

    const handleDeleteEvent = (id: string) => {
        updateActiveYearData(prev => ({
            ...prev,
            events: (prev.events || []).filter(item => item.id !== id)
        }));
        showToast(CONSTANTS.TRANSLATIONS[lang].event_deleted_toast, 'success');
    };

    const handleSlotClick = useCallback((dayIndex: number, hour: number, minute: number) => {
        const newAppt: Appointment = {
            id: Math.random().toString(36).slice(2, 11),
            title: '', location: '', frequency: 'Weekly', targetLessons: 35,
            completedLessons: 0,
            daysOfWeek: [dayIndex],
            startHour: hour, startMinute: minute,
            durationMinutes: 45, roster: [], textbooks: [], observeSummerVacation: false,
            excludedDates: [], additionalDates: [], substituteDates: []
        };
        setEditingAppt(newAppt);
        setIsModalOpen(true);
    }, []);

    const handleOpenEditAppt = useCallback((appt: Appointment) => {
        setEditingAppt(appt);
        setIsModalOpen(true);
    }, []);

    const handleToggleHoliday = (dateStr: string) => {
        updateActiveYearData(prev => {
            const next = { ...prev.personalHolidays };
            if (next[dateStr]) {
                delete next[dateStr];
            } else {
                next[dateStr] = "Personal Holiday";
            }
            return { ...prev, personalHolidays: next };
        });
    };

    const handleDragDrop = useCallback((e: React.DragEvent, targetDayIndex: number) => {
        e.preventDefault();
        const id = e.dataTransfer.getData("text/plain");
        if (!id) return;

        // onDrop is attached directly to the grid container in DayColumn, so no header offset needed
        const rect = e.currentTarget.getBoundingClientRect();
        const offsetY = e.clientY - rect.top;
        if (offsetY < 0) return;

        const totalMinutes = Math.floor((offsetY / CONSTANTS.PIXELS_PER_HOUR) * 60);
        const snappedMinutes = Math.round(totalMinutes / CONSTANTS.SNAP_MINUTES) * CONSTANTS.SNAP_MINUTES;
        const startHour = CONSTANTS.START_HOUR + Math.floor(snappedMinutes / 60);
        const startMinute = snappedMinutes % 60;

        if (startHour >= CONSTANTS.END_HOUR) return;

        updateActiveYearData(prev => ({
            ...prev,
            appointments: prev.appointments.map(appt => {
                if (appt.id !== id) return appt;
                const newDays = appt.daysOfWeek.length === 1 ? [targetDayIndex] : [...appt.daysOfWeek];
                if (appt.dayTimes && appt.daysOfWeek.length > 1 && appt.daysOfWeek.includes(targetDayIndex)) {
                    const prevEff = Logic.getEffectiveTime(appt, targetDayIndex);
                    return {
                        ...appt,
                        dayTimes: {
                            ...appt.dayTimes,
                            [targetDayIndex]: {
                                startHour,
                                startMinute,
                                durationMinutes: prevEff.durationMinutes
                            }
                        },
                        daysOfWeek: newDays
                    };
                }
                return {
                    ...appt,
                    startHour,
                    startMinute,
                    daysOfWeek: newDays
                };
            })
        }));
    }, []);

    const handleRolloverConfirm = (config: {
        sourceYear: number;
        targetYear: number;
        selectedIds: string[];
        keepRosters: boolean;
        keepTextbooks: boolean;
        includeObon: boolean;
        includeWinter: boolean;
        copyFixedHolidays: boolean;
        replaceExisting: boolean;
    }) => {
        setStore(prev => {
            const sourceData = prev.years[String(config.sourceYear)] || { appointments: [], personalHolidays: {} };
            const existingTarget = prev.years[String(config.targetYear)] || { appointments: [], personalHolidays: {} };

            const selectedSet = new Set(config.selectedIds);
            const rolledAppointments = sourceData.appointments
                .filter(a => selectedSet.has(a.id))
                .map(a => Logic.rolloverAppointment(a, {
                    keepRosters: config.keepRosters,
                    keepTextbooks: config.keepTextbooks
                }));

            const generatedHolidays = Logic.getDefaultPersonalHolidays(config.targetYear, {
                includeObon: config.includeObon,
                includeWinter: config.includeWinter,
                sourceHolidays: sourceData.personalHolidays,
                copyFixedDates: config.copyFixedHolidays
            });

            const nextAppointments = config.replaceExisting
                ? rolledAppointments
                : [...existingTarget.appointments, ...rolledAppointments];

            const nextHolidays = config.replaceExisting
                ? generatedHolidays
                : { ...generatedHolidays, ...existingTarget.personalHolidays };

            return {
                ...prev,
                activeYear: config.targetYear,
                years: {
                    ...prev.years,
                    [String(config.targetYear)]: {
                        appointments: nextAppointments,
                        personalHolidays: nextHolidays,
                        events: config.replaceExisting ? [] : (existingTarget.events || [])
                    }
                }
            };
        });

        setIsRolloverModalOpen(false);
        showToast(
            `${Logic.formatAcademicYear(config.targetYear)} ready (${config.selectedIds.length} ${CONSTANTS.TRANSLATIONS[lang].classes_count.toLowerCase()})`,
            'success'
        );
    };

    const weeksCanOverlap = (weeksA: number[], weeksB: number[]): boolean => {
        return weeksA.some(w => weeksB.includes(w));
    };

    const getDayConflictSet = (dayAppts: Appointment[], dayIdx: number): Set<string> => {
        const conflictIds = new Set<string>();
        const active = dayAppts.filter(a => !a.isSubstitute);
        for (let i = 0; i < active.length; i++) {
            const a = active[i];
            const ta = Logic.getEffectiveTime(a, dayIdx);
            const aStart = ta.startHour * 60 + ta.startMinute;
            const aEnd = aStart + ta.durationMinutes;
            const aWeeks = Logic.getEffectiveWeeksOfMonth(a, dayIdx);
            for (let j = i + 1; j < active.length; j++) {
                const b = active[j];
                const tb = Logic.getEffectiveTime(b, dayIdx);
                const bStart = tb.startHour * 60 + tb.startMinute;
                const bEnd = bStart + tb.durationMinutes;
                if (aStart < bEnd && bStart < aEnd) {
                    const bWeeks = Logic.getEffectiveWeeksOfMonth(b, dayIdx);
                    if (weeksCanOverlap(aWeeks, bWeeks)) {
                        conflictIds.add(a.id);
                        conflictIds.add(b.id);
                    }
                }
            }
        }
        return conflictIds;
    };

    const filteredByDay = useMemo(() => {
        const buckets: Appointment[][] = Array.from({ length: 7 }, () => []);
        filteredWeeklyAppointments.forEach(a => {
            (a.daysOfWeek || []).forEach(d => {
                if (d < 0 || d >= 7) return;
                const weeks = Logic.getEffectiveWeeksOfMonth(a, d);
                if (weekPattern === 'weekA' && !weeks.includes(1) && !weeks.includes(3)) return;
                if (weekPattern === 'weekB' && !weeks.includes(2) && !weeks.includes(4)) return;
                buckets[d].push(a);
            });
        });
        return buckets;
    }, [filteredWeeklyAppointments, weekPattern]);

    const dayLayouts = useMemo(() => {
        return filteredByDay.map((dayAppts, dayIdx) => Logic.calculateLayout(dayAppts, dayIdx));
    }, [filteredByDay]);

    const dayConflictIds = useMemo(() => {
        return filteredByDay.map((dayAppts, dayIdx) => getDayConflictSet(dayAppts, dayIdx));
    }, [filteredByDay]);

    const conflictCount = useMemo(() => {
        const byDay: Appointment[][] = Array.from({ length: 7 }, () => []);
        appointments.forEach(a => {
            (a.daysOfWeek || []).forEach(d => {
                if (d >= 0 && d < 7) byDay[d].push(a);
            });
        });
        const uniqueIds = new Set<string>();
        byDay.forEach((dayAppts, dayIdx) => {
            getDayConflictSet(dayAppts, dayIdx).forEach(id => uniqueIds.add(id));
        });
        return uniqueIds.size;
    }, [appointments]);

    const handleJumpToFirstConflict = () => {
        const weeks = Logic.getAcademicYearWeeks(activeYear);
        const scheduleMap = Logic.buildScheduleMapByDate(appointments, effectiveHolidays, activeYear);
        let firstConflictDate: string | null = null;
        Array.from(scheduleMap.keys()).sort().some(dateStr => {
            const entries = scheduleMap.get(dateStr) || [];
            if (entries.length >= 2 && Logic.getDateConflictPairs(entries, Logic.parseLocalDate(dateStr).getDay()).size > 0) {
                firstConflictDate = dateStr;
                return true;
            }
            return false;
        });
        if (firstConflictDate) {
            setSelectedWeekIndex(Logic.getWeekIndexForDate(firstConflictDate, weeks));
        }
        setPlannerMode('weekByWeek');
        setCurrentView('Planner');
    };

    // Global keyboard shortcuts (disabled when locked or typing in form fields)
    useEffect(() => {
        if (!appUser) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            const target = e.target as HTMLElement | null;
            const tag = target?.tagName;
            const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;

            if (e.key === 'Escape') {
                if (pdfExportConfig) setPdfExportConfig(null);
                else if (isShortcutsOpen) setIsShortcutsOpen(false);
                else if (isModalOpen) setIsModalOpen(false);
                else if (isWizardOpen) { setIsWizardOpen(false); setWizardTargetAppt(null); }
                else if (isSheetsModalOpen) { setIsSheetsModalOpen(false); setIsPostLoginSheetsPrompt(false); }
                else if (isCalendarModalOpen) setIsCalendarModalOpen(false);
                else if (isRolloverModalOpen) setIsRolloverModalOpen(false);
                else if (isClearModalOpen) setIsClearModalOpen(false);
                return;
            }

            if (isTyping) return;
            if (printingAppts) return;

            const anyModalOpen = Boolean(pdfExportConfig) || isModalOpen || isWizardOpen || isSheetsModalOpen || isCalendarModalOpen || isRolloverModalOpen || isClearModalOpen || isShortcutsOpen;

            if (e.key === '?') {
                e.preventDefault();
                setIsShortcutsOpen(v => !v);
                return;
            }

            if (anyModalOpen) return;

            if (e.key === '1') {
                setCurrentView('Planner');
            } else if (e.key === '2') {
                setCurrentView('Calendar');
            } else if (e.key === '3') {
                setCurrentView('Reports');
            } else if (e.key === 'w' || e.key === 'W') {
                openWizard(null);
            } else if (e.key === 't' || e.key === 'T') {
                const weeks = Logic.getAcademicYearWeeks(activeYear);
                const todayStr = Logic.formatDateStr(new Date());
                if (todayStr >= `${activeYear}-04-01` && todayStr <= `${activeYear + 1}-03-31`) {
                    setSelectedWeekIndex(Logic.getWeekIndexForDate(todayStr, weeks));
                    setPlannerMode('weekByWeek');
                    setCurrentView('Planner');
                }
            } else if (currentView === 'Planner' && plannerMode === 'weekByWeek') {
                const weeks = Logic.getAcademicYearWeeks(activeYear);
                if (e.key === 'ArrowLeft') {
                    setSelectedWeekIndex(i => Math.max(0, i - 1));
                } else if (e.key === 'ArrowRight') {
                    setSelectedWeekIndex(i => Math.min(weeks.length - 1, i + 1));
                }
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [
        appUser,
        activeYear,
        currentView,
        plannerMode,
        printingAppts,
        isModalOpen,
        isWizardOpen,
        isSheetsModalOpen,
        isCalendarModalOpen,
        isRolloverModalOpen,
        isClearModalOpen,
        isShortcutsOpen,
        pdfExportConfig
    ]);

    const handleBackup = () => {
        const data = {
            version: 'v4',
            activeYear: store.activeYear,
            years: store.years,
            clients: store.clients || [],
            messageTemplate,
            date: new Date().toISOString()
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `yearly_scheduler_backup_${Logic.formatDateStr(new Date())}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast(CONSTANTS.TRANSLATIONS[lang].all_years_backed_up, 'success');
    };

    const handleRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const data = JSON.parse(event.target?.result as string);

                // Multi-year v4 backup
                if (data.years && typeof data.years === 'object') {
                    const nextYears: Record<string, AcademicYearData> = {};
                    Object.entries(data.years).forEach(([yearKey, yearVal]: [string, any]) => {
                        nextYears[yearKey] = {
                            appointments: Array.isArray(yearVal?.appointments)
                                ? yearVal.appointments.map(Logic.sanitizeAppointment)
                                : [],
                            personalHolidays: yearVal?.personalHolidays || {},
                            events: Array.isArray(yearVal?.events)
                                ? yearVal.events.map(Logic.sanitizeCalendarEvent).filter((ev: CalendarEvent) => ev.startDate)
                                : []
                        };
                    });
                    const nextActiveYear = typeof data.activeYear === 'number' && nextYears[String(data.activeYear)]
                        ? data.activeYear
                        : Number(Object.keys(nextYears).sort()[0]) || CONSTANTS.DEFAULT_ACADEMIC_YEAR;

                    setStore({
                        version: 'v4',
                        activeYear: nextActiveYear,
                        years: nextYears,
                        clients: Array.isArray(data.clients)
                            ? data.clients.map(Logic.sanitizeClientProfile).filter((c: ClientProfile) => c.name)
                            : []
                    });
                    if (typeof data.messageTemplate === 'string') {
                        setMessageTemplate(Logic.migrateTemplate(data.messageTemplate));
                    }
                    showToast(CONSTANTS.TRANSLATIONS[lang].restore_success, 'success');
                    return;
                }

                // Legacy single-year v3 backup -> import into active year
                if (Array.isArray(data.appointments)) {
                    updateActiveYearData(prev => ({
                        appointments: data.appointments.map(Logic.sanitizeAppointment),
                        personalHolidays: data.personalHolidays || prev.personalHolidays
                    }));
                    showToast(CONSTANTS.TRANSLATIONS[lang].restore_success, 'success');
                    return;
                }

                showToast(CONSTANTS.TRANSLATIONS[lang].restore_error, 'error');
            } catch {
                showToast(CONSTANTS.TRANSLATIONS[lang].restore_error, 'error');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    const handleClearData = () => {
        updateActiveYearData(prev => ({
            appointments: [],
            personalHolidays: clearHolidays ? {} : prev.personalHolidays,
            events: clearHolidays ? [] : (prev.events || [])
        }));
        setIsClearModalOpen(false);
    };

    const handleUpsertClient = useCallback((client: ClientProfile, assignedClassIds: string[]) => {
        const cleanClient = Logic.sanitizeClientProfile(client);
        const assignedSet = new Set(assignedClassIds);
        setStore(prev => {
            const existing = prev.clients || [];
            const exists = existing.some(c => c.id === cleanClient.id);
            const nextClients = exists
                ? existing.map(c => (c.id === cleanClient.id ? cleanClient : c))
                : [...existing, cleanClient];

            const quotaMap = new Map((cleanClient.programQuotas || []).map(q => [q.id, q.annualLessons]));
            const yearKey = String(prev.activeYear);
            const yearData = prev.years[yearKey] || { appointments: [], personalHolidays: {}, events: [] };
            const nextAppts = yearData.appointments.map(a => {
                if (assignedSet.has(a.id)) {
                    const matchedTarget = a.programId ? quotaMap.get(a.programId) : undefined;
                    if (matchedTarget !== undefined) {
                        return a.clientId === cleanClient.id && a.targetLessons === matchedTarget
                            ? a
                            : { ...a, clientId: cleanClient.id, targetLessons: matchedTarget };
                    }
                    const nextAppt = { ...a, clientId: cleanClient.id };
                    if (a.clientId === cleanClient.id && a.programId) {
                        delete nextAppt.programId;
                    }
                    return nextAppt;
                }
                if (a.clientId === cleanClient.id) {
                    const copy = { ...a };
                    delete copy.clientId;
                    delete copy.programId;
                    return copy;
                }
                return a;
            });

            return {
                ...prev,
                clients: nextClients,
                years: {
                    ...prev.years,
                    [yearKey]: {
                        ...yearData,
                        appointments: nextAppts
                    }
                }
            };
        });
    }, []);

    const handleUpdateClientCalendar = useCallback((clientId: string, calendarId: string, calendarName: string) => {
        setStore(prev => ({
            ...prev,
            clients: (prev.clients || []).map(c =>
                c.id === clientId
                    ? { ...c, googleCalendarId: calendarId, googleCalendarName: calendarName }
                    : c
            )
        }));
    }, []);

    const handleBulkUpdateAppointments = useCallback((updatedList: Appointment[]) => {
        if (updatedList.length === 0) return;
        const map = new Map(updatedList.map(a => [a.id, Logic.sanitizeAppointment(a)]));
        setStore(prev => {
            const yearKey = String(prev.activeYear);
            const yearData = prev.years[yearKey] || { appointments: [], personalHolidays: {}, events: [] };
            return {
                ...prev,
                years: {
                    ...prev.years,
                    [yearKey]: {
                        ...yearData,
                        appointments: yearData.appointments.map(a => map.get(a.id) || a)
                    }
                }
            };
        });
    }, []);

    const handleDeleteClient = useCallback((clientId: string) => {
        setStore(prev => {
            const nextClients = (prev.clients || []).filter(c => c.id !== clientId);
            const nextYears: Record<string, AcademicYearData> = {};
            Object.entries(prev.years).forEach(([yearKey, yearData]) => {
                nextYears[yearKey] = {
                    ...yearData,
                    appointments: yearData.appointments.map(a => {
                        if (a.clientId !== clientId) return a;
                        const copy = { ...a };
                        delete copy.clientId;
                        return copy;
                    })
                };
            });
            return {
                ...prev,
                clients: nextClients,
                years: nextYears
            };
        });
    }, []);

    const t = CONSTANTS.TRANSLATIONS[lang];

    if (isCheckingAuth) {
        return (
            <div className="min-h-screen w-full bg-[#EBEFF3] flex flex-col items-center justify-center gap-3 text-[#53657D]">
                <Loader2 size={28} className="animate-spin text-[#0081D5]" />
                <span className="text-sm font-medium">{t.auth_checking}</span>
            </div>
        );
    }

    if (!appUser || (needsAuth && !allowLocalSession)) {
        return (
            <AuthGate
                lang={lang}
                setLang={setLang}
                rememberedUser={appUser}
                onUnlocked={handleUnlocked}
                onContinueLocal={() => setAllowLocalSession(true)}
            />
        );
    }

    if (printingAppts) {
        return (
            <Suspense fallback={<ViewFallback />}>
                <AppointmentPrintView
                    appts={printingAppts}
                    allAppointments={appointments}
                    personalHolidays={effectiveHolidays}
                    academicYearStart={activeYear}
                    onBack={() => setPrintingAppts(null)}
                    onOpenPdfExport={(appts) => setPdfExportConfig({ appts })}
                    lang={lang}
                />
                {pdfExportConfig && (
                    <PdfExportModal
                        initialAppts={pdfExportConfig.appts}
                        allAppointments={appointments}
                        clients={clients}
                        effectiveHolidays={effectiveHolidays}
                        academicYearStart={activeYear}
                        hintClient={pdfExportConfig.client}
                        onShowToast={showToast}
                        onClose={() => setPdfExportConfig(null)}
                        lang={lang}
                    />
                )}
            </Suspense>
        );
    }

    const previousYear = availableYears.filter(y => y < activeYear).slice(-1)[0] ?? activeYear - 1;

    return (
        <div className="flex flex-col h-screen overflow-hidden bg-slate-50">
            <Header
                conflictCount={conflictCount}
                currentView={currentView}
                setCurrentView={setCurrentView}
                activeYear={activeYear}
                availableYears={availableYears}
                onSelectYear={(y) => setStore(prev => ({ ...prev, activeYear: y }))}
                onNewClass={() => handleSlotClick(1, 10, 0)}
                onOpenRollover={() => setIsRolloverModalOpen(true)}
                onBackup={handleBackup}
                onRestore={handleRestore}
                onClear={() => setIsClearModalOpen(true)}
                onOpenSheets={() => { setIsPostLoginSheetsPrompt(false); setIsSheetsModalOpen(true); }}
                onOpenCalendarSync={() => setIsCalendarModalOpen(true)}
                onReconnectGoogle={handleReconnectGoogle}
                onJumpToConflict={handleJumpToFirstConflict}
                onOpenShortcuts={() => setIsShortcutsOpen(true)}
                onLock={handleLockApp}
                isSheetLinked={Boolean(linkedSheet)}
                hasGoogleToken={Boolean(googleToken)}
                googleEmail={googleUser?.email || appUser?.email}
                syncStatus={syncStatus}
                lang={lang}
                setLang={setLang}
            />

            {toast && (
                <div className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg shadow-lg text-sm font-bold flex items-center gap-2 no-print ${toast.type === 'error' ? 'bg-[#D1335B] text-white' : 'bg-[#374355] text-white'}`}>
                    {toast.type === 'success' ? <Check size={16} className="text-[#03BD5B]" /> : <AlertTriangle size={16} />}
                    <span>{toast.message}</span>
                </div>
            )}

            {currentView === 'Planner' && (() => {
                const activeWeeklyFilterCount =
                    (weeklyLocationFilter !== 'all' ? 1 : 0) +
                    (weeklyTagFilter !== 'all' ? 1 : 0) +
                    (showSunday ? 1 : 0);
                const visibleDayIndices = CONSTANTS.DAYS
                    .map((_, idx) => idx)
                    .filter(idx => idx !== 0 || showSunday || filteredByDay[0].length > 0);

                return (
                <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white">
                    {/* Streamlined Single-Row Weekly Toolbar */}
                    <div className="bg-white border-b border-slate-200 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 flex-shrink-0 no-print">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80">
                                <button
                                    type="button"
                                    onClick={() => setPlannerMode('template')}
                                    className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 ${plannerMode === 'template' ? 'bg-white shadow-sm text-slate-900 font-semibold' : 'text-slate-600 hover:text-slate-900'}`}
                                >
                                    <LayoutGrid size={13} className={plannerMode === 'template' ? 'text-[#0081D5]' : 'text-slate-400'} /> {t.template_view}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPlannerMode('weekByWeek')}
                                    className={`flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 ${plannerMode === 'weekByWeek' ? 'bg-white shadow-sm text-slate-900 font-semibold' : 'text-slate-600 hover:text-slate-900'}`}
                                >
                                    <CalendarRange size={13} className={plannerMode === 'weekByWeek' ? 'text-[#0081D5]' : 'text-slate-400'} /> {t.week_by_week}
                                </button>
                            </div>

                            {plannerMode === 'template' && (
                                <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80">
                                    <button
                                        type="button"
                                        onClick={() => setWeekPattern('all')}
                                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 ${weekPattern === 'all' ? 'bg-white shadow-sm text-slate-900 font-semibold' : 'text-slate-600 hover:text-slate-900'}`}
                                    >
                                        {t.week_pattern_all}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setWeekPattern('weekA')}
                                        title={t.week_pattern_a}
                                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 ${weekPattern === 'weekA' ? 'bg-white shadow-sm text-indigo-700 font-semibold' : 'text-slate-600 hover:text-indigo-700'}`}
                                    >
                                        <span className="hidden md:inline">{t.week_pattern_a}</span>
                                        <span className="md:hidden">A (1·3)</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setWeekPattern('weekB')}
                                        title={t.week_pattern_b}
                                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 ${weekPattern === 'weekB' ? 'bg-white shadow-sm text-amber-700 font-semibold' : 'text-slate-600 hover:text-amber-700'}`}
                                    >
                                        <span className="hidden md:inline">{t.week_pattern_b}</span>
                                        <span className="md:hidden">B (2·4)</span>
                                    </button>
                                </div>
                            )}
                        </div>

                        <div className="flex items-center gap-2 ml-auto">
                            {appointments.length > 0 && (
                                <div className="relative hidden sm:block">
                                    <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        value={weeklySearch}
                                        onChange={(e) => setWeeklySearch(e.target.value)}
                                        placeholder={t.search_classes_short}
                                        className="pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:border-[#0081D5] focus:ring-2 focus:ring-[#0081D5]/20 outline-none w-44 lg:w-56 text-slate-800 placeholder:text-slate-400 transition-colors"
                                    />
                                    {weeklySearch && (
                                        <button
                                            type="button"
                                            onClick={() => setWeeklySearch('')}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                            aria-label={t.clear_btn}
                                        >
                                            <X size={12} />
                                        </button>
                                    )}
                                </div>
                            )}

                            {/* Consolidated Filters (N) Popover */}
                            <div ref={weeklyFiltersRef} className="relative">
                                <button
                                    type="button"
                                    onClick={() => setIsWeeklyFiltersOpen(v => !v)}
                                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                                        activeWeeklyFilterCount > 0 || isWeeklyFiltersOpen
                                            ? 'border-[#0081D5]/40 bg-[#0081D5]/5 text-[#0081D5]'
                                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                                    }`}
                                >
                                    <SlidersHorizontal size={13} />
                                    <span>{lang === 'ja' ? 'フィルター' : 'Filters'}</span>
                                    {activeWeeklyFilterCount > 0 && (
                                        <span className="px-1.5 py-0.2 rounded-full bg-[#0081D5] text-white text-[10px] font-bold tabular-nums leading-4">
                                            {activeWeeklyFilterCount}
                                        </span>
                                    )}
                                </button>

                                {isWeeklyFiltersOpen && (
                                    <div className="absolute right-0 mt-1.5 w-72 bg-white rounded-xl shadow-lg border border-slate-200 p-4 z-50 space-y-3.5 text-xs">
                                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                                            <span className="font-semibold text-slate-900">{lang === 'ja' ? '表示フィルター' : 'Display Filters'}</span>
                                            {(hasWeeklyFilter || showSunday) && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setWeeklySearch('');
                                                        setWeeklyLocationFilter('all');
                                                        setWeeklyTagFilter('all');
                                                        setShowSunday(false);
                                                    }}
                                                    className="text-[11px] font-medium text-rose-600 hover:underline flex items-center gap-1"
                                                >
                                                    <RotateCcw size={11} /> {t.clear_btn}
                                                </button>
                                            )}
                                        </div>

                                        <div className="sm:hidden">
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">{lang === 'ja' ? '検索' : 'Search'}</label>
                                            <input
                                                type="text"
                                                value={weeklySearch}
                                                onChange={(e) => setWeeklySearch(e.target.value)}
                                                placeholder={t.search_classes_short}
                                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:border-[#0081D5]"
                                            />
                                        </div>

                                        {appointments.length > 0 && (
                                            <>
                                                <div>
                                                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 mb-1">
                                                        <MapPin size={12} className="text-slate-400" /> {lang === 'ja' ? '場所' : 'Location'}
                                                    </label>
                                                    <select
                                                        value={weeklyLocationFilter}
                                                        onChange={(e) => setWeeklyLocationFilter(e.target.value)}
                                                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:border-[#0081D5] cursor-pointer"
                                                    >
                                                        <option value="all">{t.all_locations}</option>
                                                        {weeklyLocations.values.map(loc => (
                                                            <option key={loc} value={loc}>{loc}</option>
                                                        ))}
                                                        {weeklyLocations.hasEmpty && (
                                                            <option value="__none__">{t.no_location}</option>
                                                        )}
                                                    </select>
                                                </div>

                                                <div>
                                                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 mb-1">
                                                        <Tag size={12} className="text-slate-400" /> {lang === 'ja' ? 'タグ' : 'Tag'}
                                                    </label>
                                                    <select
                                                        value={weeklyTagFilter}
                                                        onChange={(e) => setWeeklyTagFilter(e.target.value)}
                                                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:border-[#0081D5] cursor-pointer"
                                                    >
                                                        <option value="all">{t.all_tags}</option>
                                                        {allTags.map(tag => (
                                                            <option key={tag} value={tag}>{tag}</option>
                                                        ))}
                                                        <option value="__none__">{t.no_tag}</option>
                                                    </select>
                                                </div>
                                            </>
                                        )}

                                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                                            <div>
                                                <div className="font-medium text-slate-800">{lang === 'ja' ? '日曜日を表示' : 'Show Sunday'}</div>
                                                <div className="text-[10px] text-slate-400">{lang === 'ja' ? '予定がない日曜も表示' : 'Show empty Sunday column'}</div>
                                            </div>
                                            <button
                                                type="button"
                                                role="switch"
                                                aria-checked={showSunday}
                                                onClick={() => setShowSunday(v => !v)}
                                                className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors ${showSunday ? 'bg-[#0081D5]' : 'bg-slate-200'}`}
                                            >
                                                <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${showSunday ? 'translate-x-4.5' : 'translate-x-0.5'}`} style={{ transform: showSunday ? 'translateX(18px)' : 'translateX(2px)' }} />
                                            </button>
                                        </div>

                                        {hasWeeklyFilter && (
                                            <div className="text-[11px] text-slate-500 text-right tabular-nums">
                                                {filteredWeeklyAppointments.length} / {appointments.length} {t.classes_count.toLowerCase()}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={() => openWizard(null)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors whitespace-nowrap shrink-0"
                            >
                                <Wand2 size={13} className="text-slate-500" />
                                <span className="hidden sm:inline">{t.scheduling_wizard}</span>
                            </button>
                        </div>
                    </div>

                    {plannerMode === 'template' ? (
                        <div className="flex-1 overflow-auto relative bg-white" ref={calendarRef}>
                            {appointments.length === 0 && (
                                <div className="mx-4 mt-4 mb-2 bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                                    <div>
                                        <div className="font-semibold text-slate-900 text-sm">
                                            {t.empty_year_title} {Logic.formatAcademicYear(activeYear)}
                                        </div>
                                        <p className="text-xs text-slate-500 mt-0.5">{t.empty_year_desc}</p>
                                    </div>
                                    <button
                                        onClick={() => setIsRolloverModalOpen(true)}
                                        className="px-4 py-2 bg-[#0081D5] text-white rounded-lg text-xs font-semibold hover:bg-[#0070ba] flex items-center gap-1.5 whitespace-nowrap shadow-sm"
                                    >
                                        <CalendarPlus size={15} />
                                        {store.years[String(previousYear)]?.appointments.length
                                            ? `${t.copy_from_prev} ${Logic.formatAcademicYear(previousYear)}`
                                            : t.prepare_next_year}
                                    </button>
                                </div>
                            )}

                            <div className="flex min-w-[640px] sm:min-w-[780px] lg:min-w-[920px] pb-20">
                                <div className="w-12 sm:w-14 lg:w-16 flex-shrink-0 bg-white border-r border-slate-200 sticky left-0 z-20">
                                    <div className="h-10 border-b border-slate-200 bg-slate-50 sticky top-0 z-30 box-border"></div>
                                    {Array.from({ length: CONSTANTS.END_HOUR - CONSTANTS.START_HOUR }).map((_, i) => (
                                        <div
                                            key={i}
                                            className="border-t border-slate-100 text-[10px] sm:text-[11px] text-slate-400 text-right pr-2 relative box-border first:border-t-0 tabular-nums"
                                            style={{ height: CONSTANTS.PIXELS_PER_HOUR }}
                                        >
                                            <span className={`absolute right-2 ${i === 0 ? 'top-1' : 'top-0 transform -translate-y-1/2'}`}>
                                                {Logic.formatTime(CONSTANTS.START_HOUR + i, 0)}
                                            </span>
                                        </div>
                                    ))}
                                </div>

                                {visibleDayIndices.map((dayIndex) => (
                                    <DayColumn
                                        key={CONSTANTS.DAYS[dayIndex]}
                                        day={lang === 'ja' ? CONSTANTS.DAYS_JP[dayIndex] : CONSTANTS.DAYS[dayIndex]}
                                        dayIndex={dayIndex}
                                        appointments={filteredByDay[dayIndex]}
                                        dayLayout={dayLayouts[dayIndex]}
                                        conflictingIds={dayConflictIds[dayIndex]}
                                        weekPattern={weekPattern}
                                        onDragDrop={handleDragDrop}
                                        onSlotClick={handleSlotClick}
                                        onEditAppt={handleOpenEditAppt}
                                        appointmentStats={appointmentStats}
                                        lang={lang}
                                    />
                                ))}
                            </div>
                        </div>
                    ) : (
                        <Suspense fallback={<ViewFallback />}>
                            <WeekByWeekView
                                appointments={filteredWeeklyAppointments}
                                allAppointments={appointments}
                                personalHolidays={effectiveHolidays}
                                events={events}
                                academicYearStart={activeYear}
                                weekIndex={selectedWeekIndex}
                                onWeekIndexChange={setSelectedWeekIndex}
                                onSlotClick={handleSlotClick}
                                onEditAppt={handleOpenEditAppt}
                                onUpdateAppt={handleSave}
                                onShowToast={(msg) => showToast(msg, 'success')}
                                showSunday={showSunday}
                                lang={lang}
                            />
                        </Suspense>
                    )}
                </div>
                );
            })()}

            {currentView === 'Calendar' && (
                <Suspense fallback={<ViewFallback />}>
                    <YearlyView
                        personalHolidays={personalHolidays}
                        events={events}
                        onToggleHoliday={handleToggleHoliday}
                        onEditHolidayLabel={(dateStr, label) => handleEditHoliday(dateStr, dateStr, label)}
                        onUpsertEvent={handleUpsertEvent}
                        onDeleteEvent={handleDeleteEvent}
                        appointments={appointments}
                        clients={clients}
                        onUpdateAppt={handleSave}
                        academicYearStart={activeYear}
                        onOpenRollover={() => setIsRolloverModalOpen(true)}
                        lang={lang}
                    />
                </Suspense>
            )}

            {currentView === 'Reports' && (
                <Suspense fallback={<ViewFallback />}>
                    <ReportsView
                        appointments={appointments}
                        personalHolidays={personalHolidays}
                        events={events}
                        academicYearStart={activeYear}
                        messageTemplate={messageTemplate}
                        onAddClass={() => handleSlotClick(1, 10, 0)}
                        onEditClass={handleOpenEditAppt}
                        onDuplicateClass={handleDuplicate}
                        onDelete={handleDelete}
                        onBulkDelete={handleBulkDelete}
                        onUpsertHolidays={handleUpsertHolidays}
                        onEditHoliday={handleEditHoliday}
                        onDeleteHolidays={handleDeleteHolidays}
                        onUpsertEvent={handleUpsertEvent}
                        onDeleteEvent={handleDeleteEvent}
                        clients={clients}
                        onUpsertClient={handleUpsertClient}
                        onDeleteClient={handleDeleteClient}
                        onBulkUpdateAppointments={handleBulkUpdateAppointments}
                        onShowToast={showToast}
                        onPrintGroup={(appts) => setPrintingAppts(appts)}
                        onOpenPdfExport={(appts, client) => setPdfExportConfig({ appts, client })}
                        onOpenWizard={() => openWizard(null)}
                        lang={lang}
                    />
                </Suspense>
            )}

            <Suspense fallback={null}>
                {isModalOpen && editingAppt && (
                    <AppointmentModal
                        appt={editingAppt}
                        onSave={handleSave}
                        onClose={() => setIsModalOpen(false)}
                        onDelete={handleDelete}
                        onPrint={(appt) => { setIsModalOpen(false); setPrintingAppts([appt]); }}
                        onOpenWizard={(appt) => { setIsModalOpen(false); openWizard(appt); }}
                        onOpenPdfExport={(appts, client) => setPdfExportConfig({ appts, client })}
                        personalHolidays={effectiveHolidays}
                        academicYearStart={activeYear}
                        availableTags={allTags}
                        clients={clients}
                        allAppointments={appointments}
                        lang={lang}
                        messageTemplate={messageTemplate}
                        onUpdateTemplate={setMessageTemplate}
                    />
                )}

                {isWizardOpen && (
                    <SchedulingWizardModal
                        appointments={appointments}
                        clients={clients}
                        personalHolidays={effectiveHolidays}
                        academicYearStart={activeYear}
                        initialAppt={wizardTargetAppt}
                        onApply={handleWizardApply}
                        onApplyBatch={handleWizardApplyBatch}
                        onClose={() => { setIsWizardOpen(false); setWizardTargetAppt(null); }}
                        lang={lang}
                    />
                )}

                {isSheetsModalOpen && (
                    <GoogleSheetsModal
                        store={store}
                        messageTemplate={messageTemplate}
                        linkedSheet={linkedSheet}
                        user={googleUser}
                        token={googleToken}
                        isCheckingAuth={isCheckingAuth}
                        needsAuth={needsAuth}
                        isPostLoginPrompt={isPostLoginSheetsPrompt}
                        syncStatus={syncStatus}
                        syncError={syncError}
                        onAuthChange={handleGoogleAuthChange}
                        onUpdateLinkedSheet={setLinkedSheet}
                        onApplyPulledData={handleApplyPulledData}
                        onRunTwoWaySync={runTwoWaySync}
                        onMarkSynced={() => { setSyncStatus('synced'); setSyncError(null); }}
                        onShowToast={showToast}
                        onClose={() => { setIsSheetsModalOpen(false); setIsPostLoginSheetsPrompt(false); }}
                        lang={lang}
                    />
                )}

                {isCalendarModalOpen && (
                    <GoogleCalendarSyncModal
                        appointments={appointments}
                        clients={clients}
                        effectiveHolidays={effectiveHolidays}
                        academicYearStart={activeYear}
                        user={googleUser}
                        token={googleToken}
                        onAuthChange={handleGoogleAuthChange}
                        onUpdateClientCalendar={handleUpdateClientCalendar}
                        onShowToast={showToast}
                        onClose={() => setIsCalendarModalOpen(false)}
                        lang={lang}
                    />
                )}

                {pdfExportConfig && (
                    <PdfExportModal
                        initialAppts={pdfExportConfig.appts}
                        allAppointments={appointments}
                        clients={clients}
                        effectiveHolidays={effectiveHolidays}
                        academicYearStart={activeYear}
                        hintClient={pdfExportConfig.client}
                        onShowToast={showToast}
                        onClose={() => setPdfExportConfig(null)}
                        lang={lang}
                    />
                )}

                {isRolloverModalOpen && (
                    <RolloverModal
                        years={store.years}
                        defaultSourceYear={store.years[String(activeYear)]?.appointments.length ? activeYear : previousYear}
                        defaultTargetYear={
                            store.years[String(activeYear)]?.appointments.length
                                ? activeYear + 1
                                : activeYear
                        }
                        onClose={() => setIsRolloverModalOpen(false)}
                        onConfirm={handleRolloverConfirm}
                        lang={lang}
                    />
                )}
            </Suspense>

            {isClearModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 modal-enter">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 text-center">
                        <div className="w-12 h-12 bg-[#D1335B]/10 text-[#D1335B] rounded-full flex items-center justify-center mx-auto mb-4">
                            <Trash2 size={24} />
                        </div>
                        <h2 className="text-xl font-bold mb-2 text-[#374355]">
                            {t.clear_data}? ({Logic.formatAcademicYear(activeYear)})
                        </h2>
                        <p className="text-sm text-[#8393A7] mb-6">{t.cancels_all} ({appointments.length} {t.classes_count.toLowerCase()}).</p>

                        <div className="mb-6 flex items-center justify-center gap-2 cursor-pointer" onClick={() => setClearHolidays(!clearHolidays)}>
                            <div className={`w-5 h-5 border rounded flex items-center justify-center ${clearHolidays ? 'bg-[#D1335B] border-[#D1335B] text-white' : 'bg-white border-[#ADB9C9]'}`}>
                                {clearHolidays && <Check size={14} />}
                            </div>
                            <span className="text-sm text-[#53657D]">{t.remove_hol}?</span>
                        </div>

                        <div className="flex gap-2">
                            <button onClick={() => setIsClearModalOpen(false)} className="flex-1 px-4 py-2 border border-[#ADB9C9] rounded-lg text-[#53657D] font-bold hover:bg-[#EBEFF3]">{t.cancel_btn}</button>
                            <button onClick={handleClearData} className="flex-1 px-4 py-2 bg-[#D1335B] text-white rounded-lg font-bold hover:bg-[#D1335B]/90">{t.clear_data}</button>
                        </div>
                    </div>
                </div>
            )}

            {isShortcutsOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 modal-enter">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-5 border border-[#ADB9C9]">
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-base font-bold text-[#374355] flex items-center gap-2">
                                <Keyboard size={18} className="text-[#0081D5]" /> {t.shortcuts_title}
                            </h2>
                            <button onClick={() => setIsShortcutsOpen(false)} className="text-gray-400 hover:text-gray-600">
                                <X size={18} />
                            </button>
                        </div>
                        <div className="space-y-2.5 text-xs text-[#374355]">
                            {[
                                { keys: ['1', '2', '3'], label: t.shortcut_views },
                                { keys: ['W'], label: t.shortcut_wizard },
                                { keys: ['T'], label: t.shortcut_today },
                                { keys: ['←', '→'], label: t.shortcut_weeks },
                                { keys: ['?'], label: t.shortcut_help },
                                { keys: ['Esc'], label: t.shortcut_close }
                            ].map((item, idx) => (
                                <div key={idx} className="flex items-center justify-between gap-3 py-1.5 border-b border-[#EBEFF3] last:border-b-0">
                                    <span className="font-medium text-[#53657D]">{item.label}</span>
                                    <div className="flex items-center gap-1 flex-shrink-0">
                                        {item.keys.map(k => (
                                            <kbd key={k} className="px-2 py-0.5 rounded bg-[#EBEFF3] border border-[#ADB9C9] text-[11px] font-mono font-bold text-[#374355]">
                                                {k}
                                            </kbd>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
