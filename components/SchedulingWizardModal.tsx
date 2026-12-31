import React, { useMemo, useState } from 'react';
import {
    Appointment,
    AutoScheduleParams,
    AutoScheduleCandidate,
    ClientProfile,
    PersonalHolidays,
    Language
} from '../types';
import { CONSTANTS } from '../constants';
import { Logic } from '../utils/helpers';
import {
    X,
    Wand2,
    AlertTriangle,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Calendar,
    Clock,
    Target,
    Sparkles,
    Palmtree,
    ShieldCheck,
    ExternalLink,
    Building2,
    MapPin,
    Layers,
    ChevronDown,
    ChevronUp
} from 'lucide-react';
import { MiniCalendarDatePicker } from './MiniCalendarDatePicker';
import { WeeksOfMonthPicker } from './WeeksOfMonthPicker';

interface Props {
    appointments: Appointment[];
    clients?: ClientProfile[];
    personalHolidays: PersonalHolidays;
    academicYearStart: number;
    initialAppt?: Appointment | null;
    onApply: (appt: Appointment, jumpToDate?: string) => void;
    onApplyBatch?: (appts: Appointment[], jumpToDate?: string) => void;
    onClose: () => void;
    lang: Language;
}

export const SchedulingWizardModal: React.FC<Props> = ({
    appointments,
    clients = [],
    personalHolidays,
    academicYearStart,
    initialAppt,
    onApply,
    onApplyBatch,
    onClose,
    lang
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const yearMin = `${academicYearStart}-04-01`;
    const yearMax = `${academicYearStart + 1}-03-31`;

    const buildParamsFromAppt = (source?: Appointment | null): AutoScheduleParams => {
        const linkedClient = source?.clientId ? clients.find(c => c.id === source.clientId) : undefined;
        return {
            existingId: source?.id,
            title: source?.title || '',
            location: source?.location || '',
            clientId: source?.clientId || undefined,
            daysOfWeek: source?.daysOfWeek?.length ? [...source.daysOfWeek] : [1],
            frequency: source?.frequency || 'Weekly',
            ...(source?.dayFrequencies ? { dayFrequencies: { ...source.dayFrequencies } } : {}),
            ...(source?.dayTimes ? { dayTimes: Logic.sanitizeDayTimes(source.dayTimes) } : {}),
            ...(source?.weeksOfMonth && source.weeksOfMonth.length > 0 ? { weeksOfMonth: [...source.weeksOfMonth] } : {}),
            startHour: source?.startHour ?? 16,
            startMinute: source?.startMinute ?? 0,
            durationMinutes: source?.durationMinutes ?? 45,
            targetLessons: source?.targetLessons ?? 35,
            startDate: yearMin,
            endDate: yearMax,
            skipHolidays: true,
            skipObon: linkedClient ? linkedClient.observeObon !== false : true,
            observeSummerVacation: Boolean(source?.observeSummerVacation || linkedClient?.observeSummerVacation),
            avoidConflicts: true,
            allowExtraWeeks: true,
            allowConflictFallback: true,
            distribution: 'even'
        };
    };

    const isInitialExisting = Boolean(
        initialAppt && appointments.some(a => a.id === initialAppt.id)
    );

    const [step, setStep] = useState<1 | 2>(1);
    const [mode, setMode] = useState<'new' | 'existing'>(isInitialExisting ? 'existing' : 'new');
    const [selectedExistingId, setSelectedExistingId] = useState<string>(
        isInitialExisting && initialAppt ? initialAppt.id : (appointments[0]?.id || '')
    );
    const [keepSeriesTogether, setKeepSeriesTogether] = useState(true);
    const [preserveQuotas, setPreserveQuotas] = useState(true);
    const [selectedSeriesIds, setSelectedSeriesIds] = useState<Set<string>>(() => {
        const anchor = isInitialExisting && initialAppt ? initialAppt : undefined;
        if (!anchor) return new Set();
        return new Set(Logic.findSameLocationSeries(anchor, appointments).map(a => a.id));
    });
    const [seriesTargets, setSeriesTargets] = useState<Record<string, number>>(() => {
        const anchor = isInitialExisting && initialAppt ? initialAppt : undefined;
        if (!anchor) return {};
        const map: Record<string, number> = {};
        Logic.findSameLocationSeries(anchor, appointments).forEach(a => {
            map[a.id] = Math.max(0, a.targetLessons ?? 0);
        });
        return map;
    });
    const [expandedSeriesPreviewId, setExpandedSeriesPreviewId] = useState<string | null>(null);
    const [params, setParams] = useState<AutoScheduleParams>(() => {
        const base = buildParamsFromAppt(initialAppt);
        if (isInitialExisting && initialAppt) {
            const series = Logic.findSameLocationSeries(initialAppt, appointments);
            if (series.length > 1) {
                const linkedClients = series
                    .map(a => (a.clientId ? clients.find(c => c.id === a.clientId) : undefined))
                    .filter((c): c is ClientProfile => Boolean(c));
                if (linkedClients.length > 0) {
                    base.skipObon = linkedClients.some(c => c.observeObon !== false);
                    base.observeSummerVacation = base.observeSummerVacation || linkedClients.some(c => Boolean(c.observeSummerVacation));
                }
                if (series.some(a => a.frequency === 'Weekly' && (!a.weeksOfMonth || a.weeksOfMonth.length >= 5))) {
                    base.frequency = 'Weekly';
                    delete base.weeksOfMonth;
                    delete base.dayFrequencies;
                }
            }
        }
        return base;
    });
    const [selectedDates, setSelectedDates] = useState<Set<string>>(new Set());

    const anchorAppt = useMemo(
        () => (mode === 'existing' ? appointments.find(a => a.id === selectedExistingId) : undefined),
        [mode, appointments, selectedExistingId]
    );

    const sameLocationSeries = useMemo(
        () => (anchorAppt ? Logic.findSameLocationSeries(anchorAppt, appointments) : []),
        [anchorAppt, appointments]
    );

    const includedSeriesAppts = useMemo(() => {
        if (mode !== 'existing' || !anchorAppt) return [];
        if (!keepSeriesTogether || sameLocationSeries.length <= 1) return [anchorAppt];
        const chosen = sameLocationSeries.filter(a => a.id === anchorAppt.id || selectedSeriesIds.has(a.id));
        return chosen.length > 0 ? chosen : [anchorAppt];
    }, [mode, anchorAppt, keepSeriesTogether, sameLocationSeries, selectedSeriesIds]);

    const isSeriesActive = mode === 'existing' && keepSeriesTogether && includedSeriesAppts.length > 1;
    const isPreserveQuotasActive = isSeriesActive && preserveQuotas;

    const getMemberTarget = (member: Appointment): number => {
        const val = seriesTargets[member.id];
        return Math.max(0, val !== undefined ? val : (member.targetLessons ?? 0));
    };

    const setMemberTarget = (memberId: string, nextVal: number) => {
        setSeriesTargets(prev => ({ ...prev, [memberId]: Math.max(0, nextVal) }));
    };

    const applyAnchorSelection = (target: Appointment) => {
        const series = Logic.findSameLocationSeries(target, appointments);
        setSelectedExistingId(target.id);
        setSelectedSeriesIds(new Set(series.map(a => a.id)));
        const nextTargets: Record<string, number> = {};
        series.forEach(a => {
            nextTargets[a.id] = Math.max(0, a.targetLessons ?? 0);
        });
        setSeriesTargets(nextTargets);
        setExpandedSeriesPreviewId(null);
        setKeepSeriesTogether(true);
        const nextParams = buildParamsFromAppt(target);
        if (series.length > 1) {
            const linkedClients = series
                .map(a => (a.clientId ? clients.find(c => c.id === a.clientId) : undefined))
                .filter((c): c is ClientProfile => Boolean(c));
            if (linkedClients.length > 0) {
                nextParams.skipObon = linkedClients.some(c => c.observeObon !== false);
                nextParams.observeSummerVacation = nextParams.observeSummerVacation || linkedClients.some(c => Boolean(c.observeSummerVacation));
            }
            if (series.some(a => a.frequency === 'Weekly' && (!a.weeksOfMonth || a.weeksOfMonth.length >= 5))) {
                nextParams.frequency = 'Weekly';
                delete nextParams.weeksOfMonth;
                delete nextParams.dayFrequencies;
            }
        }
        setParams(nextParams);
    };

    const handleModeChange = (nextMode: 'new' | 'existing') => {
        setMode(nextMode);
        if (nextMode === 'existing') {
            const target = appointments.find(a => a.id === selectedExistingId) || appointments[0];
            if (target) applyAnchorSelection(target);
        } else {
            setSelectedSeriesIds(new Set());
            setSeriesTargets({});
            setExpandedSeriesPreviewId(null);
            setParams(prev => ({
                ...prev,
                existingId: undefined,
                title: '',
                location: '',
                clientId: undefined
            }));
        }
    };

    const handleExistingSelect = (id: string) => {
        const found = appointments.find(a => a.id === id);
        if (found) applyAnchorSelection(found);
    };

    const toggleSeriesMember = (id: string) => {
        if (anchorAppt && id === anchorAppt.id) return;
        setSelectedSeriesIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const toggleDay = (dayIdx: number) => {
        setParams(prev => {
            const exists = prev.daysOfWeek.includes(dayIdx);
            if (exists) {
                if (prev.daysOfWeek.length <= 1) return prev;
                return { ...prev, daysOfWeek: prev.daysOfWeek.filter(d => d !== dayIdx) };
            }
            return { ...prev, daysOfWeek: [...prev.daysOfWeek, dayIdx].sort() };
        });
    };

    const selectedClient = useMemo(
        () => (params.clientId ? clients.find(c => c.id === params.clientId) : undefined),
        [params.clientId, clients]
    );

    const seriesClients = useMemo(() => {
        if (!isSeriesActive) return selectedClient ? [selectedClient] : [];
        const map = new Map<string, ClientProfile>();
        includedSeriesAppts.forEach(a => {
            if (!a.clientId) return;
            const c = clients.find(item => item.id === a.clientId);
            if (c) map.set(c.id, c);
        });
        return Array.from(map.values());
    }, [isSeriesActive, includedSeriesAppts, clients, selectedClient]);

    const selectedClientBlackoutSummary = useMemo(() => {
        if (seriesClients.length === 0) return null;
        const daySet = new Set<string>();
        let ruleCount = 0;
        seriesClients.forEach(c => {
            ruleCount += (c.recurringBlackouts || []).length + (c.oneOffBlackouts || []).length;
            Object.keys(Logic.getClientBlackoutMap(c, academicYearStart)).forEach(d => daySet.add(d));
        });
        return { ruleCount, dayCount: daySet.size };
    }, [seriesClients, academicYearStart]);

    const recommendedPoolTarget = useMemo(() => {
        if (!isPreserveQuotasActive) return params.targetLessons;
        return Logic.computeSeriesSharedPoolTarget(includedSeriesAppts, seriesTargets, params.daysOfWeek);
    }, [isPreserveQuotasActive, includedSeriesAppts, seriesTargets, params.daysOfWeek, params.targetLessons]);

    const effectiveParams: AutoScheduleParams = useMemo(() => {
        if (!isSeriesActive) return params;
        return {
            ...params,
            targetLessons: isPreserveQuotasActive ? recommendedPoolTarget : params.targetLessons,
            seriesSlots: includedSeriesAppts.map(a => ({
                id: a.id,
                startHour: a.startHour,
                startMinute: a.startMinute,
                durationMinutes: a.durationMinutes,
                dayTimes: a.dayTimes,
                clientId: a.clientId
            }))
        };
    }, [isSeriesActive, isPreserveQuotasActive, recommendedPoolTarget, includedSeriesAppts, params]);

    const result = useMemo(() => {
        return Logic.autoScheduleLessons(effectiveParams, appointments, personalHolidays, academicYearStart);
    }, [effectiveParams, appointments, personalHolidays, academicYearStart, clients]);

    const excludedSeriesIdSet = useMemo(
        () => new Set(includedSeriesAppts.map(a => a.id)),
        [includedSeriesAppts]
    );

    const activeSharedPoolDates = useMemo(() => {
        if (step === 1) return result.defaultSelectedDates;
        return Array.from(selectedDates).sort();
    }, [step, result.defaultSelectedDates, selectedDates]);

    const seriesMemberSchedules = useMemo(() => {
        if (!isPreserveQuotasActive) return new Map<string, ReturnType<typeof Logic.buildSeriesMemberSchedule>>();
        const map = new Map<string, ReturnType<typeof Logic.buildSeriesMemberSchedule>>();
        includedSeriesAppts.forEach(member => {
            const sched = Logic.buildSeriesMemberSchedule(
                member,
                getMemberTarget(member),
                activeSharedPoolDates,
                params.daysOfWeek,
                effectiveParams,
                appointments,
                personalHolidays,
                academicYearStart,
                excludedSeriesIdSet
            );
            map.set(member.id, sched);
        });
        return map;
    }, [
        isPreserveQuotasActive,
        includedSeriesAppts,
        seriesTargets,
        activeSharedPoolDates,
        params.daysOfWeek,
        effectiveParams,
        appointments,
        personalHolidays,
        academicYearStart,
        excludedSeriesIdSet,
        clients
    ]);

    const seriesQuotaSummary = useMemo(() => {
        if (!isPreserveQuotasActive) {
            return { metCount: 0, shortCount: 0, totalOtherConflicts: 0, earliestOtherConflictDate: undefined as string | undefined };
        }
        let metCount = 0;
        let shortCount = 0;
        let totalOtherConflicts = 0;
        let earliestOtherConflictDate: string | undefined;
        includedSeriesAppts.forEach(m => {
            const s = seriesMemberSchedules.get(m.id);
            if (!s) return;
            if (s.shortfall === 0 && s.overage === 0) metCount++;
            else if (s.shortfall > 0) shortCount++;
            totalOtherConflicts += s.otherDayConflicts.length;
            s.otherDayConflicts.forEach(c => {
                if (!earliestOtherConflictDate || c.dateStr < earliestOtherConflictDate) {
                    earliestOtherConflictDate = c.dateStr;
                }
            });
        });
        return { metCount, shortCount, totalOtherConflicts, earliestOtherConflictDate };
    }, [isPreserveQuotasActive, includedSeriesAppts, seriesMemberSchedules]);

    const handleGoToPreview = () => {
        setSelectedDates(new Set(result.defaultSelectedDates));
        setStep(2);
    };

    const toggleCandidateDate = (dateStr: string) => {
        setSelectedDates(prev => {
            const next = new Set(prev);
            if (next.has(dateStr)) next.delete(dateStr);
            else next.add(dateStr);
            return next;
        });
    };

    const selectedConflicts = useMemo(() => {
        return result.allCandidates
            .filter(c => selectedDates.has(c.dateStr) && c.conflicts.length > 0)
            .sort((a, b) => a.dateStr.localeCompare(b.dateStr));
    }, [result.allCandidates, selectedDates]);

    const totalCombinedConflicts = selectedConflicts.length + (isPreserveQuotasActive ? seriesQuotaSummary.totalOtherConflicts : 0);

    const selectedExtraCount = useMemo(() => {
        return result.allCandidates.filter(c => selectedDates.has(c.dateStr) && c.tier === 'extra').length;
    }, [result.allCandidates, selectedDates]);

    const candidatesByMonth = useMemo(() => {
        const grouped: { monthKey: string; label: string; items: AutoScheduleCandidate[] }[] = [];
        const map = new Map<string, AutoScheduleCandidate[]>();

        result.allCandidates.forEach(c => {
            const monthKey = c.dateStr.slice(0, 7);
            const arr = map.get(monthKey) || [];
            arr.push(c);
            map.set(monthKey, arr);
        });

        const locale = lang === 'ja' ? 'ja-JP' : 'en-US';
        Array.from(map.keys()).sort().forEach(monthKey => {
            const [y, m] = monthKey.split('-').map(Number);
            const label = new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'short', year: 'numeric' });
            grouped.push({ monthKey, label, items: map.get(monthKey)! });
        });

        return grouped;
    }, [result.allCandidates, lang]);

    const handleApply = (jumpToFirstConflict: boolean = false) => {
        const sortedSelected = Array.from(selectedDates).sort();
        const firstSharedConflict = selectedConflicts[0]?.dateStr;
        const firstOtherConflict = isPreserveQuotasActive ? seriesQuotaSummary.earliestOtherConflictDate : undefined;
        const earliestConflict = firstSharedConflict && firstOtherConflict
            ? (firstSharedConflict < firstOtherConflict ? firstSharedConflict : firstOtherConflict)
            : (firstSharedConflict || firstOtherConflict);
        const jumpDate = jumpToFirstConflict && earliestConflict ? earliestConflict : undefined;

        if (isSeriesActive && includedSeriesAppts.length > 1) {
            const finalAppts: Appointment[] = includedSeriesAppts.map(existingAppt => {
                const linkedClient = existingAppt.clientId ? clients.find(c => c.id === existingAppt.clientId) : undefined;
                if (isPreserveQuotasActive) {
                    const memberSchedule = seriesMemberSchedules.get(existingAppt.id) || Logic.buildSeriesMemberSchedule(
                        existingAppt,
                        getMemberTarget(existingAppt),
                        sortedSelected,
                        params.daysOfWeek,
                        effectiveParams,
                        appointments,
                        personalHolidays,
                        academicYearStart,
                        excludedSeriesIdSet
                    );
                    const baseAppt: Appointment = Logic.sanitizeAppointment({
                        ...existingAppt,
                        targetLessons: Math.max(0, getMemberTarget(existingAppt)),
                        observeSummerVacation: Boolean(params.observeSummerVacation || linkedClient?.observeSummerVacation),
                        excludedDates: [],
                        additionalDates: [],
                        substituteDates: existingAppt.substituteDates ? [...existingAppt.substituteDates] : []
                    });
                    const { excludedDates, additionalDates } = Logic.buildAppointmentOverrides(
                        baseAppt,
                        memberSchedule.selectedDates,
                        personalHolidays,
                        academicYearStart
                    );
                    return {
                        ...baseAppt,
                        excludedDates,
                        additionalDates
                    };
                }

                const baseAppt: Appointment = Logic.sanitizeAppointment({
                    ...existingAppt,
                    frequency: params.frequency,
                    ...(params.dayFrequencies ? { dayFrequencies: { ...params.dayFrequencies } } : { dayFrequencies: undefined }),
                    ...(params.weeksOfMonth && params.weeksOfMonth.length > 0 ? { weeksOfMonth: [...params.weeksOfMonth] } : { weeksOfMonth: undefined }),
                    targetLessons: Math.max(0, params.targetLessons),
                    daysOfWeek: [...params.daysOfWeek].sort(),
                    observeSummerVacation: Boolean(params.observeSummerVacation || linkedClient?.observeSummerVacation),
                    excludedDates: [],
                    additionalDates: [],
                    substituteDates: existingAppt.substituteDates ? [...existingAppt.substituteDates] : []
                });
                const { excludedDates, additionalDates } = Logic.buildAppointmentOverrides(
                    baseAppt,
                    sortedSelected,
                    personalHolidays,
                    academicYearStart
                );
                return {
                    ...baseAppt,
                    excludedDates,
                    additionalDates
                };
            });

            if (onApplyBatch) {
                onApplyBatch(finalAppts, jumpDate);
            } else {
                finalAppts.forEach(a => onApply(a, jumpDate));
            }
            return;
        }

        const existingAppt = mode === 'existing'
            ? appointments.find(a => a.id === params.existingId)
            : undefined;

        const baseAppt: Appointment = Logic.sanitizeAppointment({
            ...(existingAppt || {}),
            id: existingAppt?.id || initialAppt?.id || Math.random().toString(36).slice(2, 11),
            title: params.title.trim() || (existingAppt?.title || 'New Class'),
            location: params.location.trim(),
            frequency: params.frequency,
            ...(params.dayFrequencies ? { dayFrequencies: { ...params.dayFrequencies } } : { dayFrequencies: undefined }),
            ...(params.dayTimes ? { dayTimes: Logic.sanitizeDayTimes(params.dayTimes) } : { dayTimes: undefined }),
            ...(params.weeksOfMonth && params.weeksOfMonth.length > 0 ? { weeksOfMonth: [...params.weeksOfMonth] } : { weeksOfMonth: undefined }),
            targetLessons: Math.max(0, params.targetLessons),
            completedLessons: existingAppt?.completedLessons ?? 0,
            daysOfWeek: [...params.daysOfWeek].sort(),
            startHour: params.startHour,
            startMinute: params.startMinute,
            durationMinutes: Math.max(5, params.durationMinutes),
            roster: existingAppt?.roster ? [...existingAppt.roster] : (initialAppt?.roster ? [...initialAppt.roster] : []),
            textbooks: existingAppt?.textbooks ? [...existingAppt.textbooks] : (initialAppt?.textbooks ? [...initialAppt.textbooks] : []),
            tags: existingAppt?.tags ? [...existingAppt.tags] : (initialAppt?.tags ? [...initialAppt.tags] : []),
            color: existingAppt?.color ?? initialAppt?.color,
            clientId: params.clientId || undefined,
            observeSummerVacation: params.observeSummerVacation,
            excludedDates: [],
            additionalDates: [],
            substituteDates: existingAppt?.substituteDates ? [...existingAppt.substituteDates] : []
        });

        const { excludedDates, additionalDates } = Logic.buildAppointmentOverrides(
            baseAppt,
            sortedSelected,
            personalHolidays,
            academicYearStart
        );

        const finalAppt: Appointment = {
            ...baseAppt,
            excludedDates,
            additionalDates
        };

        onApply(finalAppt, jumpDate);
    };

    const endTotalMin = params.startHour * 60 + params.startMinute + params.durationMinutes;
    const endTimeStr = Logic.formatTime(Math.floor(endTotalMin / 60), endTotalMin % 60);
    const timeRangeLabel = isSeriesActive
        ? (() => {
            const effTimes = includedSeriesAppts.flatMap(a =>
                (a.daysOfWeek || []).map(d => Logic.getEffectiveTime(a, d))
            );
            const list = effTimes.length > 0 ? effTimes : includedSeriesAppts.map(a => Logic.getEffectiveTime(a));
            const minStart = Math.min(...list.map(t => t.startHour * 60 + t.startMinute));
            const maxEnd = Math.max(...list.map(t => t.startHour * 60 + t.startMinute + t.durationMinutes));
            return `${Logic.formatTime(Math.floor(minStart / 60), minStart % 60)} – ${Logic.formatTime(Math.floor(maxEnd / 60), maxEnd % 60)}`;
        })()
        : `${Logic.formatTime(params.startHour, params.startMinute)} – ${endTimeStr}`;
    const currentShortfall = Math.max(0, params.targetLessons - selectedDates.size);
    const currentOver = Math.max(0, selectedDates.size - params.targetLessons);

    const formatChipDate = (dateStr: string) => {
        const d = Logic.parseLocalDate(dateStr);
        const dayLabel = (lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS)[d.getDay()];
        return `${d.getMonth() + 1}/${d.getDate()} (${dayLabel})`;
    };

    const formatDayList = (days: number[]) => {
        const labels = lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS;
        return [...new Set(days)].sort((a, b) => a - b).map(d => labels[d]).join(', ');
    };

    const canPreview = params.daysOfWeek.length > 0 && params.startDate <= params.endDate && params.durationMinutes >= 5;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 modal-enter">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden border border-[#ADB9C9]">
                {/* Header */}
                <div className="px-6 py-4 bg-gradient-to-r from-[#0081D5] to-[#0369b0] text-white flex items-center justify-between flex-shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-white/15 rounded-xl">
                            <Wand2 size={22} />
                        </div>
                        <div>
                            <h2 className="text-lg font-bold leading-tight">{t.wizard_title}</h2>
                            <p className="text-xs text-white/80">{t.wizard_subtitle}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/15 transition-colors">
                        <X size={20} />
                    </button>
                </div>

                {/* Step indicator */}
                <div className="px-6 py-2.5 bg-[#EBEFF3] border-b border-[#ADB9C9] flex items-center gap-3 text-xs font-bold flex-shrink-0">
                    <button
                        onClick={() => setStep(1)}
                        className={`flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors ${step === 1 ? 'bg-[#0081D5] text-white shadow-sm' : 'text-[#53657D] hover:bg-white/60'}`}
                    >
                        <span>{t.wizard_step_params}</span>
                    </button>
                    <ChevronRight size={14} className="text-[#8393A7]" />
                    <button
                        onClick={() => { if (canPreview) handleGoToPreview(); }}
                        disabled={!canPreview}
                        className={`flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors ${step === 2 ? 'bg-[#0081D5] text-white shadow-sm' : 'text-[#53657D] hover:bg-white/60 disabled:opacity-40'}`}
                    >
                        <span>{t.wizard_step_review}</span>
                    </button>
                    <span className="ml-auto text-[11px] font-medium text-[#53657D]">
                        {Logic.formatAcademicYearHeader(academicYearStart, lang)}
                    </span>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-6 space-y-5">
                    {step === 1 && (
                        <>
                            {/* New vs Existing toggle */}
                            {appointments.length > 0 && (
                                <div className="grid grid-cols-2 gap-2 bg-[#EBEFF3] p-1 rounded-xl">
                                    <button
                                        onClick={() => handleModeChange('new')}
                                        className={`py-2 px-3 rounded-lg text-sm font-bold transition-all ${mode === 'new' ? 'bg-white text-[#0081D5] shadow-sm' : 'text-[#53657D] hover:text-[#374355]'}`}
                                    >
                                        {t.wizard_mode_new}
                                    </button>
                                    <button
                                        onClick={() => handleModeChange('existing')}
                                        className={`py-2 px-3 rounded-lg text-sm font-bold transition-all ${mode === 'existing' ? 'bg-white text-[#0081D5] shadow-sm' : 'text-[#53657D] hover:text-[#374355]'}`}
                                    >
                                        {t.wizard_mode_existing}
                                    </button>
                                </div>
                            )}

                            {mode === 'existing' && appointments.length > 0 && (
                                <div className="space-y-3">
                                    <div>
                                        <label className="text-xs font-bold text-[#53657D] block mb-1">{t.wizard_select_class}</label>
                                        <select
                                            value={selectedExistingId}
                                            onChange={e => handleExistingSelect(e.target.value)}
                                            className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm font-medium text-[#374355] bg-white focus:ring-2 focus:ring-[#0081D5] outline-none"
                                        >
                                            {[...appointments].sort((a, b) => a.title.localeCompare(b.title)).map(a => (
                                                <option key={a.id} value={a.id}>
                                                    {a.title || t.new_lesson} ({Logic.formatTime(a.startHour, a.startMinute)} · {a.location || t.no_location} · {a.targetLessons} {t.lessons.toLowerCase()})
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    {sameLocationSeries.length > 1 && (
                                        <div className="bg-[#0081D5]/5 border border-[#0081D5]/30 rounded-xl p-3.5 space-y-2.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2 text-xs font-bold text-[#005b96]">
                                                    <Layers size={14} />
                                                    <span>{t.wizard_series_heading}</span>
                                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#53657D]">
                                                        <MapPin size={11} /> {anchorAppt?.location}
                                                    </span>
                                                </div>
                                                <label className="flex items-center gap-1.5 text-xs font-bold text-[#0081D5] cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={keepSeriesTogether}
                                                        onChange={e => setKeepSeriesTogether(e.target.checked)}
                                                        className="rounded accent-[#0081D5]"
                                                    />
                                                    <span>{t.wizard_series_toggle}</span>
                                                </label>
                                            </div>
                                            {keepSeriesTogether && (
                                                <>
                                                    <div className="flex flex-wrap items-center justify-between gap-2 bg-white/80 border border-[#0081D5]/20 rounded-lg px-3 py-2">
                                                        <div className="min-w-0 flex-1">
                                                            <div className="text-xs font-bold text-slate-800">{t.wizard_series_keep_quotas}</div>
                                                            <div className="text-[11px] text-slate-500 mt-0.5">
                                                                {preserveQuotas ? t.wizard_series_quotas_hint : t.wizard_series_force_same_hint}
                                                            </div>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            role="switch"
                                                            aria-checked={preserveQuotas}
                                                            onClick={() => setPreserveQuotas(prev => !prev)}
                                                            className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors ${preserveQuotas ? 'bg-[#0081D5]' : 'bg-slate-300'}`}
                                                        >
                                                            <span
                                                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${preserveQuotas ? 'translate-x-[18px]' : 'translate-x-[3px]'}`}
                                                            />
                                                        </button>
                                                    </div>

                                                    <div className="space-y-1.5">
                                                        {sameLocationSeries.map(member => {
                                                            const isAnchor = anchorAppt?.id === member.id;
                                                            const isChecked = isAnchor || selectedSeriesIds.has(member.id);
                                                            const mRange = Logic.hasCustomDayTimes(member)
                                                                ? Logic.formatScheduleTimeSummary(member, lang)
                                                                : (() => {
                                                                    const mEnd = member.startHour * 60 + member.startMinute + member.durationMinutes;
                                                                    return `${Logic.formatTime(member.startHour, member.startMinute)}–${Logic.formatTime(Math.floor(mEnd / 60), mEnd % 60)}`;
                                                                })();
                                                            const memberColor = Logic.getApptColor(member).hex;
                                                            const hasExtraDays = (member.daysOfWeek || []).some(d => !params.daysOfWeek.includes(d));
                                                            const memberTargetVal = getMemberTarget(member);
                                                            const memberSched = isPreserveQuotasActive && isChecked ? seriesMemberSchedules.get(member.id) : undefined;
                                                            const memberMet = memberSched ? memberSched.shortfall === 0 : true;
                                                            return (
                                                                <div
                                                                    key={member.id}
                                                                    className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors ${isChecked ? 'bg-white border-[#0081D5]/40 text-slate-800' : 'bg-white/50 border-slate-200 text-slate-400'}`}
                                                                >
                                                                    <label className={`flex items-center gap-2 min-w-0 flex-1 ${isAnchor ? 'cursor-default' : 'cursor-pointer'}`}>
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={isChecked}
                                                                            disabled={isAnchor}
                                                                            onChange={() => toggleSeriesMember(member.id)}
                                                                            className="rounded accent-[#0081D5]"
                                                                        />
                                                                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: memberColor }} />
                                                                        <span className="font-semibold truncate">{member.title || t.new_lesson}</span>
                                                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap ${hasExtraDays ? 'bg-sky-50 text-sky-700 border border-sky-200' : 'bg-slate-100 text-slate-600'}`}>
                                                                            {formatDayList(member.daysOfWeek || [])}
                                                                        </span>
                                                                        <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap hidden sm:inline">{mRange}</span>
                                                                    </label>
                                                                    {preserveQuotas && isChecked && (
                                                                        <div className="flex items-center gap-2 flex-shrink-0">
                                                                            <div className="flex items-center gap-1">
                                                                                <span className="text-[10px] font-medium text-slate-500">{t.wizard_series_quota_col}</span>
                                                                                <input
                                                                                    type="number"
                                                                                    min={0}
                                                                                    max={200}
                                                                                    value={memberTargetVal}
                                                                                    onChange={e => setMemberTarget(member.id, parseInt(e.target.value, 10) || 0)}
                                                                                    className="w-14 border border-slate-200 rounded px-1.5 py-0.5 text-xs font-bold text-slate-800 text-right tabular-nums focus:ring-2 focus:ring-[#0081D5] outline-none"
                                                                                />
                                                                            </div>
                                                                            {memberSched && (
                                                                                <span
                                                                                    title={hasExtraDays ? `${memberSched.sharedDates.length} ${t.wizard_series_shared_label} + ${memberSched.otherDayDates.length} ${t.wizard_series_other_days_label}` : `${memberSched.sharedDates.length} ${t.wizard_series_shared_label}`}
                                                                                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums whitespace-nowrap ${memberMet ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}
                                                                                >
                                                                                    {memberSched.selectedDates.length}/{memberTargetVal}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Title, Location & Target Count (or Series Summary + Target/Pool Count) */}
                            {isSeriesActive ? (
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                                    <div className="md:col-span-2 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-600 space-y-1">
                                        <div className="font-bold text-slate-800">
                                            {includedSeriesAppts.length} {t.wizard_series_badge} · {timeRangeLabel}
                                        </div>
                                        <div>
                                            {isPreserveQuotasActive
                                                ? t.wizard_series_quotas_hint
                                                : t.wizard_series_time_note}
                                        </div>
                                    </div>
                                    {isPreserveQuotasActive ? (
                                        <div className="bg-[#0081D5]/5 border border-[#0081D5]/30 rounded-lg px-3 py-2">
                                            <div className="text-[11px] font-bold text-[#0081D5] flex items-center gap-1 mb-0.5">
                                                <Target size={13} /> {t.wizard_series_shared_pool}
                                            </div>
                                            <div className="text-xl font-bold text-slate-900 tabular-nums leading-tight">
                                                {recommendedPoolTarget}
                                            </div>
                                            <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                                                {formatDayList(params.daysOfWeek)}
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="bg-[#0081D5]/5 border border-[#0081D5]/30 rounded-lg px-3 py-2">
                                            <label className="text-xs font-bold text-[#0081D5] flex items-center gap-1 mb-0.5">
                                                <Target size={13} /> {t.wizard_target_count}
                                            </label>
                                            <input
                                                type="number"
                                                min={1}
                                                max={200}
                                                value={params.targetLessons}
                                                onChange={e => setParams(prev => ({ ...prev, targetLessons: Math.max(1, parseInt(e.target.value, 10) || 1) }))}
                                                className="w-full border border-[#0081D5]/40 bg-white rounded px-2.5 py-1 text-base font-bold text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                                            />
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div>
                                        <label className="text-xs font-bold text-[#53657D] block mb-1">{t.class_title}</label>
                                        <input
                                            type="text"
                                            value={params.title}
                                            onChange={e => setParams(prev => ({ ...prev, title: e.target.value }))}
                                            placeholder="e.g. Grade 2 Tue"
                                            className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#0081D5] outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-bold text-[#53657D] block mb-1">{t.loc_placeholder}</label>
                                        <input
                                            type="text"
                                            value={params.location}
                                            onChange={e => setParams(prev => ({ ...prev, location: e.target.value }))}
                                            placeholder="e.g. Sakura Elem."
                                            className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#0081D5] outline-none"
                                        />
                                    </div>
                                    <div className="bg-[#0081D5]/5 border border-[#0081D5]/30 rounded-lg px-3 py-2">
                                        <label className="text-xs font-bold text-[#0081D5] flex items-center gap-1 mb-0.5">
                                            <Target size={13} /> {t.wizard_target_count}
                                        </label>
                                        <input
                                            type="number"
                                            min={1}
                                            max={200}
                                            value={params.targetLessons}
                                            onChange={e => setParams(prev => ({ ...prev, targetLessons: Math.max(1, parseInt(e.target.value, 10) || 1) }))}
                                            className="w-full border border-[#0081D5]/40 bg-white rounded px-2.5 py-1 text-base font-bold text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                                        />
                                    </div>
                                </div>
                            )}

                            {/* Client selector (auto-applies client blackout rules) */}
                            {!isSeriesActive && clients.length > 0 && (
                                <div className="bg-[#5E35B1]/5 border border-[#5E35B1]/25 rounded-xl px-4 py-3 space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <label className="text-xs font-bold text-[#5E35B1] flex items-center gap-1.5">
                                            <Building2 size={13} /> {t.wizard_client_label}
                                        </label>
                                        {selectedClient && selectedClientBlackoutSummary && (selectedClientBlackoutSummary.dayCount > 0 || selectedClient.skipFifthWeek || selectedClient.observeSummerVacation) && (
                                            <span className="text-[11px] font-bold text-[#5E35B1] bg-white/80 border border-[#5E35B1]/20 px-2 py-0.5 rounded-full">
                                                {t.wizard_client_rules_applied}
                                                {selectedClientBlackoutSummary.dayCount > 0 ? ` · ${selectedClientBlackoutSummary.dayCount} ${t.client_blackout_days_count}` : ''}
                                            </span>
                                        )}
                                    </div>
                                    <select
                                        value={params.clientId || ''}
                                        onChange={e => {
                                            const nextId = e.target.value || undefined;
                                            const nextClient = nextId ? clients.find(c => c.id === nextId) : undefined;
                                            setParams(prev => ({
                                                ...prev,
                                                clientId: nextId,
                                                location: !prev.location && nextClient?.defaultLocation ? nextClient.defaultLocation : prev.location,
                                                skipObon: nextClient ? nextClient.observeObon !== false : prev.skipObon,
                                                observeSummerVacation: nextClient ? Boolean(nextClient.observeSummerVacation) : prev.observeSummerVacation
                                            }));
                                        }}
                                        className="w-full border border-[#5E35B1]/30 rounded-lg px-3 py-2 text-sm bg-white text-[#374355] font-medium focus:ring-2 focus:ring-[#5E35B1]/40 outline-none"
                                    >
                                        <option value="">{t.wizard_no_client}</option>
                                        {[...clients].sort((a, b) => a.name.localeCompare(b.name)).map(c => (
                                            <option key={c.id} value={c.id}>{c.name}</option>
                                        ))}
                                    </select>
                                    {selectedClient && (
                                        <div className="flex flex-wrap gap-1.5 text-[10px] font-bold text-[#5E35B1]">
                                            {selectedClient.skipFifthWeek && (
                                                <span className="px-2 py-0.5 rounded bg-white border border-[#5E35B1]/25">
                                                    {t.client_skip_fifth_week}
                                                </span>
                                            )}
                                            {(selectedClient.recurringBlackouts || []).map(r => (
                                                <span key={r.id} className="px-2 py-0.5 rounded bg-white border border-[#5E35B1]/25">
                                                    {r.label} ({Logic.formatRecurringBlackoutRange(r)})
                                                </span>
                                            ))}
                                            {(selectedClient.oneOffBlackouts || []).map(b => (
                                                <span key={b.id} className="px-2 py-0.5 rounded bg-white border border-[#5E35B1]/25">
                                                    {b.label} ({b.startDate === b.endDate ? b.startDate : `${b.startDate}–${b.endDate}`})
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Active client rules summary when scheduling a series */}
                            {isSeriesActive && seriesClients.length > 0 && selectedClientBlackoutSummary && (selectedClientBlackoutSummary.dayCount > 0 || seriesClients.some(c => c.skipFifthWeek)) && (
                                <div className="bg-[#5E35B1]/5 border border-[#5E35B1]/25 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5E35B1]">
                                    <span className="font-bold flex items-center gap-1.5">
                                        <Building2 size={13} /> {t.wizard_client_rules_applied} ({seriesClients.map(c => c.name).join(', ')})
                                    </span>
                                    {selectedClientBlackoutSummary.dayCount > 0 && (
                                        <span className="font-bold bg-white/80 border border-[#5E35B1]/20 px-2 py-0.5 rounded-full">
                                            {selectedClientBlackoutSummary.dayCount} {t.client_blackout_days_count}
                                        </span>
                                    )}
                                </div>
                            )}

                            {/* Days of Week */}
                            <div>
                                <label className="text-xs font-bold text-[#53657D] block mb-1.5">{t.days_week}</label>
                                <div className="flex gap-1.5">
                                    {(lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS).map((dayName, idx) => {
                                        const isSelected = params.daysOfWeek.includes(idx);
                                        return (
                                            <button
                                                key={idx}
                                                type="button"
                                                onClick={() => toggleDay(idx)}
                                                className={`flex-1 py-2 text-xs font-bold rounded-lg border transition-all ${isSelected ? 'bg-[#0081D5] text-white border-[#0081D5] shadow-sm' : 'bg-white text-[#53657D] border-[#ADB9C9] hover:bg-[#EBEFF3]'}`}
                                            >
                                                {dayName}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Time & Duration (hidden when bundling a series so individual class slots stay intact) */}
                            {!isSeriesActive && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-xs font-bold text-[#53657D] flex items-center gap-1 mb-1">
                                            <Clock size={12} /> {t.start_time}
                                        </label>
                                        <input
                                            type="time"
                                            value={`${String(params.startHour).padStart(2, '0')}:${String(params.startMinute).padStart(2, '0')}`}
                                            onChange={e => {
                                                const [h, m] = e.target.value.split(':').map(Number);
                                                if (!isNaN(h) && !isNaN(m)) setParams(prev => ({ ...prev, startHour: h, startMinute: m }));
                                            }}
                                            className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#0081D5] outline-none"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs font-bold text-[#53657D] block mb-1">{t.duration}</label>
                                        <input
                                            type="number"
                                            step={5}
                                            min={5}
                                            value={params.durationMinutes}
                                            onChange={e => setParams(prev => ({ ...prev, durationMinutes: Math.max(5, parseInt(e.target.value, 10) || 45) }))}
                                            className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#0081D5] outline-none"
                                        />
                                    </div>
                                    {params.daysOfWeek.length > 1 && (
                                        <div className="sm:col-span-2 bg-[#0081D5]/5 border border-[#0081D5]/20 rounded-lg p-3 space-y-2">
                                            <div className="flex items-center justify-between">
                                                <span className="text-xs font-bold text-[#53657D] uppercase tracking-wide">{t.per_day_time}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setParams(prev => {
                                                            if (prev.dayTimes && Object.keys(prev.dayTimes).length > 0) {
                                                                return { ...prev, dayTimes: undefined };
                                                            }
                                                            const seeded: Record<number, { startHour: number; startMinute: number; durationMinutes?: number }> = {};
                                                            prev.daysOfWeek.forEach(d => {
                                                                seeded[d] = { startHour: prev.startHour, startMinute: prev.startMinute, durationMinutes: prev.durationMinutes };
                                                            });
                                                            return { ...prev, dayTimes: seeded };
                                                        });
                                                    }}
                                                    className="text-xs font-bold text-[#0081D5] hover:underline"
                                                >
                                                    {params.dayTimes && Object.keys(params.dayTimes).length > 0 ? t.same_time_all_days : t.customize}
                                                </button>
                                            </div>
                                            {params.dayTimes && Object.keys(params.dayTimes).length > 0 && (
                                                <div className="space-y-1.5">
                                                    {[...params.daysOfWeek].sort((a, b) => a - b).map(d => {
                                                        const eff = Logic.getEffectiveTime(params, d);
                                                        return (
                                                            <div key={d} className="flex items-center gap-2">
                                                                <span className="text-xs font-bold text-[#374355] w-10">
                                                                    {lang === 'ja' ? CONSTANTS.DAYS_JP[d] : CONSTANTS.DAYS[d]}
                                                                </span>
                                                                <input
                                                                    type="time"
                                                                    value={`${String(eff.startHour).padStart(2, '0')}:${String(eff.startMinute).padStart(2, '0')}`}
                                                                    onChange={e => {
                                                                        const [h, m] = e.target.value.split(':').map(Number);
                                                                        if (isNaN(h) || isNaN(m)) return;
                                                                        setParams(prev => ({
                                                                            ...prev,
                                                                            dayTimes: {
                                                                                ...(prev.dayTimes || {}),
                                                                                [d]: { startHour: h, startMinute: m, durationMinutes: eff.durationMinutes }
                                                                            }
                                                                        }));
                                                                    }}
                                                                    className="text-xs border border-[#ADB9C9] rounded px-2 py-1 flex-1 bg-white text-[#374355]"
                                                                />
                                                                <input
                                                                    type="number"
                                                                    step={5}
                                                                    min={5}
                                                                    value={eff.durationMinutes}
                                                                    onChange={e => {
                                                                        const dur = Math.max(5, parseInt(e.target.value, 10) || params.durationMinutes);
                                                                        setParams(prev => ({
                                                                            ...prev,
                                                                            dayTimes: {
                                                                                ...(prev.dayTimes || {}),
                                                                                [d]: { startHour: eff.startHour, startMinute: eff.startMinute, durationMinutes: dur }
                                                                            }
                                                                        }));
                                                                    }}
                                                                    className="text-xs border border-[#ADB9C9] rounded px-2 py-1 w-16 bg-white text-[#374355] text-right"
                                                                />
                                                                <span className="text-[11px] text-[#8393A7]">m</span>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Weeks of the Month Selector */}
                            <div className="bg-[#EBEFF3]/50 border border-[#C9D3DF] rounded-xl p-3">
                                <WeeksOfMonthPicker
                                    selectedWeeks={Logic.getEffectiveWeeksOfMonth({
                                        frequency: params.frequency,
                                        weeksOfMonth: params.weeksOfMonth
                                    })}
                                    onChange={(nextWeeks) => {
                                        const sorted = [...nextWeeks].sort((a, b) => a - b);
                                        const key = sorted.join(',');
                                        const nextFreq = Logic.frequencyFromWeeks(sorted);
                                        const isPreset = key === '1,2,3,4,5' || key === '1,3' || key === '2,4' || key === '1';
                                        setParams(prev => ({
                                            ...prev,
                                            frequency: nextFreq,
                                            weeksOfMonth: isPreset ? undefined : sorted,
                                            dayFrequencies: undefined
                                        }));
                                    }}
                                    lang={lang}
                                    compact
                                />
                            </div>

                            {/* Date Window & Distribution */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="md:col-span-2">
                                    <label className="text-xs font-bold text-[#53657D] flex items-center gap-1 mb-1">
                                        <Calendar size={12} /> {t.wizard_date_window}
                                    </label>
                                    <MiniCalendarDatePicker
                                        mode="range"
                                        startDate={params.startDate}
                                        endDate={params.endDate}
                                        minDate={yearMin}
                                        maxDate={yearMax}
                                        academicYearStart={academicYearStart}
                                        lang={lang}
                                        onChange={(start, end) => setParams(prev => ({ ...prev, startDate: start, endDate: end }))}
                                        className="w-full"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-[#53657D] block mb-1">{t.wizard_distribution}</label>
                                    <select
                                        value={params.distribution}
                                        onChange={e => setParams(prev => ({ ...prev, distribution: e.target.value as 'even' | 'earliest' }))}
                                        className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                                    >
                                        <option value="even">{t.wizard_dist_even}</option>
                                        <option value="earliest">{t.wizard_dist_earliest}</option>
                                    </select>
                                </div>
                            </div>

                            {/* Exclusion & Conflict Handling Options */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="bg-[#EBEFF3]/60 border border-[#ADB9C9] rounded-xl p-4 space-y-2.5">
                                    <div className="text-xs font-bold text-[#374355] uppercase tracking-wide flex items-center gap-1.5">
                                        <Palmtree size={14} className="text-[#FF9947]" /> Holidays & Breaks
                                    </div>
                                    <label className="flex items-center gap-2.5 text-sm text-[#374355] cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={params.skipHolidays}
                                            onChange={e => setParams(prev => ({ ...prev, skipHolidays: e.target.checked }))}
                                            className="rounded accent-[#0081D5]"
                                        />
                                        <span>{t.wizard_skip_holidays}</span>
                                    </label>
                                    <label className="flex items-center gap-2.5 text-sm text-[#374355] cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={params.skipObon}
                                            onChange={e => setParams(prev => ({ ...prev, skipObon: e.target.checked }))}
                                            className="rounded accent-[#0081D5]"
                                        />
                                        <span>{t.wizard_skip_obon}</span>
                                    </label>
                                    <label className="flex items-center gap-2.5 text-sm text-[#374355] cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={params.observeSummerVacation}
                                            onChange={e => setParams(prev => ({ ...prev, observeSummerVacation: e.target.checked }))}
                                            className="rounded accent-[#0081D5]"
                                        />
                                        <span>{t.skip_summer}</span>
                                    </label>
                                </div>

                                <div className="bg-[#EBEFF3]/60 border border-[#ADB9C9] rounded-xl p-4 space-y-2.5">
                                    <div className="text-xs font-bold text-[#374355] uppercase tracking-wide flex items-center gap-1.5">
                                        <ShieldCheck size={14} className="text-[#0081D5]" /> Conflict Rules
                                    </div>
                                    <label className="flex items-center gap-2.5 text-sm text-[#374355] cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={params.avoidConflicts}
                                            onChange={e => setParams(prev => ({ ...prev, avoidConflicts: e.target.checked }))}
                                            className="rounded accent-[#0081D5]"
                                        />
                                        <span>{t.wizard_avoid_conflicts}</span>
                                    </label>
                                    <label className="flex items-center gap-2.5 text-sm text-[#374355] cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={params.allowExtraWeeks}
                                            onChange={e => setParams(prev => ({ ...prev, allowExtraWeeks: e.target.checked }))}
                                            className="rounded accent-[#0081D5]"
                                        />
                                        <span>{t.wizard_allow_extra_weeks}</span>
                                    </label>
                                    <label className="flex items-center gap-2.5 text-sm text-[#374355] cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={params.allowConflictFallback}
                                            onChange={e => setParams(prev => ({ ...prev, allowConflictFallback: e.target.checked }))}
                                            className="rounded accent-[#D1335B]"
                                        />
                                        <span>{t.wizard_allow_fallback}</span>
                                    </label>
                                </div>
                            </div>

                            {/* Live mini estimate banner */}
                            <div className="bg-white border border-[#ADB9C9] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                                <div className="flex flex-wrap items-center gap-3 text-[#53657D]">
                                    <span>
                                        <strong className="text-[#0081D5]">{result.stats.availablePreferredFree}</strong> {t.wizard_preferred_free}
                                    </span>
                                    {params.frequency !== 'Weekly' && (
                                        <span>
                                            <strong className="text-[#03BD5B]">{result.stats.availableExtraFree}</strong> {t.wizard_extra_free}
                                        </span>
                                    )}
                                    {result.stats.blockedByClient > 0 && (
                                        <span className="text-[#5E35B1] font-bold">
                                            {t.wizard_blocked_client}: {result.stats.blockedByClient}
                                        </span>
                                    )}
                                    {result.stats.blockedByConflict > 0 && (
                                        <span className="text-[#D1335B] font-bold flex items-center gap-1">
                                            <AlertTriangle size={13} />
                                            {result.stats.blockedByConflict} {t.wizard_blocked_conflict.toLowerCase()}
                                        </span>
                                    )}
                                </div>
                                {isPreserveQuotasActive ? (
                                    <div className={`font-bold px-2.5 py-1 rounded-full tabular-nums ${seriesQuotaSummary.shortCount === 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                        {seriesQuotaSummary.metCount} / {includedSeriesAppts.length} {seriesQuotaSummary.shortCount === 0 ? t.wizard_series_all_met : t.wizard_series_some_short}
                                    </div>
                                ) : (
                                    <div className={`font-bold px-2.5 py-1 rounded-full tabular-nums ${result.shortfall === 0 ? 'bg-[#03BD5B]/15 text-[#03BD5B]' : 'bg-[#D1335B]/15 text-[#D1335B]'}`}>
                                        {result.defaultSelectedDates.length} / {params.targetLessons} {t.lessons}
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {step === 2 && (
                        <>
                            {isSeriesActive && (
                                <div className="px-4 py-2.5 rounded-xl bg-[#0081D5]/5 border border-[#0081D5]/30 flex flex-wrap items-center justify-between gap-2 text-xs text-[#005b96]">
                                    <span className="font-bold flex items-center gap-1.5">
                                        <Layers size={14} /> {includedSeriesAppts.length} {t.wizard_series_badge} · {anchorAppt?.location}
                                    </span>
                                    <span className="text-[#53657D]">
                                        {includedSeriesAppts.map(a => a.title || t.new_lesson).join(' · ')}
                                    </span>
                                </div>
                            )}

                            {/* Summary KPI Strip */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                {isPreserveQuotasActive ? (
                                    <div className={`p-3 rounded-xl border ${seriesQuotaSummary.shortCount === 0 ? 'bg-emerald-50/70 border-emerald-200' : 'bg-amber-50/70 border-amber-200'}`}>
                                        <div className="text-[11px] font-bold text-slate-500 uppercase">{t.wizard_series_quota_col}</div>
                                        <div className={`text-xl font-bold mt-0.5 tabular-nums ${seriesQuotaSummary.shortCount === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                                            {seriesQuotaSummary.metCount} <span className="text-sm font-normal text-slate-500">/ {includedSeriesAppts.length}</span>
                                        </div>
                                    </div>
                                ) : (
                                    <div className={`p-3 rounded-xl border ${currentShortfall === 0 && currentOver === 0 ? 'bg-[#03BD5B]/10 border-[#03BD5B]/30' : 'bg-[#FF9947]/10 border-[#FF9947]/30'}`}>
                                        <div className="text-[11px] font-bold text-[#53657D] uppercase">{t.sched} / {t.target}</div>
                                        <div className="text-xl font-bold text-[#374355] mt-0.5 tabular-nums">
                                            {selectedDates.size} <span className="text-sm font-normal text-[#8393A7]">/ {params.targetLessons}</span>
                                        </div>
                                    </div>
                                )}
                                <div className={`p-3 rounded-xl border ${totalCombinedConflicts === 0 ? 'bg-emerald-50/70 border-emerald-200' : 'bg-rose-50/70 border-rose-200'}`}>
                                    <div className="text-[11px] font-bold text-slate-500 uppercase">{t.double_booked}</div>
                                    <div className={`text-xl font-bold mt-0.5 flex items-center gap-1.5 tabular-nums ${totalCombinedConflicts === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                        {totalCombinedConflicts === 0 ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                                        {totalCombinedConflicts}
                                    </div>
                                </div>
                                {isPreserveQuotasActive ? (
                                    <div className="p-3 rounded-xl border bg-slate-50 border-slate-200">
                                        <div className="text-[11px] font-bold text-slate-500 uppercase">{t.wizard_series_shared_pool}</div>
                                        <div className="text-xl font-bold text-slate-800 mt-0.5 tabular-nums">
                                            {selectedDates.size} <span className="text-sm font-normal text-slate-400">/ {recommendedPoolTarget}</span>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="p-3 rounded-xl border bg-[#EBEFF3]/60 border-[#ADB9C9]">
                                        <div className="text-[11px] font-bold text-[#53657D] uppercase">{t.extra_badge}</div>
                                        <div className="text-xl font-bold text-[#374355] mt-0.5 tabular-nums">{selectedExtraCount}</div>
                                    </div>
                                )}
                                <div className="p-3 rounded-xl border bg-slate-50 border-slate-200">
                                    <div className="text-[11px] font-bold text-slate-500 uppercase">{t.time}</div>
                                    <div className="text-sm font-bold text-slate-800 mt-1 leading-tight">{timeRangeLabel}</div>
                                </div>
                            </div>

                            {/* Per-Class Quota Breakdown (Step 2) */}
                            {isPreserveQuotasActive && (
                                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                                    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                        <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                            <Target size={14} className="text-[#0081D5]" />
                                            {t.wizard_series_breakdown_title}
                                        </div>
                                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${seriesQuotaSummary.shortCount === 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                            {seriesQuotaSummary.shortCount === 0
                                                ? t.wizard_series_all_met
                                                : `${seriesQuotaSummary.shortCount} ${t.wizard_series_some_short}`}
                                        </span>
                                    </div>
                                    <div className="divide-y divide-slate-100">
                                        {includedSeriesAppts.map(member => {
                                            const sched = seriesMemberSchedules.get(member.id);
                                            if (!sched) return null;
                                            const colorHex = Logic.getApptColor(member).hex;
                                            const isExpanded = expandedSeriesPreviewId === member.id;
                                            const isMet = sched.shortfall === 0;
                                            const sharedSet = new Set(sched.sharedDates);
                                            const otherConflictSet = new Set(sched.otherDayConflicts.map(c => c.dateStr));
                                            const mRange = Logic.hasCustomDayTimes(member)
                                                ? Logic.formatScheduleTimeSummary(member, lang)
                                                : (() => {
                                                    const mEnd = member.startHour * 60 + member.startMinute + member.durationMinutes;
                                                    return `${Logic.formatTime(member.startHour, member.startMinute)}–${Logic.formatTime(Math.floor(mEnd / 60), mEnd % 60)}`;
                                                })();
                                            return (
                                                <div key={member.id} className="px-4 py-2.5">
                                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: colorHex }} />
                                                            <span className="font-bold text-slate-800 truncate">{member.title || t.new_lesson}</span>
                                                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium whitespace-nowrap">
                                                                {formatDayList(member.daysOfWeek || [])}
                                                            </span>
                                                            <span className="text-[11px] font-mono text-slate-500 hidden sm:inline whitespace-nowrap">{mRange}</span>
                                                        </div>
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="text-[11px] text-slate-500 tabular-nums">
                                                                {sched.sharedDates.length} {t.wizard_series_shared_label}
                                                                {sched.otherDayDates.length > 0 && ` + ${sched.otherDayDates.length} ${t.wizard_series_other_days_label}`}
                                                            </span>
                                                            {sched.otherDayConflicts.length > 0 && (
                                                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1 tabular-nums">
                                                                    <AlertTriangle size={10} /> {sched.otherDayConflicts.length} {t.wizard_series_other_conflict}
                                                                </span>
                                                            )}
                                                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${isMet ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                                                {sched.selectedDates.length} / {sched.targetLessons}
                                                            </span>
                                                            <button
                                                                type="button"
                                                                onClick={() => setExpandedSeriesPreviewId(isExpanded ? null : member.id)}
                                                                className="text-[11px] font-semibold text-[#0081D5] hover:underline inline-flex items-center gap-0.5"
                                                            >
                                                                {isExpanded ? t.wizard_series_hide_dates : t.wizard_series_view_dates}
                                                                {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                                            </button>
                                                        </div>
                                                    </div>
                                                    {isExpanded && (
                                                        <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap gap-1 max-h-36 overflow-y-auto">
                                                            {sched.selectedDates.map(dStr => {
                                                                const isShared = sharedSet.has(dStr);
                                                                const isOtherConflict = otherConflictSet.has(dStr);
                                                                const chipTone = isOtherConflict
                                                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                    : isShared
                                                                        ? 'bg-sky-50 text-sky-700 border-sky-200'
                                                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                                                                return (
                                                                    <span key={dStr} className={`px-1.5 py-0.5 rounded border text-[10px] font-medium tabular-nums ${chipTone}`}>
                                                                        {formatChipDate(dStr)}
                                                                    </span>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Shortfall Alert (single-class / force-same mode) */}
                            {!isPreserveQuotasActive && currentShortfall > 0 && (
                                <div className="bg-[#FF9947]/15 border border-[#FF9947]/50 rounded-xl p-4 flex items-start gap-3">
                                    <AlertTriangle size={18} className="text-[#d97526] flex-shrink-0 mt-0.5" />
                                    <div className="text-sm text-[#374355]">
                                        <div className="font-bold">
                                            {t.wizard_shortfall_warning}: {currentShortfall} {t.wizard_shortfall_unit}
                                        </div>
                                        <div className="text-xs text-[#53657D] mt-1 flex flex-wrap gap-x-4 gap-y-1">
                                            <span>{t.wizard_blocked_hol}: <strong>{result.stats.blockedByHoliday}</strong></span>
                                            <span>{t.wizard_blocked_obon}: <strong>{result.stats.blockedByObon}</strong></span>
                                            <span>{t.wizard_blocked_summer}: <strong>{result.stats.blockedBySummer}</strong></span>
                                            {result.stats.blockedByClient > 0 && (
                                                <span className="text-[#5E35B1]">{t.wizard_blocked_client}: <strong>{result.stats.blockedByClient}</strong></span>
                                            )}
                                            <span>{t.wizard_blocked_conflict}: <strong>{result.stats.blockedByConflict}</strong></span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Prominent Double Bookings Report */}
                            {totalCombinedConflicts > 0 ? (
                                <div className="bg-[#D1335B]/5 border-2 border-[#D1335B]/40 rounded-xl p-4">
                                    <div className="flex items-center justify-between mb-3">
                                        <div className="flex items-center gap-2 text-[#D1335B] font-bold text-sm">
                                            <AlertTriangle size={17} />
                                            {t.wizard_conflicts_heading} ({totalCombinedConflicts})
                                        </div>
                                    </div>
                                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                                        {selectedConflicts.map(c => (
                                            <div key={c.dateStr} className="bg-white border border-[#D1335B]/30 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs">
                                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                                    <span className="font-bold text-[#D1335B] whitespace-nowrap">{formatChipDate(c.dateStr)}</span>
                                                    <span className="text-[#53657D] truncate">
                                                        {t.overlaps_with}{' '}
                                                        <strong className="text-[#374355]">
                                                            {c.conflicts.map(o => {
                                                                const oEff = Logic.getEffectiveTime(o, Logic.parseLocalDate(c.dateStr).getDay(), c.dateStr);
                                                                return `${o.title || t.new_lesson} (${Logic.formatTime(oEff.startHour, oEff.startMinute)})`;
                                                            }).join(', ')}
                                                        </strong>
                                                    </span>
                                                </div>
                                                <button
                                                    onClick={() => toggleCandidateDate(c.dateStr)}
                                                    className="text-[11px] font-bold text-[#D1335B] hover:bg-[#D1335B]/10 px-2 py-0.5 rounded whitespace-nowrap"
                                                >
                                                    {t.cancel_act}
                                                </button>
                                            </div>
                                        ))}
                                        {isPreserveQuotasActive && includedSeriesAppts.flatMap(member => {
                                            const sched = seriesMemberSchedules.get(member.id);
                                            if (!sched) return [];
                                            return sched.otherDayConflicts.map(c => (
                                                <div key={`${member.id}-${c.dateStr}`} className="bg-white border border-[#D1335B]/30 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs">
                                                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                                                        <span className="font-bold text-[#D1335B] whitespace-nowrap">{formatChipDate(c.dateStr)}</span>
                                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold whitespace-nowrap">
                                                            {member.title || t.new_lesson}
                                                        </span>
                                                        <span className="text-[#53657D] truncate">
                                                            {t.overlaps_with}{' '}
                                                            <strong className="text-[#374355]">
                                                                {c.conflicts.map(o => {
                                                                    const oEff = Logic.getEffectiveTime(o, Logic.parseLocalDate(c.dateStr).getDay(), c.dateStr);
                                                                    return `${o.title || t.new_lesson} (${Logic.formatTime(oEff.startHour, oEff.startMinute)})`;
                                                                }).join(', ')}
                                                            </strong>
                                                        </span>
                                                    </div>
                                                </div>
                                            ));
                                        })}
                                    </div>
                                </div>
                            ) : (
                                <div className="bg-[#03BD5B]/10 border border-[#03BD5B]/30 rounded-xl px-4 py-3 flex items-center gap-2 text-sm font-bold text-[#03BD5B]">
                                    <CheckCircle2 size={17} /> {t.wizard_no_conflicts}
                                </div>
                            )}

                            {/* Interactive Monthly Date Picker Grid */}
                            <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs text-[#53657D]">{t.wizard_click_toggle}</p>
                                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-[#53657D]">
                                        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#0081D5]" /> {t.wizard_legend_preferred}</span>
                                        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#03BD5B]" /> {t.wizard_legend_extra}</span>
                                        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#D1335B]" /> {t.wizard_legend_conflict}</span>
                                        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-[#EBEFF3] border border-[#ADB9C9]" /> {t.wizard_legend_unselected}</span>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                    {candidatesByMonth.map(group => (
                                        <div key={group.monthKey} className="bg-white border border-[#ADB9C9] rounded-xl p-3">
                                            <div className="text-xs font-bold text-[#53657D] mb-2 border-b border-[#EBEFF3] pb-1">
                                                {group.label}
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {group.items.map(c => {
                                                    const isSelected = selectedDates.has(c.dateStr);
                                                    const hasConflict = c.conflicts.length > 0;

                                                    let chipClass = 'bg-[#EBEFF3]/60 text-[#8393A7] border-[#ADB9C9]/60 hover:bg-[#EBEFF3]';
                                                    if (isSelected) {
                                                        if (hasConflict) {
                                                            chipClass = 'bg-[#D1335B] text-white border-[#D1335B] shadow-sm';
                                                        } else if (c.tier === 'extra') {
                                                            chipClass = 'bg-[#03BD5B] text-white border-[#03BD5B] shadow-sm';
                                                        } else {
                                                            chipClass = 'bg-[#0081D5] text-white border-[#0081D5] shadow-sm';
                                                        }
                                                    } else if (hasConflict) {
                                                        chipClass = 'bg-[#D1335B]/5 text-[#D1335B] border-[#D1335B]/30 hover:bg-[#D1335B]/15';
                                                    }

                                                    const tooltip = hasConflict
                                                        ? `${c.dateStr} — ${t.overlaps_with} ${c.conflicts.map(o => o.title || t.new_lesson).join(', ')}`
                                                        : c.tier === 'extra'
                                                            ? `${c.dateStr} (${t.extra_badge})`
                                                            : c.dateStr;

                                                    return (
                                                        <button
                                                            key={c.dateStr}
                                                            type="button"
                                                            onClick={() => toggleCandidateDate(c.dateStr)}
                                                            title={tooltip}
                                                            className={`px-2 py-1 rounded text-[11px] font-bold border transition-all flex items-center gap-1 ${chipClass}`}
                                                        >
                                                            {hasConflict && <AlertTriangle size={10} />}
                                                            <span>{formatChipDate(c.dateStr)}</span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="px-6 py-4 bg-gray-50 border-t border-[#ADB9C9] flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
                    {step === 1 ? (
                        <>
                            <button
                                onClick={onClose}
                                className="px-4 py-2 text-sm font-bold text-[#53657D] hover:bg-[#EBEFF3] rounded-lg"
                            >
                                {t.cancel_btn}
                            </button>
                            <button
                                onClick={handleGoToPreview}
                                disabled={!canPreview}
                                className="px-5 py-2 bg-[#0081D5] text-white rounded-lg text-sm font-bold hover:bg-[#0081D5]/90 flex items-center gap-2 shadow-sm disabled:opacity-50"
                            >
                                <Sparkles size={16} /> {t.wizard_preview_btn}
                            </button>
                        </>
                    ) : (
                        <>
                            <button
                                onClick={() => setStep(1)}
                                className="px-4 py-2 text-sm font-bold text-[#53657D] hover:bg-[#EBEFF3] rounded-lg flex items-center gap-1"
                            >
                                <ChevronLeft size={16} /> {t.wizard_back_btn}
                            </button>
                            <div className="flex flex-wrap gap-2">
                                {totalCombinedConflicts > 0 && (
                                    <button
                                        onClick={() => handleApply(true)}
                                        className="px-4 py-2 bg-[#D1335B] text-white rounded-lg text-sm font-bold hover:bg-[#D1335B]/90 flex items-center gap-1.5 shadow-sm"
                                    >
                                        <ExternalLink size={15} /> {t.wizard_apply_view_conflicts}
                                    </button>
                                )}
                                <button
                                    onClick={() => handleApply(false)}
                                    className="px-5 py-2 bg-[#0081D5] text-white rounded-lg text-sm font-bold hover:bg-[#0081D5]/90 flex items-center gap-1.5 shadow-sm"
                                >
                                    <CheckCircle2 size={16} />{' '}
                                    {isPreserveQuotasActive
                                        ? `${t.wizard_apply_btn} (${includedSeriesAppts.length})`
                                        : `${t.wizard_apply_btn} (${selectedDates.size})`}
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};
