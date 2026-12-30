import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { Appointment, ClientProfile, Language, PersonalHolidays } from '../types';
import { CONSTANTS } from '../constants';
import { Logic } from '../utils/helpers';
import { googleSignIn } from '../utils/googleAuth';
import {
    CalendarApiError,
    GoogleCalendarSummary,
    PlannedCalendarSync,
    executeCalendarSync,
    listUserCalendars,
    planCalendarSync
} from '../utils/googleCalendar';
import {
    X,
    Calendar,
    RefreshCw,
    Loader2,
    CheckCircle2,
    AlertTriangle,
    ArrowRight,
    Building2,
    Home,
    ShieldCheck,
    Plus,
    Pencil,
    Trash2
} from 'lucide-react';

interface Props {
    appointments: Appointment[];
    clients: ClientProfile[];
    effectiveHolidays: PersonalHolidays;
    academicYearStart: number;
    user: User | null;
    token: string | null;
    onAuthChange: (user: User | null, token: string | null) => void;
    onUpdateClientCalendar: (clientId: string, calendarId: string, calendarName: string) => void;
    onShowToast: (msg: string, type?: 'success' | 'error') => void;
    onClose: () => void;
    lang: Language;
}

const UNASSIGNED_KEY = '__unassigned__';

export const GoogleCalendarSyncModal: React.FC<Props> = ({
    appointments,
    clients,
    effectiveHolidays,
    academicYearStart,
    user,
    token,
    onAuthChange,
    onUpdateClientCalendar,
    onShowToast,
    onClose,
    lang
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const yearLabel = Logic.formatAcademicYear(academicYearStart);

    const [isLoggingIn, setIsLoggingIn] = useState(false);
    const [authError, setAuthError] = useState<string | null>(null);
    const [calendars, setCalendars] = useState<GoogleCalendarSummary[]>([]);
    const [loadingCals, setLoadingCals] = useState(false);
    const [calError, setCalError] = useState<string | null>(null);
    const [needsReconnect, setNeedsReconnect] = useState(false);

    // Routing mode: default to single calendar when no client has a saved calendar yet
    const [routingMode, setRoutingMode] = useState<'single' | 'per_client'>(() =>
        clients.some(c => Boolean(c.googleCalendarId)) ? 'per_client' : 'single'
    );
    const [singleCalendarId, setSingleCalendarId] = useState<string>('');
    const [clientCalendarMap, setClientCalendarMap] = useState<Record<string, string>>(() => {
        const init: Record<string, string> = {};
        clients.forEach(c => {
            if (c.googleCalendarId) init[c.id] = c.googleCalendarId;
        });
        return init;
    });

    // Selection & options
    const [selectedApptIds, setSelectedApptIds] = useState<Set<string>>(
        () => new Set(appointments.map(a => a.id))
    );
    const [privacyMode, setPrivacyMode] = useState(false);
    const [includeClientPrefix, setIncludeClientPrefix] = useState(true);

    // Two-step preview -> confirm -> execute state
    const [isPlanning, setIsPlanning] = useState(false);
    const [plans, setPlans] = useState<PlannedCalendarSync[] | null>(null);
    const [isSyncing, setIsSyncing] = useState(false);
    const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);
    const [rateLimitNotice, setRateLimitNotice] = useState<string | null>(null);
    const [syncSummary, setSyncSummary] = useState<{ created: number; updated: number; deleted: number } | null>(null);
    const abortControllerRef = useRef<AbortController | null>(null);

    useEffect(() => {
        return () => {
            abortControllerRef.current?.abort();
        };
    }, []);

    const clientsById = useMemo(() => {
        const m = new Map<string, ClientProfile>();
        clients.forEach(c => m.set(c.id, c));
        return m;
    }, [clients]);

    const groupedByClient = useMemo(() => {
        const groups: Array<{ key: string; client?: ClientProfile; label: string; appts: Appointment[] }> = [];
        const bucket = new Map<string, Appointment[]>();
        appointments.forEach(a => {
            const key = a.clientId && clientsById.has(a.clientId) ? a.clientId : UNASSIGNED_KEY;
            const arr = bucket.get(key) || [];
            arr.push(a);
            bucket.set(key, arr);
        });

        clients.forEach(c => {
            const list = bucket.get(c.id);
            if (list && list.length > 0) {
                groups.push({ key: c.id, client: c, label: c.name, appts: list });
            }
        });
        const unassigned = bucket.get(UNASSIGNED_KEY);
        if (unassigned && unassigned.length > 0) {
            groups.push({ key: UNASSIGNED_KEY, label: t.gcal_unassigned, appts: unassigned });
        }
        return groups;
    }, [appointments, clients, clientsById, t.gcal_unassigned]);

    const handleCalendarError = (err: any, fallback: string, partialCounts?: { created: number; updated: number; deleted: number }) => {
        const partialTotal = partialCounts
            ? partialCounts.created + partialCounts.updated + partialCounts.deleted
            : 0;
        const partialNote = partialTotal > 0
            ? (lang === 'ja'
                ? ` (${partialTotal}件は同期済みです。少し待ってから「変更をプレビュー」を押すと、重複なしで続きから再開できます。)`
                : ` (${partialTotal} event${partialTotal === 1 ? '' : 's'} already synced. Wait a moment and click Preview Changes to safely resume without duplicates.)`)
            : '';

        if (err instanceof CalendarApiError) {
            const msg = err.message || fallback;
            const lowerMsg = msg.toLowerCase();
            const lowerReason = (err.reason || '').toLowerCase();
            const isApiDisabled =
                err.reason === 'SERVICE_DISABLED' ||
                err.reason === 'accessNotConfigured' ||
                lowerMsg.includes('has not been used in project') ||
                lowerMsg.includes('is disabled');
            if (isApiDisabled) {
                setNeedsReconnect(false);
                setCalError(
                    lang === 'ja'
                        ? `Google Cloud側で Google Calendar API が有効になっていません。詳細: ${msg}`
                        : `Google Calendar API is not enabled on your Google Cloud project yet. Details: ${msg}`
                );
                return;
            }
            if (
                err.status === 401 ||
                err.reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' ||
                err.reason === 'insufficientPermissions' ||
                lowerMsg.includes('insufficient')
            ) {
                setNeedsReconnect(true);
                setCalError(`${t.gcal_reconnect_notice} (${msg})`);
                return;
            }
            const isRateLimit =
                err.status === 429 ||
                lowerReason.includes('ratelimit') ||
                lowerReason.includes('quotaexceeded') ||
                lowerReason.includes('usagelimit') ||
                lowerMsg.includes('rate limit') ||
                lowerMsg.includes('usage limits') ||
                lowerMsg.includes('too many requests');
            if (isRateLimit) {
                setCalError(
                    (lang === 'ja'
                        ? `Google Calendar の書き込み制限に達しました。1分ほど待ってから再試行するか、クライアント単位で分割して同期してください。`
                        : `Google Calendar temporarily paused writes due to rate limits. Please wait a minute and try again, or sync one client group at a time.`) +
                    partialNote
                );
                return;
            }
            setCalError(`${msg} (HTTP ${err.status})${partialNote}`);
            return;
        }
        setCalError(`${err?.message || fallback}${partialNote}`);
    };

    const loadCalendars = async (accessToken: string) => {
        setLoadingCals(true);
        setCalError(null);
        setNeedsReconnect(false);
        try {
            const list = await listUserCalendars(accessToken);
            setCalendars(list);
            const primary = list.find(c => c.primary) || list[0];
            if (primary && !singleCalendarId) {
                setSingleCalendarId(primary.id);
            }
        } catch (err: any) {
            handleCalendarError(err, 'Failed to load Google Calendars.');
        } finally {
            setLoadingCals(false);
        }
    };

    useEffect(() => {
        if (token) {
            loadCalendars(token);
        }
    }, [token]);

    const handleConnectGoogle = async () => {
        setIsLoggingIn(true);
        setAuthError(null);
        setCalError(null);
        try {
            const res = await googleSignIn();
            const sameToken = res.accessToken === token;
            onAuthChange(res.user, res.accessToken);
            if (sameToken) {
                await loadCalendars(res.accessToken);
            }
        } catch (err: any) {
            setAuthError(err?.message || 'Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
        } finally {
            setIsLoggingIn(false);
        }
    };

    const toggleGroup = (appts: Appointment[]) => {
        setSelectedApptIds(prev => {
            const next = new Set(prev);
            const allSelected = appts.every(a => next.has(a.id));
            appts.forEach(a => {
                if (allSelected) next.delete(a.id);
                else next.add(a.id);
            });
            return next;
        });
    };

    const toggleAppt = (id: string) => {
        setSelectedApptIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const setClientTargetCalendar = (groupKey: string, calId: string) => {
        setClientCalendarMap(prev => ({ ...prev, [groupKey]: calId }));
        if (groupKey !== UNASSIGNED_KEY && calId) {
            const cal = calendars.find(c => c.id === calId);
            if (cal) onUpdateClientCalendar(groupKey, cal.id, cal.summary);
        }
    };

    const handlePreview = async () => {
        if (!token) return;
        const chosen = appointments.filter(a => selectedApptIds.has(a.id));
        if (chosen.length === 0) return;

        // Bucket chosen classes by destination calendarId
        const byCalendar = new Map<string, Appointment[]>();
        if (routingMode === 'single') {
            if (!singleCalendarId) return;
            byCalendar.set(singleCalendarId, chosen);
        } else {
            chosen.forEach(a => {
                const key = a.clientId && clientsById.has(a.clientId) ? a.clientId : UNASSIGNED_KEY;
                const calId = clientCalendarMap[key];
                if (!calId) return; // Skipped
                const arr = byCalendar.get(calId) || [];
                arr.push(a);
                byCalendar.set(calId, arr);
            });
        }

        if (byCalendar.size === 0) {
            setCalError(lang === 'ja' ? '送信先カレンダーを少なくとも1つ選択してください。' : 'Select at least one target Google Calendar.');
            return;
        }

        setIsPlanning(true);
        setCalError(null);
        setSyncSummary(null);
        try {
            const nextPlans: PlannedCalendarSync[] = [];
            const removeMissingFullYear = routingMode === 'single' && chosen.length === appointments.length;
            for (const [calId, appts] of byCalendar.entries()) {
                const calObj = calendars.find(c => c.id === calId);
                const plan = await planCalendarSync(
                    calId,
                    calObj?.summary || calId,
                    token,
                    appts,
                    effectiveHolidays,
                    academicYearStart,
                    { privacyMode, includeClientPrefix, clientsById },
                    removeMissingFullYear
                );
                nextPlans.push(plan);
            }
            setPlans(nextPlans);
        } catch (err: any) {
            handleCalendarError(err, 'Could not preview Google Calendar changes.');
        } finally {
            setIsPlanning(false);
        }
    };

    const handleConfirmSync = async () => {
        if (!token || !plans) return;
        const totalOps = plans.reduce((s, p) => s + p.toCreate.length + p.toUpdate.length + p.toDelete.length, 0);
        if (totalOps === 0) {
            setPlans(null);
            onShowToast(t.gcal_nothing_to_do, 'success');
            return;
        }

        const controller = new AbortController();
        abortControllerRef.current = controller;
        setIsSyncing(true);
        setCalError(null);
        setRateLimitNotice(null);
        let doneSoFar = 0;
        const totals = { created: 0, updated: 0, deleted: 0 };
        let currentPlanCounts = { created: 0, updated: 0, deleted: 0 };

        try {
            for (const plan of plans) {
                const planTotal = plan.toCreate.length + plan.toUpdate.length + plan.toDelete.length;
                if (planTotal === 0) continue;
                currentPlanCounts = { created: 0, updated: 0, deleted: 0 };
                const res = await executeCalendarSync(
                    token,
                    plan,
                    (done, _t, calName) => {
                        setRateLimitNotice(null);
                        setProgress({ done: doneSoFar + done, total: totalOps, label: calName });
                    },
                    {
                        signal: controller.signal,
                        onCounts: (c) => {
                            currentPlanCounts = c;
                        },
                        onRateLimit: (waitMs, attempt) => {
                            const secs = Math.max(1, Math.round(waitMs / 1000));
                            setRateLimitNotice(
                                lang === 'ja'
                                    ? `Google側の一時的な制限のため、${secs}秒待機して再試行中… (${attempt}回目)`
                                    : `Google rate limit hit — pausing ${secs}s before retrying (attempt ${attempt})…`
                            );
                        }
                    }
                );
                doneSoFar += planTotal;
                totals.created += res.created;
                totals.updated += res.updated;
                totals.deleted += res.deleted;
                currentPlanCounts = { created: 0, updated: 0, deleted: 0 };
            }
            setSyncSummary(totals);
            setPlans(null);
            onShowToast(
                `${t.gcal_done_toast} (+${totals.created} / ~${totals.updated} / -${totals.deleted})`,
                'success'
            );
        } catch (err: any) {
            const combined = {
                created: totals.created + currentPlanCounts.created,
                updated: totals.updated + currentPlanCounts.updated,
                deleted: totals.deleted + currentPlanCounts.deleted
            };
            const appliedCount = combined.created + combined.updated + combined.deleted;
            if (err?.name === 'AbortError') {
                if (appliedCount > 0) {
                    setSyncSummary(combined);
                    setPlans(null);
                    setCalError(
                        lang === 'ja'
                            ? `同期を中止しました (${appliedCount}件は同期済み)。「変更をプレビュー」で重複なく続きを再開できます。`
                            : `Sync cancelled (${appliedCount} event${appliedCount === 1 ? '' : 's'} already synced). Click Preview Changes to resume safely without duplicates.`
                    );
                }
            } else {
                if (appliedCount > 0) {
                    // Clear stale plan so retrying always re-checks Google Calendar via ysKey and avoids duplicates
                    setPlans(null);
                }
                handleCalendarError(err, 'Google Calendar sync failed.', combined);
            }
        } finally {
            abortControllerRef.current = null;
            setIsSyncing(false);
            setProgress(null);
            setRateLimitNotice(null);
        }
    };

    const totalPendingOps = plans
        ? plans.reduce((s, p) => s + p.toCreate.length + p.toUpdate.length + p.toDelete.length, 0)
        : 0;

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden border border-[#ADB9C9]">
                {/* Header */}
                <div className="px-5 py-4 bg-[#374355] text-white flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 rounded-xl bg-[#0081D5]/25 text-white">
                            <Calendar size={20} />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-base sm:text-lg font-bold truncate">
                                {t.gcal_title} <span className="text-white/70 font-normal">({yearLabel})</span>
                            </h2>
                            <p className="text-[11px] text-white/75 truncate">{t.gcal_subtitle}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-white/80 hover:text-white">
                        <X size={20} />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                    {/* Signed-out or reconnect needed */}
                    {(!token || needsReconnect) && (
                        <div className="p-6 rounded-xl border border-[#ADB9C9] bg-[#EBEFF3]/40 text-center space-y-4">
                            <div className="w-12 h-12 rounded-2xl bg-[#0081D5]/10 text-[#0081D5] flex items-center justify-center mx-auto">
                                <Calendar size={24} />
                            </div>
                            <div className="space-y-1 max-w-md mx-auto">
                                <div className="text-sm font-bold text-[#374355]">
                                    {needsReconnect ? t.gcal_reconnect_notice : t.gcal_title}
                                </div>
                                <p className="text-xs text-[#53657D]">{t.gcal_confirm_notice}</p>
                            </div>
                            {(authError || calError) && (
                                <div className="text-xs text-[#D1335B] bg-[#D1335B]/10 border border-[#D1335B]/20 rounded-lg px-3 py-2 max-w-md mx-auto">
                                    {authError || calError}
                                </div>
                            )}
                            <button
                                type="button"
                                onClick={handleConnectGoogle}
                                disabled={isLoggingIn}
                                className="inline-flex items-center gap-3 px-5 py-2.5 rounded-lg bg-white border border-[#dadce0] hover:bg-[#f8f9fa] shadow-sm text-sm font-medium text-[#3c4043] disabled:opacity-50"
                            >
                                {isLoggingIn ? (
                                    <Loader2 size={18} className="animate-spin text-[#0081D5]" />
                                ) : (
                                    <svg width="18" height="18" viewBox="0 0 48 48">
                                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                                    </svg>
                                )}
                                <span>{isLoggingIn ? t.sheets_signing_in : t.sheets_sign_in_btn}</span>
                            </button>
                        </div>
                    )}

                    {/* Connected View */}
                    {token && !needsReconnect && (
                        <>
                            {/* Connected bar */}
                            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#0F9D58]/10 border border-[#0F9D58]/25 text-xs">
                                <span className="font-bold text-[#0F9D58] flex items-center gap-1.5">
                                    <CheckCircle2 size={14} /> {t.sheets_connected_account}: {user?.email || 'Google'}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => loadCalendars(token)}
                                    disabled={loadingCals}
                                    className="inline-flex items-center gap-1 text-[#0F9D58] font-bold hover:underline disabled:opacity-50"
                                >
                                    <RefreshCw size={12} className={loadingCals ? 'animate-spin' : ''} />
                                    {t.gcal_refresh_calendars}
                                </button>
                            </div>

                            {calError && (
                                <div className="flex items-start gap-2 text-xs text-[#D1335B] bg-[#D1335B]/10 border border-[#D1335B]/25 rounded-lg p-3">
                                    <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
                                    <span>{calError}</span>
                                </div>
                            )}

                            {/* Completion Summary */}
                            {syncSummary && (
                                <div className="p-4 rounded-xl bg-[#03BD5B]/10 border border-[#03BD5B]/30 flex items-center gap-3">
                                    <CheckCircle2 size={22} className="text-[#028741] flex-shrink-0" />
                                    <div className="text-xs text-[#374355]">
                                        <div className="font-bold text-sm text-[#028741]">{t.gcal_done_toast}</div>
                                        <div className="mt-0.5">
                                            +{syncSummary.created} {t.gcal_to_create} · {syncSummary.updated} {t.gcal_to_update} · {syncSummary.deleted} {t.gcal_to_delete}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Progress Bar */}
                            {isSyncing && progress && (
                                <div className="p-4 rounded-xl bg-[#0081D5]/5 border border-[#0081D5]/25 space-y-2">
                                    <div className="flex items-center justify-between text-xs font-bold text-[#0081D5]">
                                        <span className="flex items-center gap-1.5">
                                            <Loader2 size={14} className="animate-spin" /> {t.gcal_syncing} ({progress.label})
                                        </span>
                                        <span>{progress.done} / {progress.total}</span>
                                    </div>
                                    <div className="w-full h-2 bg-[#EBEFF3] rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-[#0081D5] transition-all"
                                            style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
                                        />
                                    </div>
                                    {rateLimitNotice && (
                                        <div className="text-[11px] font-medium text-[#d97526] bg-[#FF9947]/10 border border-[#FF9947]/25 rounded-lg px-2.5 py-1.5">
                                            {rateLimitNotice}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Step 2: Confirmation Preview */}
                            {plans && !isSyncing && (
                                <div className="space-y-3">
                                    <div className="p-3 rounded-xl bg-[#FF9947]/10 border border-[#FF9947]/30 flex items-start gap-2.5 text-xs text-[#374355]">
                                        <ShieldCheck size={16} className="text-[#d97526] flex-shrink-0 mt-0.5" />
                                        <span>{t.gcal_confirm_notice}</span>
                                    </div>

                                    {plans.map(plan => {
                                        const calMeta = calendars.find(c => c.id === plan.calendarId);
                                        return (
                                            <div key={plan.calendarId} className="rounded-xl border border-[#ADB9C9] overflow-hidden">
                                                <div className="px-4 py-2.5 bg-[#EBEFF3]/70 flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 font-bold text-sm text-[#374355]">
                                                        <span
                                                            className="w-3 h-3 rounded-full flex-shrink-0"
                                                            style={{ backgroundColor: calMeta?.backgroundColor || '#0081D5' }}
                                                        />
                                                        {plan.calendarName}
                                                    </div>
                                                    <span className="text-[11px] text-[#53657D] font-medium">
                                                        {plan.unchangedCount} {t.gcal_unchanged}
                                                    </span>
                                                </div>
                                                <div className="p-3 grid grid-cols-3 gap-2 text-center">
                                                    <div className="p-2 rounded-lg bg-[#03BD5B]/10">
                                                        <div className="text-lg font-bold text-[#028741] flex items-center justify-center gap-1">
                                                            <Plus size={14} /> {plan.toCreate.length}
                                                        </div>
                                                        <div className="text-[10px] font-bold text-[#028741] uppercase">{t.gcal_to_create}</div>
                                                    </div>
                                                    <div className="p-2 rounded-lg bg-[#0081D5]/10">
                                                        <div className="text-lg font-bold text-[#0081D5] flex items-center justify-center gap-1">
                                                            <Pencil size={13} /> {plan.toUpdate.length}
                                                        </div>
                                                        <div className="text-[10px] font-bold text-[#0081D5] uppercase">{t.gcal_to_update}</div>
                                                    </div>
                                                    <div className="p-2 rounded-lg bg-[#D1335B]/10">
                                                        <div className="text-lg font-bold text-[#D1335B] flex items-center justify-center gap-1">
                                                            <Trash2 size={13} /> {plan.toDelete.length}
                                                        </div>
                                                        <div className="text-[10px] font-bold text-[#D1335B] uppercase">{t.gcal_to_delete}</div>
                                                    </div>
                                                </div>
                                                {plan.toDelete.length > 0 && (
                                                    <div className="px-4 pb-3 text-[11px] text-[#D1335B]">
                                                        {plan.toDelete.slice(0, 5).map(d => (
                                                            <div key={d.eventId} className="truncate">• {d.dateStr}: {d.summary}</div>
                                                        ))}
                                                        {plan.toDelete.length > 5 && (
                                                            <div className="text-[#8393A7]">+{plan.toDelete.length - 5} more...</div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}

                                    {totalPendingOps === 0 && (
                                        <div className="text-center text-sm font-bold text-[#028741] py-2">
                                            {t.gcal_nothing_to_do}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Step 1: Configuration */}
                            {!plans && !isSyncing && (
                                <div className="space-y-4">
                                    {/* Routing mode toggle */}
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-bold text-[#8393A7]">{t.gcal_mode_label}</label>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setRoutingMode('per_client')}
                                                className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                                                    routingMode === 'per_client'
                                                        ? 'bg-[#0081D5]/10 border-[#0081D5] text-[#0081D5]'
                                                        : 'bg-white border-[#C9D3DF] text-[#53657D] hover:bg-[#EBEFF3]'
                                                }`}
                                            >
                                                {t.gcal_mode_per_client}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setRoutingMode('single')}
                                                className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                                                    routingMode === 'single'
                                                        ? 'bg-[#0081D5]/10 border-[#0081D5] text-[#0081D5]'
                                                        : 'bg-white border-[#C9D3DF] text-[#53657D] hover:bg-[#EBEFF3]'
                                                }`}
                                            >
                                                {t.gcal_mode_single}
                                            </button>
                                        </div>
                                    </div>

                                    {loadingCals ? (
                                        <div className="flex items-center justify-center py-6 text-xs text-[#53657D] gap-2">
                                            <Loader2 size={16} className="animate-spin text-[#0081D5]" /> Loading calendars...
                                        </div>
                                    ) : calendars.length === 0 ? (
                                        <div className="text-xs text-[#8393A7] text-center py-4">{t.gcal_no_calendars}</div>
                                    ) : (
                                        <>
                                            {/* Single target calendar selector */}
                                            {routingMode === 'single' && (
                                                <div className="space-y-1.5">
                                                    <label className="text-xs font-bold text-[#8393A7]">{t.gcal_target_label}</label>
                                                    <select
                                                        value={singleCalendarId}
                                                        onChange={e => setSingleCalendarId(e.target.value)}
                                                        className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm bg-white text-[#374355] font-medium"
                                                    >
                                                        {calendars.map(c => (
                                                            <option key={c.id} value={c.id}>
                                                                {c.summary}{c.primary ? ` (${t.gcal_primary_badge})` : ''}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            )}

                                            {/* Class / Client list */}
                                            <div className="space-y-2">
                                                <div className="flex items-center justify-between">
                                                    <label className="text-xs font-bold text-[#8393A7]">
                                                        {t.gcal_select_classes} ({selectedApptIds.size}/{appointments.length})
                                                    </label>
                                                    <div className="flex gap-2 text-[11px] font-bold">
                                                        <button
                                                            type="button"
                                                            onClick={() => setSelectedApptIds(new Set(appointments.map(a => a.id)))}
                                                            className="text-[#0081D5] hover:underline"
                                                        >
                                                            {t.select_all}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setSelectedApptIds(new Set())}
                                                            className="text-[#8393A7] hover:underline"
                                                        >
                                                            {t.select_none}
                                                        </button>
                                                    </div>
                                                </div>

                                                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                                    {groupedByClient.map(group => {
                                                        const allChecked = group.appts.every(a => selectedApptIds.has(a.id));
                                                        const someChecked = group.appts.some(a => selectedApptIds.has(a.id));
                                                        return (
                                                            <div key={group.key} className="rounded-xl border border-[#C9D3DF] bg-[#F8FAFC] p-3 space-y-2">
                                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                                    <label className="flex items-center gap-2 cursor-pointer font-bold text-xs text-[#374355]">
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={allChecked}
                                                                            ref={el => { if (el) el.indeterminate = !allChecked && someChecked; }}
                                                                            onChange={() => toggleGroup(group.appts)}
                                                                        />
                                                                        {group.client?.type === 'in_house' ? (
                                                                            <Home size={13} className="text-[#0081D5]" />
                                                                        ) : (
                                                                            <Building2 size={13} className="text-[#5E35B1]" />
                                                                        )}
                                                                        <span>{group.label}</span>
                                                                        <span className="text-[11px] font-normal text-[#8393A7]">({group.appts.length})</span>
                                                                    </label>

                                                                    {routingMode === 'per_client' && (
                                                                        <div className="flex items-center gap-1.5">
                                                                            <ArrowRight size={12} className="text-[#8393A7]" />
                                                                            <select
                                                                                value={clientCalendarMap[group.key] || ''}
                                                                                onChange={e => setClientTargetCalendar(group.key, e.target.value)}
                                                                                className="border border-[#ADB9C9] rounded-lg px-2 py-1 text-xs bg-white text-[#374355] font-medium max-w-[200px]"
                                                                            >
                                                                                <option value="">{t.gcal_skip_client}</option>
                                                                                {calendars.map(c => (
                                                                                    <option key={c.id} value={c.id}>
                                                                                        {c.summary}{c.primary ? ` (${t.gcal_primary_badge})` : ''}
                                                                                    </option>
                                                                                ))}
                                                                            </select>
                                                                        </div>
                                                                    )}
                                                                </div>

                                                                <div className="flex flex-wrap gap-1.5 pl-5">
                                                                    {group.appts.map(a => {
                                                                        const checked = selectedApptIds.has(a.id);
                                                                        return (
                                                                            <button
                                                                                key={a.id}
                                                                                type="button"
                                                                                onClick={() => toggleAppt(a.id)}
                                                                                className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                                                                                    checked
                                                                                        ? 'bg-[#0081D5]/10 border-[#0081D5]/40 text-[#005b96]'
                                                                                        : 'bg-white border-[#C9D3DF] text-[#8393A7] line-through'
                                                                                }`}
                                                                            >
                                                                                {a.title || t.new_lesson}
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>

                                            {/* Options */}
                                            <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#374355]">
                                                <label className="flex items-center gap-2 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={includeClientPrefix}
                                                        onChange={e => setIncludeClientPrefix(e.target.checked)}
                                                    />
                                                    <span>{t.gcal_include_prefix}</span>
                                                </label>
                                                <label className="flex items-center gap-2 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={privacyMode}
                                                        onChange={e => setPrivacyMode(e.target.checked)}
                                                    />
                                                    <span>{t.hide_student_names}</span>
                                                </label>
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-3 bg-[#EBEFF3]/60 border-t border-[#C9D3DF] flex items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            if (isSyncing) {
                                abortControllerRef.current?.abort();
                            } else if (plans) {
                                setPlans(null);
                            } else {
                                onClose();
                            }
                        }}
                        className="px-4 py-2 rounded-lg text-xs font-bold text-[#53657D] hover:bg-[#EBEFF3]"
                    >
                        {isSyncing ? t.cancel_btn : plans ? t.wizard_back_btn : t.cancel_btn}
                    </button>

                    {token && !needsReconnect && !plans && (
                        <button
                            type="button"
                            onClick={handlePreview}
                            disabled={isPlanning || loadingCals || selectedApptIds.size === 0 || calendars.length === 0}
                            className="px-4 py-2 rounded-lg bg-[#0081D5] hover:bg-[#006db5] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
                        >
                            {isPlanning ? <Loader2 size={14} className="animate-spin" /> : <Calendar size={14} />}
                            {t.gcal_preview_btn}
                        </button>
                    )}

                    {token && !needsReconnect && plans && !isSyncing && (
                        <button
                            type="button"
                            onClick={handleConfirmSync}
                            disabled={totalPendingOps === 0}
                            className="px-4 py-2 rounded-lg bg-[#0F9D58] hover:bg-[#0b8043] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40"
                        >
                            <CheckCircle2 size={14} />
                            {t.gcal_confirm_btn} ({totalPendingOps})
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};
