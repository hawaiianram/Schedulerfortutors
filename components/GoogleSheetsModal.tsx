import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { AcademicYearData, ClientProfile, Language, SchedulerStore } from '../types';
import { CONSTANTS } from '../constants';
import {
    googleSignIn,
    clearAccessToken
} from '../utils/googleAuth';
import {
    SheetMetadata,
    SheetsApiError,
    SHEET_TABS,
    extractSpreadsheetId,
    fetchSpreadsheetMetadata,
    createSchedulerSpreadsheet,
    pushStoreToSheet,
    pullYearsFromSheet,
    buildSheetRowsFromStore
} from '../utils/googleSheets';
import {
    X,
    FileSpreadsheet,
    LogOut,
    Plus,
    Link2,
    UploadCloud,
    DownloadCloud,
    ExternalLink,
    AlertTriangle,
    CheckCircle2,
    Loader2,
    RefreshCw,
    Unlink,
    ArrowLeftRight
} from 'lucide-react';

export interface LinkedSheetInfo {
    spreadsheetId: string;
    title: string;
    spreadsheetUrl: string;
    lastSynced?: string;
    lastSyncedHash?: string;
    autoSync?: boolean;
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'conflict' | 'error' | 'needs_auth';

interface Props {
    store: SchedulerStore;
    messageTemplate: string;
    linkedSheet: LinkedSheetInfo | null;
    user: User | null;
    token: string | null;
    isCheckingAuth: boolean;
    needsAuth: boolean;
    isPostLoginPrompt?: boolean;
    syncStatus: SyncStatus;
    syncError: string | null;
    onAuthChange: (user: User | null, token: string | null) => void;
    onUpdateLinkedSheet: (info: LinkedSheetInfo | null) => void;
    onApplyPulledData: (
        years: Record<string, AcademicYearData>,
        scope: 'all' | 'active',
        opts?: { messageTemplate?: string; activeYear?: number; hash?: string; clients?: ClientProfile[] }
    ) => void;
    onRunTwoWaySync: () => Promise<void>;
    onMarkSynced: (hash: string) => void;
    onShowToast: (msg: string, type?: 'success' | 'error') => void;
    onClose: () => void;
    lang: Language;
}

type ConfirmState =
    | {
        kind: 'push';
        scope: 'all' | 'active';
        classCount: number;
        holidayCount: number;
        generatedCount: number;
    }
    | {
        kind: 'pull';
        scope: 'all' | 'active';
        years: Record<string, AcademicYearData>;
        classCount: number;
        personalHolidayCount: number;
        messageTemplate?: string;
        activeYear?: number;
        clients?: ClientProfile[];
        fingerprint: string;
    }
    | {
        kind: 'enable_autosync';
    };

export const GoogleSheetsModal: React.FC<Props> = ({
    store,
    messageTemplate,
    linkedSheet,
    user,
    token,
    isCheckingAuth,
    needsAuth,
    isPostLoginPrompt = false,
    syncStatus,
    syncError,
    onAuthChange,
    onUpdateLinkedSheet,
    onApplyPulledData,
    onRunTwoWaySync,
    onMarkSynced,
    onShowToast,
    onClose,
    lang
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];

    const [isLoggingIn, setIsLoggingIn] = useState(false);
    const [authNotice, setAuthNotice] = useState<string | null>(null);

    const [newSheetTitle, setNewSheetTitle] = useState('Yearly Scheduler for Tutors');
    const [existingUrlInput, setExistingUrlInput] = useState('');
    const [syncScope, setSyncScope] = useState<'all' | 'active'>('all');
    const [sheetMeta, setSheetMeta] = useState<SheetMetadata | null>(null);
    const [isBusy, setIsBusy] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [statusMsg, setStatusMsg] = useState<string | null>(null);
    const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

    // Load live metadata for linked sheet once authenticated
    useEffect(() => {
        if (!token || !linkedSheet?.spreadsheetId) return;
        let cancelled = false;

        const loadMeta = async () => {
            setIsBusy(true);
            setErrorMsg(null);
            try {
                const meta = await fetchSpreadsheetMetadata(linkedSheet.spreadsheetId, token);
                if (!cancelled) {
                    setSheetMeta(meta);
                    if (meta.title !== linkedSheet.title || meta.spreadsheetUrl !== linkedSheet.spreadsheetUrl) {
                        onUpdateLinkedSheet({
                            ...linkedSheet,
                            title: meta.title,
                            spreadsheetUrl: meta.spreadsheetUrl
                        });
                    }
                }
            } catch (err) {
                if (!cancelled) handleApiError(err);
            } finally {
                if (!cancelled) setIsBusy(false);
            }
        };

        loadMeta();
        return () => { cancelled = true; };
    }, [token, linkedSheet?.spreadsheetId]);

    const handleApiError = (err: unknown) => {
        if (err instanceof SheetsApiError && err.status === 401) {
            clearAccessToken();
            onAuthChange(null, null);
            setAuthNotice(t.sheets_reauth_notice);
            return;
        }
        const message = err instanceof Error ? err.message : 'Something went wrong.';
        setErrorMsg(message);
    };

    const handleSignIn = async () => {
        setIsLoggingIn(true);
        setAuthNotice(null);
        setErrorMsg(null);
        try {
            const result = await googleSignIn();
            onAuthChange(result.user, result.accessToken);
        } catch {
            setAuthNotice('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
        } finally {
            setIsLoggingIn(false);
        }
    };

    const handleSignOut = () => {
        clearAccessToken();
        setSheetMeta(null);
        setStatusMsg(t.sheets_session_disconnect_note);
        setErrorMsg(null);
        onAuthChange(null, null);
    };

    const handleCreateSheet = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!token) return;
        const title = newSheetTitle.trim() || 'Yearly Scheduler for Tutors';
        setIsBusy(true);
        setErrorMsg(null);
        setStatusMsg(null);
        try {
            const meta = await createSchedulerSpreadsheet(title, token);
            setSheetMeta(meta);
            onUpdateLinkedSheet({
                spreadsheetId: meta.spreadsheetId,
                title: meta.title,
                spreadsheetUrl: meta.spreadsheetUrl,
                autoSync: false
            });
            setStatusMsg(`Created "${meta.title}". Push your schedule to populate all tabs!`);
        } catch (err) {
            handleApiError(err);
        } finally {
            setIsBusy(false);
        }
    };

    const handleConnectExisting = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!token) return;
        const id = extractSpreadsheetId(existingUrlInput);
        if (!id) {
            setErrorMsg(t.sheets_invalid_url);
            return;
        }
        setIsBusy(true);
        setErrorMsg(null);
        setStatusMsg(null);
        try {
            const meta = await fetchSpreadsheetMetadata(id, token);
            setSheetMeta(meta);
            onUpdateLinkedSheet({
                spreadsheetId: meta.spreadsheetId,
                title: meta.title,
                spreadsheetUrl: meta.spreadsheetUrl,
                autoSync: false
            });
            setExistingUrlInput('');
            setStatusMsg(`Connected to "${meta.title}".`);
        } catch (err) {
            handleApiError(err);
        } finally {
            setIsBusy(false);
        }
    };

    const handleToggleAutoSync = () => {
        if (!linkedSheet) return;
        if (linkedSheet.autoSync) {
            onUpdateLinkedSheet({ ...linkedSheet, autoSync: false });
        } else {
            setConfirmState({ kind: 'enable_autosync' });
        }
    };

    const handleRequestPush = (overrideScope?: 'all' | 'active') => {
        const targetScope = overrideScope || syncScope;
        const preview = buildSheetRowsFromStore(store, targetScope, messageTemplate);
        setErrorMsg(null);
        setStatusMsg(null);
        setConfirmState({
            kind: 'push',
            scope: targetScope,
            classCount: preview.classCount,
            holidayCount: preview.holidayCount,
            generatedCount: preview.generatedCount
        });
    };

    const handleRequestPull = async (overrideScope?: 'all' | 'active') => {
        if (!token || !sheetMeta) return;
        const targetScope = overrideScope || syncScope;
        setIsBusy(true);
        setErrorMsg(null);
        setStatusMsg(null);
        try {
            const pulled = await pullYearsFromSheet(sheetMeta, token);
            if (pulled.classCount === 0 && pulled.personalHolidayCount === 0 && pulled.messageTemplate === undefined) {
                setErrorMsg(t.sheets_empty_sheet);
                return;
            }
            const activeKey = String(store.activeYear);
            const activeData = pulled.years[activeKey];
            setConfirmState({
                kind: 'pull',
                scope: targetScope,
                years: pulled.years,
                classCount: targetScope === 'active' ? (activeData?.appointments.length || 0) : pulled.classCount,
                personalHolidayCount: targetScope === 'active'
                    ? Object.keys(activeData?.personalHolidays || {}).length
                    : pulled.personalHolidayCount,
                messageTemplate: pulled.messageTemplate,
                activeYear: pulled.activeYear,
                clients: pulled.clients,
                fingerprint: pulled.fingerprint
            });
        } catch (err) {
            handleApiError(err);
        } finally {
            setIsBusy(false);
        }
    };

    const handleExecuteConfirmed = async () => {
        if (!confirmState) return;
        const action = confirmState;
        setConfirmState(null);

        if (action.kind === 'enable_autosync') {
            if (linkedSheet) {
                onUpdateLinkedSheet({ ...linkedSheet, autoSync: true });
                setStatusMsg(`${t.sheets_auto_sync_title}: ${t.sheets_auto_sync_on}`);
                // Trigger an immediate sync check if signed in
                if (token) {
                    await onRunTwoWaySync();
                }
            }
            return;
        }

        if (!token || !sheetMeta) return;
        setIsBusy(true);
        setErrorMsg(null);
        setStatusMsg(null);

        try {
            if (action.kind === 'push') {
                const res = await pushStoreToSheet(sheetMeta, store, action.scope, token, messageTemplate);
                const nowIso = new Date().toLocaleString(lang === 'ja' ? 'ja-JP' : 'en-US');
                onUpdateLinkedSheet({
                    spreadsheetId: sheetMeta.spreadsheetId,
                    title: sheetMeta.title,
                    spreadsheetUrl: sheetMeta.spreadsheetUrl,
                    lastSynced: nowIso,
                    lastSyncedHash: res.fingerprint,
                    autoSync: linkedSheet?.autoSync ?? false
                });
                onMarkSynced(res.fingerprint);
                const msg = `${t.sheets_pushed_toast} ${res.classCount} ${t.classes_count.toLowerCase()}, ${res.generatedCount} ${t.lessons.toLowerCase()}`;
                setStatusMsg(msg);
                onShowToast(msg, 'success');
            } else {
                onApplyPulledData(action.years, action.scope, {
                    messageTemplate: action.messageTemplate,
                    activeYear: action.activeYear,
                    clients: action.clients,
                    hash: action.fingerprint
                });
                const nowIso = new Date().toLocaleString(lang === 'ja' ? 'ja-JP' : 'en-US');
                onUpdateLinkedSheet({
                    spreadsheetId: sheetMeta.spreadsheetId,
                    title: sheetMeta.title,
                    spreadsheetUrl: sheetMeta.spreadsheetUrl,
                    lastSynced: nowIso,
                    lastSyncedHash: action.fingerprint,
                    autoSync: linkedSheet?.autoSync ?? false
                });
                const msg = `${t.sheets_pulled_toast} ${action.classCount} ${t.classes_count.toLowerCase()}, ${action.personalHolidayCount} ${t.pers_holiday.toLowerCase()}`;
                setStatusMsg(msg);
                onShowToast(msg, 'success');
            }
        } catch (err) {
            handleApiError(err);
        } finally {
            setIsBusy(false);
        }
    };

    const statusBadge = () => {
        if (syncStatus === 'syncing') {
            return <span className="text-[11px] font-bold text-[#0081D5] flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> {t.sheets_sync_status_syncing}</span>;
        }
        if (syncStatus === 'conflict') {
            return <span className="text-[11px] font-bold text-[#D1335B] flex items-center gap-1"><AlertTriangle size={12} /> {t.sheets_sync_status_conflict}</span>;
        }
        if (syncStatus === 'error') {
            return <span className="text-[11px] font-bold text-[#D1335B] flex items-center gap-1"><AlertTriangle size={12} /> {t.sheets_sync_status_error}</span>;
        }
        if (syncStatus === 'synced') {
            return <span className="text-[11px] font-bold text-[#0F9D58] flex items-center gap-1"><CheckCircle2 size={12} /> {t.sheets_sync_status_synced}</span>;
        }
        return null;
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 modal-enter">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden border border-[#ADB9C9] relative">
                {/* Header */}
                <div className="px-6 py-4 bg-gradient-to-r from-[#0F9D58] to-[#0b7e46] text-white flex items-center justify-between flex-shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-white/15 rounded-xl">
                            <FileSpreadsheet size={22} />
                        </div>
                        <div>
                            <h2 className="text-lg font-bold leading-tight">{t.sheets_title}</h2>
                            <p className="text-xs text-white/85">{t.sheets_subtitle}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15 transition-colors">
                        <X size={20} />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-6 space-y-5">
                    {isCheckingAuth && (
                        <div className="py-12 flex flex-col items-center justify-center text-[#53657D] gap-3">
                            <Loader2 size={28} className="animate-spin text-[#0F9D58]" />
                            <span className="text-sm font-medium">{t.sheets_working}</span>
                        </div>
                    )}

                    {!isCheckingAuth && needsAuth && (
                        <div className="py-5 flex flex-col items-center text-center space-y-4">
                            <div className="w-16 h-16 rounded-2xl bg-[#0F9D58]/10 text-[#0F9D58] flex items-center justify-center">
                                <FileSpreadsheet size={34} />
                            </div>
                            <div className="max-w-md space-y-2">
                                <h3 className="text-lg font-bold text-[#374355]">
                                    {isPostLoginPrompt ? t.sheets_prompt_title : t.sheets_title}
                                </h3>
                                <p className="text-sm text-[#53657D] leading-relaxed">
                                    {isPostLoginPrompt ? t.sheets_prompt_desc : t.sheets_connect_desc}
                                </p>
                                {linkedSheet && (
                                    <p className="text-xs font-bold text-[#0F9D58] bg-[#0F9D58]/10 px-3 py-1.5 rounded-lg inline-block">
                                        {t.sheets_linked_label}: {linkedSheet.title}
                                    </p>
                                )}
                            </div>

                            {authNotice && (
                                <div className="w-full max-w-md p-3 rounded-lg bg-[#D1335B]/10 border border-[#D1335B]/30 text-xs font-bold text-[#D1335B] flex items-center gap-2">
                                    <AlertTriangle size={15} className="flex-shrink-0" />
                                    <span className="text-left">{authNotice}</span>
                                </div>
                            )}

                            {/* Official-style Sign in with Google button */}
                            <button
                                type="button"
                                onClick={handleSignIn}
                                disabled={isLoggingIn}
                                className="inline-flex items-center gap-3 px-5 py-2.5 bg-white border border-[#747775]/40 rounded-md shadow-sm hover:shadow hover:bg-[#f8f9fa] active:bg-[#f1f3f4] transition-all text-[#1f1f1f] text-sm font-medium disabled:opacity-60"
                            >
                                <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="20" height="20" style={{ display: 'block' }}>
                                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                                    <path fill="none" d="M0 0h48v48H0z" />
                                </svg>
                                <span>{isLoggingIn ? t.sheets_signing_in : t.sheets_sign_in_btn}</span>
                            </button>

                            {isPostLoginPrompt && (
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="text-xs font-bold text-[#53657D] hover:text-[#374355] hover:underline"
                                >
                                    {t.sheets_prompt_skip}
                                </button>
                            )}

                            <div className="w-full text-left bg-[#EBEFF3]/60 border border-[#ADB9C9] rounded-xl p-4 space-y-2 text-xs text-[#53657D]">
                                <div className="font-bold text-[#374355] uppercase tracking-wide">{t.sheets_tabs_info}</div>
                                <ul className="space-y-1.5 list-disc pl-4">
                                    <li><strong className="text-[#374355]">{SHEET_TABS.CLASSES}:</strong> {t.sheets_tab_classes_desc}</li>
                                    <li><strong className="text-[#374355]">{SHEET_TABS.HOLIDAYS}:</strong> {t.sheets_tab_holidays_desc}</li>
                                    <li><strong className="text-[#374355]">{SHEET_TABS.GENERATED}:</strong> {t.sheets_tab_generated_desc}</li>
                                    <li><strong className="text-[#374355]">{SHEET_TABS.SETTINGS}:</strong> {t.sheets_tab_settings_desc}</li>
                                </ul>
                            </div>
                        </div>
                    )}

                    {!isCheckingAuth && !needsAuth && (
                        <>
                            {/* Connected Google Account Bar */}
                            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#EBEFF3]/60 border border-[#ADB9C9] rounded-xl px-4 py-2.5 text-xs">
                                <div className="flex items-center gap-2 text-[#374355]">
                                    <CheckCircle2 size={15} className="text-[#0F9D58]" />
                                    <span className="text-[#53657D]">{t.sheets_connected_account}</span>
                                    <strong className="truncate max-w-[260px]">{user?.email || user?.displayName || 'Google'}</strong>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            setIsLoggingIn(true);
                                            setErrorMsg(null);
                                            try {
                                                const result = await googleSignIn({ switchAccount: true });
                                                onAuthChange(result.user, result.accessToken);
                                            } catch {
                                                setAuthNotice('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
                                            } finally {
                                                setIsLoggingIn(false);
                                            }
                                        }}
                                        disabled={isLoggingIn}
                                        className="text-[#0081D5] hover:underline font-bold px-2 py-1 rounded hover:bg-white transition-colors"
                                    >
                                        {lang === 'ja' ? 'アカウント切替' : 'Switch account'}
                                    </button>
                                    <button
                                        onClick={handleSignOut}
                                        className="flex items-center gap-1 text-[#53657D] hover:text-[#D1335B] font-bold px-2 py-1 rounded hover:bg-white transition-colors"
                                    >
                                        <LogOut size={13} /> {t.sheets_sign_out}
                                    </button>
                                </div>
                            </div>

                            {(errorMsg || syncError) && (
                                <div className="p-3 rounded-xl bg-[#D1335B]/10 border border-[#D1335B]/30 text-xs font-bold text-[#D1335B] flex items-start gap-2">
                                    <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
                                    <span>{errorMsg || syncError}</span>
                                </div>
                            )}

                            {statusMsg && (
                                <div className="p-3 rounded-xl bg-[#03BD5B]/10 border border-[#03BD5B]/30 text-xs font-bold text-[#028741] flex items-start gap-2">
                                    <CheckCircle2 size={15} className="flex-shrink-0 mt-0.5" />
                                    <span>{statusMsg}</span>
                                </div>
                            )}

                            {/* No spreadsheet linked yet: Create or Connect Existing */}
                            {!sheetMeta && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <form onSubmit={handleCreateSheet} className="border border-[#ADB9C9] rounded-xl p-4 space-y-3 bg-white">
                                        <div className="flex items-center gap-2 font-bold text-sm text-[#374355]">
                                            <Plus size={16} className="text-[#0F9D58]" />
                                            {t.sheets_create_title}
                                        </div>
                                        <input
                                            type="text"
                                            value={newSheetTitle}
                                            onChange={e => setNewSheetTitle(e.target.value)}
                                            placeholder={t.sheets_create_placeholder}
                                            className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#0F9D58] outline-none"
                                        />
                                        <button
                                            type="submit"
                                            disabled={isBusy}
                                            className="w-full py-2 bg-[#0F9D58] text-white rounded-lg text-sm font-bold hover:bg-[#0d8b4e] flex items-center justify-center gap-2 disabled:opacity-50"
                                        >
                                            {isBusy ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}
                                            {t.sheets_create_btn}
                                        </button>
                                    </form>

                                    <form onSubmit={handleConnectExisting} className="border border-[#ADB9C9] rounded-xl p-4 space-y-3 bg-white">
                                        <div className="flex items-center gap-2 font-bold text-sm text-[#374355]">
                                            <Link2 size={16} className="text-[#0081D5]" />
                                            {t.sheets_existing_title}
                                        </div>
                                        <input
                                            type="text"
                                            value={existingUrlInput}
                                            onChange={e => setExistingUrlInput(e.target.value)}
                                            placeholder={t.sheets_existing_placeholder}
                                            className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#0081D5] outline-none"
                                        />
                                        <button
                                            type="submit"
                                            disabled={isBusy || !existingUrlInput.trim()}
                                            className="w-full py-2 bg-[#0081D5] text-white rounded-lg text-sm font-bold hover:bg-[#0081D5]/90 flex items-center justify-center gap-2 disabled:opacity-50"
                                        >
                                            {isBusy ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />}
                                            {t.sheets_connect_btn}
                                        </button>
                                    </form>
                                </div>
                            )}

                            {/* Spreadsheet Connected */}
                            {sheetMeta && (
                                <div className="space-y-4">
                                    {/* Conflict Banner when BOTH app & sheet changed */}
                                    {syncStatus === 'conflict' && (
                                        <div className="bg-[#D1335B]/10 border-2 border-[#D1335B]/40 rounded-xl p-4 space-y-3">
                                            <div className="flex items-start gap-2 text-xs font-bold text-[#D1335B]">
                                                <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
                                                <span>{t.sheets_conflict_banner}</span>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                <button
                                                    onClick={() => handleRequestPull('all')}
                                                    disabled={isBusy}
                                                    className="px-3.5 py-1.5 rounded-lg bg-[#0081D5] text-white text-xs font-bold hover:bg-[#0071bb] flex items-center gap-1.5"
                                                >
                                                    <DownloadCloud size={14} /> {t.sheets_use_sheet}
                                                </button>
                                                <button
                                                    onClick={() => handleRequestPush('all')}
                                                    disabled={isBusy}
                                                    className="px-3.5 py-1.5 rounded-lg bg-[#0F9D58] text-white text-xs font-bold hover:bg-[#0d8b4e] flex items-center gap-1.5"
                                                >
                                                    <UploadCloud size={14} /> {t.sheets_keep_app}
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    <div className="border-2 border-[#0F9D58]/30 bg-[#0F9D58]/[0.04] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="text-[11px] font-bold uppercase tracking-wide text-[#0F9D58]">
                                                    {t.sheets_linked_label}
                                                </span>
                                                {statusBadge()}
                                            </div>
                                            <div className="text-base font-bold text-[#374355] truncate">{sheetMeta.title}</div>
                                            <div className="text-[11px] text-[#53657D] mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                                <span>Tabs: {sheetMeta.sheets.map(s => s.title).join(', ')}</span>
                                                {linkedSheet?.lastSynced && (
                                                    <span>{t.sheets_last_synced}: {linkedSheet.lastSynced}</span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 flex-shrink-0">
                                            <a
                                                href={sheetMeta.spreadsheetUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="px-3 py-1.5 rounded-lg bg-white border border-[#ADB9C9] text-xs font-bold text-[#374355] hover:bg-[#EBEFF3] flex items-center gap-1.5"
                                            >
                                                <ExternalLink size={13} /> {t.sheets_open_link}
                                            </a>
                                            <button
                                                onClick={() => {
                                                    setSheetMeta(null);
                                                    onUpdateLinkedSheet(null);
                                                    setStatusMsg(null);
                                                }}
                                                title={t.sheets_disconnect}
                                                className="p-1.5 rounded-lg text-[#53657D] hover:text-[#D1335B] hover:bg-[#D1335B]/10"
                                            >
                                                <Unlink size={15} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Two-Way Auto-Sync Toggle Card */}
                                    <div className="border border-[#ADB9C9] rounded-xl p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div className="flex items-start gap-3">
                                            <div className={`p-2 rounded-lg flex-shrink-0 ${linkedSheet?.autoSync ? 'bg-[#0F9D58]/15 text-[#0F9D58]' : 'bg-[#EBEFF3] text-[#53657D]'}`}>
                                                <ArrowLeftRight size={18} />
                                            </div>
                                            <div>
                                                <div className="font-bold text-sm text-[#374355] flex items-center gap-2">
                                                    {t.sheets_auto_sync_title}
                                                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${linkedSheet?.autoSync ? 'bg-[#0F9D58] text-white' : 'bg-[#EBEFF3] text-[#53657D]'}`}>
                                                        {linkedSheet?.autoSync ? t.sheets_auto_sync_on : t.sheets_auto_sync_off}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-[#53657D] mt-0.5 leading-relaxed">{t.sheets_auto_sync_desc}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 flex-shrink-0">
                                            <button
                                                onClick={() => onRunTwoWaySync()}
                                                disabled={isBusy || syncStatus === 'syncing'}
                                                className="px-3 py-1.5 rounded-lg border border-[#ADB9C9] text-xs font-bold text-[#374355] hover:bg-[#EBEFF3] flex items-center gap-1.5 disabled:opacity-50"
                                            >
                                                <RefreshCw size={13} className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
                                                {t.sheets_sync_now_btn}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleToggleAutoSync}
                                                className={`w-12 h-6 rounded-full transition-colors p-0.5 flex items-center ${linkedSheet?.autoSync ? 'bg-[#0F9D58] justify-end' : 'bg-[#ADB9C9] justify-start'}`}
                                                aria-label={t.sheets_auto_sync_title}
                                            >
                                                <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Sync Scope Switch */}
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="inline-flex bg-[#EBEFF3] p-1 rounded-lg border border-[#ADB9C9]/60">
                                            <button
                                                onClick={() => setSyncScope('all')}
                                                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${syncScope === 'all' ? 'bg-white text-[#374355] shadow-sm' : 'text-[#53657D]'}`}
                                            >
                                                {t.sheets_scope_all} ({Object.keys(store.years).length})
                                            </button>
                                            <button
                                                onClick={() => setSyncScope('active')}
                                                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${syncScope === 'active' ? 'bg-white text-[#374355] shadow-sm' : 'text-[#53657D]'}`}
                                            >
                                                {t.sheets_scope_active} ({store.activeYear}-{store.activeYear + 1})
                                            </button>
                                        </div>
                                    </div>

                                    {/* Manual Push / Pull Action Cards */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <button
                                            onClick={() => handleRequestPush()}
                                            disabled={isBusy}
                                            className="p-4 rounded-xl bg-[#0F9D58] hover:bg-[#0d8b4e] text-white font-bold flex flex-col items-center justify-center gap-1.5 shadow-sm transition-colors disabled:opacity-50"
                                        >
                                            {isBusy ? <Loader2 size={22} className="animate-spin" /> : <UploadCloud size={22} />}
                                            <span className="text-sm">{t.sheets_push_btn}</span>
                                            <span className="text-[11px] font-normal text-white/85">
                                                App → All 4 Tabs
                                            </span>
                                        </button>

                                        <button
                                            onClick={() => handleRequestPull()}
                                            disabled={isBusy}
                                            className="p-4 rounded-xl bg-[#0081D5] hover:bg-[#0071bb] text-white font-bold flex flex-col items-center justify-center gap-1.5 shadow-sm transition-colors disabled:opacity-50"
                                        >
                                            {isBusy ? <Loader2 size={22} className="animate-spin" /> : <DownloadCloud size={22} />}
                                            <span className="text-sm">{t.sheets_pull_btn}</span>
                                            <span className="text-[11px] font-normal text-white/85">
                                                {SHEET_TABS.CLASSES} / {SHEET_TABS.HOLIDAYS} / {SHEET_TABS.SETTINGS} → App
                                            </span>
                                        </button>
                                    </div>

                                    <p className="text-[11px] text-[#8393A7]">{t.sheets_session_note}</p>
                                </div>
                            )}

                            {/* Tab Schema Explanation */}
                            <div className="bg-[#EBEFF3]/60 border border-[#ADB9C9] rounded-xl p-4 space-y-2 text-xs text-[#53657D]">
                                <div className="font-bold text-[#374355] uppercase tracking-wide">{t.sheets_tabs_info}</div>
                                <ul className="space-y-1.5 list-disc pl-4">
                                    <li><strong className="text-[#374355]">{SHEET_TABS.CLASSES}:</strong> {t.sheets_tab_classes_desc}</li>
                                    <li><strong className="text-[#374355]">{SHEET_TABS.HOLIDAYS}:</strong> {t.sheets_tab_holidays_desc}</li>
                                    <li><strong className="text-[#374355]">{SHEET_TABS.GENERATED}:</strong> {t.sheets_tab_generated_desc}</li>
                                    <li><strong className="text-[#374355]">{SHEET_TABS.SETTINGS}:</strong> {t.sheets_tab_settings_desc}</li>
                                </ul>
                            </div>
                        </>
                    )}
                </div>

                {/* Explicit Confirmation Overlay for Push / Pull / Enable Auto-Sync */}
                {confirmState && (
                    <div className="absolute inset-0 z-20 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4">
                        <div className="bg-white rounded-xl shadow-2xl border border-[#ADB9C9] max-w-sm w-full p-5 space-y-4">
                            <div className="flex items-start gap-3">
                                <div className={`p-2 rounded-lg flex-shrink-0 ${confirmState.kind === 'pull' ? 'bg-[#0081D5]/15 text-[#0081D5]' : 'bg-[#0F9D58]/15 text-[#0F9D58]'}`}>
                                    <AlertTriangle size={20} />
                                </div>
                                <div>
                                    <h3 className="font-bold text-[#374355] text-base">
                                        {confirmState.kind === 'push'
                                            ? t.sheets_confirm_push_title
                                            : confirmState.kind === 'pull'
                                                ? t.sheets_confirm_pull_title
                                                : t.sheets_confirm_autosync_title}
                                    </h3>
                                    <p className="text-xs text-[#53657D] mt-1 leading-relaxed">
                                        {confirmState.kind === 'push'
                                            ? t.sheets_confirm_push_desc
                                            : confirmState.kind === 'pull'
                                                ? t.sheets_confirm_pull_desc
                                                : t.sheets_confirm_autosync_desc}
                                    </p>
                                </div>
                            </div>

                            {confirmState.kind !== 'enable_autosync' && (
                                <div className="bg-[#EBEFF3]/70 rounded-lg p-3 text-xs text-[#374355] space-y-1">
                                    <div><strong>Sheet:</strong> {sheetMeta?.title}</div>
                                    <div><strong>Scope:</strong> {confirmState.scope === 'all' ? t.sheets_scope_all : `${store.activeYear}-${store.activeYear + 1}`}</div>
                                    <div><strong>{t.classes_count}:</strong> {confirmState.classCount}</div>
                                    <div>
                                        <strong>{confirmState.kind === 'push' ? t.holidays_tab : t.pers_holiday}:</strong>{' '}
                                        {confirmState.kind === 'push' ? confirmState.holidayCount : confirmState.personalHolidayCount}
                                    </div>
                                    {confirmState.kind === 'push' && (
                                        <div><strong>{SHEET_TABS.GENERATED}:</strong> {confirmState.generatedCount} {t.lessons.toLowerCase()}</div>
                                    )}
                                </div>
                            )}

                            <div className="flex gap-2 justify-end">
                                <button
                                    onClick={() => setConfirmState(null)}
                                    className="px-4 py-2 rounded-lg border border-[#ADB9C9] text-xs font-bold text-[#53657D] hover:bg-[#EBEFF3]"
                                >
                                    {t.cancel_btn}
                                </button>
                                <button
                                    onClick={handleExecuteConfirmed}
                                    className={`px-4 py-2 rounded-lg text-xs font-bold text-white shadow-sm ${confirmState.kind === 'pull' ? 'bg-[#0081D5] hover:bg-[#0071bb]' : 'bg-[#0F9D58] hover:bg-[#0d8b4e]'}`}
                                >
                                    {confirmState.kind === 'enable_autosync' ? t.sheets_enable_btn : t.sheets_confirm_btn}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
