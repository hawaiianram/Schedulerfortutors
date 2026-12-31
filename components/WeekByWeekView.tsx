import React, { useMemo, useState } from 'react';
import { Appointment, DayTimeOverride, PersonalHolidays, CalendarEvent, Language } from '../types';
import { CONSTANTS } from '../constants';
import { Logic } from '../utils/helpers';
import {
    ChevronLeft,
    ChevronRight,
    AlertTriangle,
    PlusCircle,
    Users,
    Book,
    X,
    UserCheck,
    Pencil,
    CalendarOff,
    Sparkles,
    RotateCcw,
    Flag,
    ArrowRightLeft,
    Plane,
    Send,
    Clock
} from 'lucide-react';
import { SubstituteModal } from './SubstituteModal';
import { RescheduleDatePanel } from './RescheduleDatePanel';

interface ScheduledEntry {
    appt: Appointment;
    lessonNum: number;
    isSub: boolean;
    isExtra: boolean;
}

interface SuggestedSlot {
    key: string;
    dateStr: string;
    appt: Appointment;
    scheduledCount: number;
    shortfall: number;
    isRestore: boolean;
}

interface Props {
    appointments: Appointment[];
    allAppointments?: Appointment[];
    personalHolidays: PersonalHolidays;
    events?: CalendarEvent[];
    academicYearStart: number;
    weekIndex: number;
    onWeekIndexChange: (idx: number) => void;
    onSlotClick: (dayIndex: number, hour: number, minute: number) => void;
    onEditAppt: (appt: Appointment) => void;
    onUpdateAppt: (appt: Appointment) => void;
    onShowToast: (msg: string) => void;
    showSunday?: boolean;
    lang: Language;
}

export const WeekByWeekView: React.FC<Props> = ({
    appointments,
    allAppointments,
    personalHolidays,
    events = [],
    academicYearStart,
    weekIndex,
    onWeekIndexChange,
    onSlotClick,
    onEditAppt,
    onUpdateAppt,
    onShowToast,
    showSunday = false,
    lang
}) => {
    const conflictPool = allAppointments || appointments;
    const eventsByDate = useMemo(() => Logic.getEventsByDateMap(events), [events]);
    const t = CONSTANTS.TRANSLATIONS[lang];
    const yearMin = `${academicYearStart}-04-01`;
    const yearMax = `${academicYearStart + 1}-03-31`;
    const locale = lang === 'ja' ? 'ja-JP' : 'en-US';

    const [quickAction, setQuickAction] = useState<{ dateStr: string; entry: ScheduledEntry; conflicts: Appointment[] } | null>(null);
    const [showReschedulePicker, setShowReschedulePicker] = useState(false);
    const [subTarget, setSubTarget] = useState<{ appt: Appointment; dateStr: string } | null>(null);
    const [showSuggestionsStrip, setShowSuggestionsStrip] = useState(true);

    const nationalHolidays = useMemo(
        () => Logic.getAcademicYearHolidays(academicYearStart),
        [academicYearStart]
    );

    const weeks = useMemo(
        () => Logic.getAcademicYearWeeks(academicYearStart),
        [academicYearStart]
    );

    const safeWeekIndex = Math.min(Math.max(0, weekIndex), Math.max(0, weeks.length - 1));
    const currentWeek = weeks[safeWeekIndex];

    // Precompute annual schedule map once per data change (filtered for display)
    const scheduleMap = useMemo(() => {
        const map = new Map<string, ScheduledEntry[]>();
        appointments.forEach(appt => {
            const dates = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);
            const additionalSet = new Set(appt.additionalDates || []);
            dates.forEach(d => {
                const key = Logic.formatDateStr(d.date);
                const list = map.get(key) || [];
                list.push({
                    appt,
                    lessonNum: d.lessonNum,
                    isSub: d.isSub,
                    isExtra: additionalSet.has(key)
                });
                map.set(key, list);
            });
        });
        map.forEach((list, dateKey) => {
            const dow = Logic.parseLocalDate(dateKey).getDay();
            list.sort((a, b) => {
                const ta = Logic.getEffectiveTime(a.appt, dow, dateKey);
                const tb = Logic.getEffectiveTime(b.appt, dow, dateKey);
                return (ta.startHour * 60 + ta.startMinute) - (tb.startHour * 60 + tb.startMinute);
            });
        });
        return map;
    }, [appointments, personalHolidays, academicYearStart]);

    // Full schedule map across all classes so filtering never hides real double-bookings or blockers
    const fullScheduleMap = useMemo(() => {
        if (conflictPool === appointments) return scheduleMap;
        const map = new Map<string, ScheduledEntry[]>();
        conflictPool.forEach(appt => {
            const dates = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);
            const additionalSet = new Set(appt.additionalDates || []);
            dates.forEach(d => {
                const key = Logic.formatDateStr(d.date);
                const list = map.get(key) || [];
                list.push({
                    appt,
                    lessonNum: d.lessonNum,
                    isSub: d.isSub,
                    isExtra: additionalSet.has(key)
                });
                map.set(key, list);
            });
        });
        map.forEach((list, dateKey) => {
            const dow = Logic.parseLocalDate(dateKey).getDay();
            list.sort((a, b) => {
                const ta = Logic.getEffectiveTime(a.appt, dow, dateKey);
                const tb = Logic.getEffectiveTime(b.appt, dow, dateKey);
                return (ta.startHour * 60 + ta.startMinute) - (tb.startHour * 60 + tb.startMinute);
            });
        });
        return map;
    }, [conflictPool, appointments, scheduleMap, personalHolidays, academicYearStart]);

    // Annual scheduled count per appointment
    const scheduledCounts = useMemo(() => {
        const counts = new Map<string, number>();
        appointments.forEach(appt => {
            counts.set(appt.id, Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart).length);
        });
        return counts;
    }, [appointments, personalHolidays, academicYearStart]);

    // Find every week index across the academic year that has a real date-level double booking
    const conflictWeekIndices = useMemo(() => {
        const set = new Set<number>();
        const visibleIds = new Set(appointments.map(a => a.id));
        fullScheduleMap.forEach((entries, dateStr) => {
            if (entries.length < 2) return;
            const conflicts = Logic.getDateConflictPairs(entries, Logic.parseLocalDate(dateStr).getDay(), dateStr);
            if (conflicts.size > 0) {
                for (const id of conflicts.keys()) {
                    if (visibleIds.has(id)) {
                        set.add(Logic.getWeekIndexForDate(dateStr, weeks));
                        break;
                    }
                }
            }
        });
        return Array.from(set).sort((a, b) => a - b);
    }, [fullScheduleMap, appointments, weeks]);

    // Compute academic-year months for quick Jump-to-Month selector
    const monthOptions = useMemo(() => {
        const opts: { key: string; label: string; weekIdx: number }[] = [];
        for (let i = 0; i < 12; i++) {
            const d = new Date(academicYearStart, 3 + i, 1);
            const dateStr = Logic.formatDateStr(d);
            opts.push({
                key: dateStr.slice(0, 7),
                label: d.toLocaleDateString(locale, { month: 'short', year: 'numeric' }),
                weekIdx: Logic.getWeekIndexForDate(dateStr, weeks)
            });
        }
        return opts;
    }, [academicYearStart, weeks, locale]);

    // Per-day detailed info for the currently viewed week
    const weekDayData = useMemo(() => {
        if (!currentWeek) return [];
        return currentWeek.days.map(date => {
            const dateStr = Logic.formatDateStr(date);
            const inYear = dateStr >= yearMin && dateStr <= yearMax;
            const natHol = nationalHolidays[dateStr] || null;
            const persHol = personalHolidays[dateStr] || null;
            const isObon = Logic.isObon(date.getMonth(), date.getDate());
            const isSummer = Logic.isSummerVacation(date.getMonth(), date.getDate());
            const entries = inYear ? (scheduleMap.get(dateStr) || []) : [];
            const fullEntries = inYear ? (fullScheduleMap.get(dateStr) || []) : [];
            const fullConflictMap = Logic.getDateConflictPairs(fullEntries, date.getDay(), dateStr);
            const visibleIds = new Set(entries.map(e => e.appt.id));
            const conflictMap = new Map<string, Appointment[]>();
            fullConflictMap.forEach((others, id) => {
                if (visibleIds.has(id)) {
                    conflictMap.set(id, others);
                }
            });

            // Compute open-slot suggestions for under-quota classes on this day
            const suggestions: SuggestedSlot[] = [];
            if (inYear && !natHol && !persHol && !isObon) {
                const scheduledIds = new Set(fullEntries.map(e => e.appt.id));
                const activeBlockers = fullEntries.filter(e => !e.appt.isSubstitute && !e.isSub);
                const dow = date.getDay();

                appointments.forEach(appt => {
                    if (appt.isSubstitute) return;
                    if (!appt.daysOfWeek || !appt.daysOfWeek.includes(dow)) return;
                    if (scheduledIds.has(appt.id)) return;
                    if (appt.observeSummerVacation && isSummer) return;

                    const count = scheduledCounts.get(appt.id) ?? 0;
                    const shortfall = appt.targetLessons - count;
                    if (shortfall <= 0) return;

                    // Check if scheduled time slot is free of conflicts with active lessons
                    const myEff = Logic.getEffectiveTime(appt, dow);
                    const myStart = myEff.startHour * 60 + myEff.startMinute;
                    const myEnd = myStart + myEff.durationMinutes;
                    const hasBlocker = activeBlockers.some(b => {
                        const bEff = Logic.getEffectiveTime(b.appt, dow, dateStr);
                        const bStart = bEff.startHour * 60 + bEff.startMinute;
                        const bEnd = bStart + bEff.durationMinutes;
                        return myStart < bEnd && myEnd > bStart;
                    });
                    if (hasBlocker) return;

                    const wasExcluded = Boolean(appt.excludedDates && appt.excludedDates.includes(dateStr));
                    const isNaturallyStandard = Logic.isStandardLessonDay(appt, dateStr, personalHolidays, academicYearStart, true);

                    suggestions.push({
                        key: `sug-${appt.id}-${dateStr}`,
                        dateStr,
                        appt,
                        scheduledCount: count,
                        shortfall,
                        isRestore: wasExcluded && isNaturallyStandard
                    });
                });

                suggestions.sort((a, b) => {
                    const ta = Logic.getEffectiveTime(a.appt, dow);
                    const tb = Logic.getEffectiveTime(b.appt, dow);
                    return (ta.startHour * 60 + ta.startMinute) - (tb.startHour * 60 + tb.startMinute);
                });
            }

            // Combined layout so scheduled cards and suggestion cards never overlap visually
            const layoutItems: Appointment[] = [
                ...entries.map(e => e.appt),
                ...suggestions.map(s => ({
                    ...s.appt,
                    id: s.key
                }))
            ];
            const layoutMap = Logic.calculateLayout(layoutItems, date.getDay(), dateStr);

            return {
                date,
                dateStr,
                dayIndex: date.getDay(),
                inYear,
                natHol,
                persHol,
                dayEvents: inYear ? (eventsByDate.get(dateStr) || []) : [],
                isObon,
                isSummer,
                entries,
                conflictMap,
                suggestions,
                layoutMap
            };
        });
    }, [currentWeek, yearMin, yearMax, nationalHolidays, personalHolidays, eventsByDate, scheduleMap, fullScheduleMap, appointments, scheduledCounts, academicYearStart]);

    // Week summary counts
    const weekSummary = useMemo(() => {
        let totalLessons = 0;
        const conflictSummaries: { dateStr: string; dayIndex: number; text: string; firstEntry: ScheduledEntry; conflicts: Appointment[] }[] = [];
        const allSuggestions: SuggestedSlot[] = [];

        weekDayData.forEach(day => {
            totalLessons += day.entries.length;
            allSuggestions.push(...day.suggestions);

            // Deduplicate conflict pairs per day for the summary strip
            const seenPairs = new Set<string>();
            day.conflictMap.forEach((others, apptId) => {
                const entry = day.entries.find(e => e.appt.id === apptId);
                if (!entry) return;
                others.forEach(other => {
                    const pairKey = [apptId, other.id].sort().join('|');
                    if (seenPairs.has(pairKey)) return;
                    seenPairs.add(pairKey);
                    conflictSummaries.push({
                        dateStr: day.dateStr,
                        dayIndex: day.dayIndex,
                        text: `${entry.appt.title || t.new_lesson} ↔ ${other.title || t.new_lesson} (${(() => { const ef = Logic.getEffectiveTime(entry.appt, day.dayIndex, day.dateStr); return Logic.formatTime(ef.startHour, ef.startMinute); })()})`,
                        firstEntry: entry,
                        conflicts: others
                    });
                });
            });
        });

        return { totalLessons, conflictSummaries, allSuggestions };
    }, [weekDayData, t.new_lesson]);

    const todayStr = Logic.formatDateStr(new Date());
    const todayInYear = todayStr >= yearMin && todayStr <= yearMax;

    const handleJumpToToday = () => {
        onWeekIndexChange(Logic.getWeekIndexForDate(todayStr, weeks));
    };

    const handleJumpToConflict = () => {
        if (conflictWeekIndices.length === 0) return;
        const nextIdx = conflictWeekIndices.find(i => i > safeWeekIndex);
        onWeekIndexChange(nextIdx !== undefined ? nextIdx : conflictWeekIndices[0]);
    };

    const handleAddSuggestion = (s: SuggestedSlot) => {
        const appt = s.appt;
        let nextExcluded = appt.excludedDates || [];
        let nextAdditional = appt.additionalDates || [];

        if (s.isRestore) {
            nextExcluded = nextExcluded.filter(d => d !== s.dateStr);
        } else {
            if (!nextAdditional.includes(s.dateStr)) {
                nextAdditional = [...nextAdditional, s.dateStr].sort();
            }
            if (nextExcluded.includes(s.dateStr)) {
                nextExcluded = nextExcluded.filter(d => d !== s.dateStr);
            }
        }

        onUpdateAppt({
            ...appt,
            excludedDates: nextExcluded,
            additionalDates: nextAdditional
        });
        onShowToast(`${t.added_suggestion_toast} ${appt.title || t.new_lesson} (${s.dateStr})`);
    };

    const handleAddAllSuggestions = () => {
        // Group non-overlapping suggestions per appointment so we don't accidentally introduce a double booking
        const byAppt = new Map<string, { appt: Appointment; dates: string[]; restores: string[] }>();
        const acceptedByDate = new Map<string, { start: number; end: number }[]>();
        const remainingNeed = new Map<string, number>();
        let addedTotal = 0;

        weekSummary.allSuggestions.forEach(s => {
            const need = remainingNeed.has(s.appt.id) ? remainingNeed.get(s.appt.id)! : s.shortfall;
            if (need <= 0) return;

            const myEff = Logic.getEffectiveTime(s.appt, Logic.parseLocalDate(s.dateStr).getDay());
            const myStart = myEff.startHour * 60 + myEff.startMinute;
            const myEnd = myStart + myEff.durationMinutes;
            const taken = acceptedByDate.get(s.dateStr) || [];
            if (taken.some(slot => myStart < slot.end && myEnd > slot.start)) return;

            taken.push({ start: myStart, end: myEnd });
            acceptedByDate.set(s.dateStr, taken);
            remainingNeed.set(s.appt.id, need - 1);

            const rec = byAppt.get(s.appt.id) || { appt: s.appt, dates: [], restores: [] };
            if (s.isRestore) rec.restores.push(s.dateStr);
            else rec.dates.push(s.dateStr);
            byAppt.set(s.appt.id, rec);
            addedTotal++;
        });

        byAppt.forEach(({ appt, dates, restores }) => {
            const nextExcluded = (appt.excludedDates || []).filter(d => !restores.includes(d) && !dates.includes(d));
            const nextAdditional = Array.from(new Set([...(appt.additionalDates || []), ...dates])).sort();
            onUpdateAppt({
                ...appt,
                excludedDates: nextExcluded,
                additionalDates: nextAdditional
            });
        });

        if (addedTotal > 0) {
            onShowToast(`${addedTotal} ${t.added_all_suggestions_toast}`);
        }
    };

    const handleToggleSubstituteDate = (appt: Appointment, dateStr: string) => {
        const subs = appt.substituteDates || [];
        const nextSubs = subs.includes(dateStr) ? subs.filter(d => d !== dateStr) : [...subs, dateStr];
        onUpdateAppt({ ...appt, substituteDates: nextSubs });
        setQuickAction(null);
    };

    const handleCancelDate = (appt: Appointment, dateStr: string) => {
        const naturallyStandard = Logic.isStandardLessonDay(appt, dateStr, personalHolidays, academicYearStart, true);
        if (naturallyStandard) {
            const nextEx = Array.from(new Set([...(appt.excludedDates || []), dateStr])).sort();
            onUpdateAppt({ ...appt, excludedDates: nextEx });
        } else {
            const nextAdd = (appt.additionalDates || []).filter(d => d !== dateStr);
            onUpdateAppt({ ...appt, additionalDates: nextAdd });
        }
        setQuickAction(null);
        onShowToast(`${t.canceled_date_toast} ${dateStr}`);
    };

    const handleMoveDate = (
        appt: Appointment,
        fromDateStr: string,
        toDateStr: string,
        timeOverride?: DayTimeOverride | null
    ) => {
        const updated = Logic.moveLessonDate(
            appt,
            fromDateStr,
            toDateStr,
            personalHolidays,
            academicYearStart,
            timeOverride
        );
        onUpdateAppt(updated);
        setShowReschedulePicker(false);
        setQuickAction(null);
        if (fromDateStr === toDateStr) {
            onShowToast(
                timeOverride
                    ? (lang === 'ja'
                        ? `時間を変更しました: ${Logic.formatTime(timeOverride.startHour, timeOverride.startMinute)}`
                        : `Updated time to ${Logic.formatTime(timeOverride.startHour, timeOverride.startMinute)}`)
                    : (lang === 'ja' ? '通常時間に戻しました' : 'Reset to normal time')
            );
        } else {
            const timeSuffix = timeOverride
                ? ` (${Logic.formatTime(timeOverride.startHour, timeOverride.startMinute)})`
                : '';
            onShowToast(`${t.moved_lesson_toast} ${toDateStr}${timeSuffix}`);
        }
    };

    const openSlotSuggestions = useMemo(() => {
        if (!quickAction || quickAction.conflicts.length === 0 || quickAction.entry.isSub) return [];
        return Logic.findNearestOpenDates(
            quickAction.entry.appt,
            quickAction.dateStr,
            conflictPool,
            personalHolidays,
            academicYearStart,
            3
        );
    }, [quickAction, conflictPool, personalHolidays, academicYearStart]);

    const formatWeekRange = () => {
        if (!currentWeek) return '';
        const first = currentWeek.days[0];
        const last = currentWeek.days[6];
        const fmt = (d: Date) => d.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
        return `${fmt(first)} – ${fmt(last)}, ${last.getFullYear()}`;
    };

    return (
        <div className="flex flex-col flex-1 min-h-0">
            {/* Week Navigation Bar */}
            <div className="bg-slate-50/70 border-b border-slate-200 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
                <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center bg-white rounded-lg border border-slate-200 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        <button
                            onClick={() => onWeekIndexChange(Math.max(0, safeWeekIndex - 1))}
                            disabled={safeWeekIndex === 0}
                            title={t.prev_week}
                            className="p-1.5 hover:bg-slate-50 text-slate-600 disabled:opacity-30 transition-colors"
                        >
                            <ChevronLeft size={15} />
                        </button>
                        <div className="px-2.5 sm:px-3 py-1 text-xs font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                            {formatWeekRange()}
                            <span className="font-normal text-slate-400 ml-1.5">W{safeWeekIndex + 1}/{weeks.length}</span>
                        </div>
                        <button
                            onClick={() => onWeekIndexChange(Math.min(weeks.length - 1, safeWeekIndex + 1))}
                            disabled={safeWeekIndex >= weeks.length - 1}
                            title={t.next_week}
                            className="p-1.5 hover:bg-slate-50 text-slate-600 disabled:opacity-30 transition-colors"
                        >
                            <ChevronRight size={15} />
                        </button>
                    </div>

                    {todayInYear && (
                        <button
                            onClick={handleJumpToToday}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                        >
                            {t.today_btn}
                        </button>
                    )}

                    <select
                        value=""
                        onChange={e => {
                            if (e.target.value !== '') onWeekIndexChange(Number(e.target.value));
                        }}
                        aria-label={t.jump_to_month}
                        className="hidden sm:block bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-slate-300 cursor-pointer outline-none"
                    >
                        <option value="">{t.jump_to_month}...</option>
                        {monthOptions.map(m => (
                            <option key={m.key} value={m.weekIdx}>{m.label}</option>
                        ))}
                    </select>

                    {conflictWeekIndices.length > 0 && (
                        <button
                            onClick={handleJumpToConflict}
                            className="px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg flex items-center gap-1 transition-colors tabular-nums"
                        >
                            <AlertTriangle size={12} />
                            <span className="hidden sm:inline">{t.jump_to_conflict}</span> ({conflictWeekIndices.length})
                        </button>
                    )}
                </div>

                <div className="hidden sm:flex items-center gap-2 flex-wrap text-xs font-medium">
                    <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-600 tabular-nums">
                        {weekSummary.totalLessons} {t.lessons}
                    </span>
                    {weekSummary.conflictSummaries.length > 0 && (
                        <span className="px-2.5 py-1 rounded-md bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1 font-semibold tabular-nums">
                            <AlertTriangle size={12} />
                            {weekSummary.conflictSummaries.length} {t.double_bookings_week}
                        </span>
                    )}
                    {weekSummary.allSuggestions.length > 0 && (
                        <button
                            onClick={() => setShowSuggestionsStrip(v => !v)}
                            className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-dashed border-emerald-300 flex items-center gap-1 hover:bg-emerald-100 transition-colors tabular-nums"
                        >
                            <Sparkles size={12} />
                            {weekSummary.allSuggestions.length} {t.suggested_slots_week}
                        </button>
                    )}
                </div>
            </div>

            {/* Week Conflict Alert Strip */}
            {weekSummary.conflictSummaries.length > 0 && (
                <div className="bg-[#D1335B]/10 border-b border-[#D1335B]/30 px-2.5 sm:px-4 py-1.5 sm:py-2 flex flex-nowrap overflow-x-auto sm:flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs flex-shrink-0">
                    <span className="font-bold text-[#D1335B] flex items-center gap-1 mr-1 whitespace-nowrap">
                        <AlertTriangle size={13} /> {t.double_booked}:
                    </span>
                    {weekSummary.conflictSummaries.map((cs, idx) => (
                        <button
                            key={idx}
                            onClick={() => setQuickAction({ dateStr: cs.dateStr, entry: cs.firstEntry, conflicts: cs.conflicts })}
                            className="bg-white border border-[#D1335B]/40 text-[#D1335B] hover:bg-[#D1335B] hover:text-white rounded px-2 py-0.5 font-bold transition-colors whitespace-nowrap"
                        >
                            {CONSTANTS.DAYS[cs.dayIndex]} {cs.dateStr.slice(5)}: {cs.text}
                        </button>
                    ))}
                </div>
            )}

            {/* Under-Quota Open Slot Suggestions Strip (desktop/tablet) */}
            {weekSummary.allSuggestions.length > 0 && showSuggestionsStrip && (
                <div className="hidden md:flex bg-[#03BD5B]/5 border-b border-dashed border-[#03BD5B]/40 px-4 py-2 flex-wrap items-center justify-between gap-2 text-xs flex-shrink-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#028741] flex items-center gap-1">
                            <Sparkles size={13} /> {t.suggested_slot}:
                        </span>
                        {weekSummary.allSuggestions.map(s => {
                            const d = Logic.parseLocalDate(s.dateStr);
                            const dayName = (lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS)[d.getDay()];
                            return (
                                <button
                                    key={s.key}
                                    onClick={() => handleAddSuggestion(s)}
                                    className="bg-white border border-dashed border-[#03BD5B] text-[#028741] hover:bg-[#03BD5B] hover:text-white rounded-md px-2 py-1 font-bold flex items-center gap-1.5 transition-colors shadow-sm"
                                    title={`${s.appt.title} — ${s.scheduledCount}/${s.appt.targetLessons} (-${s.shortfall})`}
                                >
                                    {s.isRestore ? <RotateCcw size={11} /> : <PlusCircle size={11} />}
                                    <span>
                                        {dayName} {d.getMonth() + 1}/{d.getDate()} · {s.appt.title || t.new_lesson} ({(() => { const ef = Logic.getEffectiveTime(s.appt, d.getDay()); return Logic.formatTime(ef.startHour, ef.startMinute); })()})
                                    </span>
                                    <span className="opacity-75 font-mono text-[10px]">
                                        {s.scheduledCount}/{s.appt.targetLessons}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    {weekSummary.allSuggestions.length > 1 && (
                        <button
                            onClick={handleAddAllSuggestions}
                            className="px-2.5 py-1 bg-[#03BD5B] text-white rounded-md font-bold hover:bg-[#029e4c] whitespace-nowrap shadow-sm"
                        >
                            {t.add_all_suggestions}
                        </button>
                    )}
                </div>
            )}

            {/* Main Week Time Grid */}
            <div className="flex-1 overflow-auto relative bg-white">
                <div className="flex min-w-[640px] sm:min-w-[780px] lg:min-w-[920px] pb-20">
                    {/* Time Ruler */}
                    <div className="w-12 sm:w-14 lg:w-16 flex-shrink-0 bg-white border-r border-slate-200 sticky left-0 z-20">
                        <div className="h-14 border-b border-slate-200 bg-slate-50 sticky top-0 z-30 box-border"></div>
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

                    {/* Day Columns */}
                    {weekDayData
                        .filter(day => day.dayIndex !== 0 || showSunday || day.entries.length > 0 || day.suggestions.length > 0)
                        .map(day => {
                        const isToday = day.dateStr === todayStr;
                        const dayLabel = (lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS)[day.dayIndex];
                        const hasDayConflict = day.conflictMap.size > 0;

                        const offGridScheduled = day.entries.filter(e => {
                            const ef = Logic.getEffectiveTime(e.appt, day.dayIndex, day.dateStr);
                            return ef.startHour < CONSTANTS.START_HOUR || ef.startHour >= CONSTANTS.END_HOUR;
                        });
                        const visibleScheduled = day.entries.filter(e => {
                            const ef = Logic.getEffectiveTime(e.appt, day.dayIndex, day.dateStr);
                            return ef.startHour >= CONSTANTS.START_HOUR && ef.startHour < CONSTANTS.END_HOUR;
                        });
                        const visibleSuggestions = day.suggestions.filter(s => {
                            const ef = Logic.getEffectiveTime(s.appt, day.dayIndex);
                            return ef.startHour >= CONSTANTS.START_HOUR && ef.startHour < CONSTANTS.END_HOUR;
                        });

                        const blockingEvent = day.dayEvents.find(e => e.blocksLessons);
                        const infoEvent = day.dayEvents.find(e => !e.blocksLessons);
                        const blockStyle = blockingEvent ? Logic.getEventCategoryStyle(blockingEvent.category) : null;

                        let headerBg = 'bg-slate-50 text-slate-700';
                        if (!day.inYear) headerBg = 'bg-slate-50/60 text-slate-400';
                        else if (blockingEvent && blockStyle) headerBg = `${blockStyle.bg} text-white`;
                        else if (day.persHol) headerBg = 'bg-slate-800 text-white';
                        else if (day.natHol) headerBg = 'bg-rose-50 text-rose-700';
                        else if (hasDayConflict) headerBg = 'bg-rose-50/80 text-rose-700';
                        else if (infoEvent) headerBg = 'bg-amber-50 text-amber-800';
                        else if (isToday) headerBg = 'bg-[#0081D5]/10 text-[#0081D5]';
                        else if (day.isObon) headerBg = 'bg-orange-50 text-orange-800';

                        const isCompactSunday = day.dayIndex === 0 && day.entries.length === 0 && day.suggestions.length === 0;
                        const occInMonth = Math.ceil(day.date.getDate() / 7);
                        const occBadge = day.inYear && !isCompactSunday && (occInMonth === 1 || occInMonth === 3)
                            ? { label: 'A', title: t.week_pattern_a, cls: 'bg-indigo-100 text-indigo-700' }
                            : day.inYear && !isCompactSunday && (occInMonth === 2 || occInMonth === 4)
                                ? { label: 'B', title: t.week_pattern_b, cls: 'bg-amber-100 text-amber-800' }
                                : null;

                        const colWidthClass = isCompactSunday
                            ? 'w-12 sm:w-14 flex-shrink-0'
                            : 'flex-1 min-w-[125px] sm:min-w-[140px] lg:min-w-[155px]';

                        return (
                            <div
                                key={day.dateStr}
                                className={`border-r border-slate-200 last:border-r-0 relative flex flex-col ${colWidthClass} ${!day.inYear ? 'bg-slate-50/50' : isCompactSunday ? 'bg-slate-50/60' : blockingEvent ? 'bg-teal-50/30' : day.persHol ? 'bg-slate-100/70' : day.natHol ? 'bg-rose-50/30' : infoEvent ? 'bg-amber-50/30' : day.isSummer ? 'bg-orange-50/20' : 'bg-white'}`}
                            >
                                {/* Day Header */}
                                <div
                                    title={isCompactSunday ? `${dayLabel} ${day.date.getMonth() + 1}/${day.date.getDate()}${day.persHol ? ` • ${day.persHol}` : day.natHol ? ` • ${day.natHol}` : blockingEvent ? ` • ${blockingEvent.title}` : ''}` : undefined}
                                    className={`h-14 border-b border-[#ADB9C9] px-1 flex flex-col items-center justify-center sticky top-0 z-10 shadow-sm box-border ${isCompactSunday ? 'bg-[#E5EAF0] text-[#8393A7]' : headerBg}`}
                                >
                                    {isCompactSunday ? (
                                        <>
                                            <span className="text-[10px] font-bold leading-tight">
                                                {lang === 'ja' ? dayLabel : dayLabel.slice(0, 2)}
                                            </span>
                                            <span className={`text-[10px] font-semibold mt-0.5 px-1 rounded-full ${isToday ? 'bg-[#0081D5] text-white' : ''}`}>
                                                {day.date.getMonth() + 1}/{day.date.getDate()}
                                            </span>
                                        </>
                                    ) : (
                                        <>
                                            <div className="flex items-center gap-1 font-bold text-xs leading-tight">
                                                <span>{dayLabel}</span>
                                                <span className={`px-1.5 py-0.5 rounded-full text-[11px] ${isToday ? 'bg-[#0081D5] text-white' : ''}`}>
                                                    {day.date.getMonth() + 1}/{day.date.getDate()}
                                                </span>
                                                {occBadge && (
                                                    <span title={occBadge.title} className={`px-1 rounded text-[9px] font-extrabold leading-tight ${occBadge.cls}`}>
                                                        {occBadge.label}
                                                    </span>
                                                )}
                                                {hasDayConflict && (
                                                    <AlertTriangle size={12} className="text-[#D1335B] animate-pulse" />
                                                )}
                                            </div>
                                            <div className="text-[10px] truncate max-w-full leading-tight mt-0.5 font-medium opacity-95">
                                                {!day.inYear && t.outside_year}
                                                {day.inYear && blockingEvent && (
                                                    <span className="flex items-center gap-1">
                                                        {blockingEvent.category === 'travel' ? <Plane size={9} /> : <CalendarOff size={9} />}
                                                        {blockingEvent.title}
                                                    </span>
                                                )}
                                                {day.inYear && !blockingEvent && day.persHol && (
                                                    <span className="flex items-center gap-1"><CalendarOff size={9} /> {day.persHol}</span>
                                                )}
                                                {day.inYear && !blockingEvent && !day.persHol && day.natHol && (
                                                    <span className="flex items-center gap-1"><Flag size={9} /> {day.natHol}</span>
                                                )}
                                                {day.inYear && !blockingEvent && !day.persHol && !day.natHol && infoEvent && (
                                                    <span className="flex items-center gap-1"><Sparkles size={9} /> {infoEvent.title}</span>
                                                )}
                                                {day.inYear && !blockingEvent && !day.persHol && !day.natHol && !infoEvent && day.isObon && t.obon_label}
                                                {day.inYear && !blockingEvent && !day.persHol && !day.natHol && !infoEvent && !day.isObon && day.isSummer && t.summer_label}
                                            </div>
                                        </>
                                    )}
                                    {offGridScheduled.length > 0 && (
                                        <button
                                            onClick={() => setQuickAction({
                                                dateStr: day.dateStr,
                                                entry: offGridScheduled[0],
                                                conflicts: day.conflictMap.get(offGridScheduled[0].appt.id) || []
                                            })}
                                            className="absolute right-1 top-1 text-[9px] font-bold bg-[#FF9947]/25 text-[#d97526] px-1 rounded"
                                            title={offGridScheduled.map(e => e.appt.title).join(', ')}
                                        >
                                            {offGridScheduled.length} &lt;8a
                                        </button>
                                    )}
                                </div>

                                {/* Grid Area */}
                                <div className="relative flex-1 overflow-hidden">
                                    {Array.from({ length: CONSTANTS.END_HOUR - CONSTANTS.START_HOUR }).map((_, i) => (
                                        <div
                                            key={i}
                                            className={`border-t border-[#EBEFF3] transition-colors box-border first:border-t-0 ${day.inYear ? 'hover:bg-[#EBEFF3]/40 cursor-pointer' : ''}`}
                                            style={{ height: CONSTANTS.PIXELS_PER_HOUR }}
                                            onClick={(e) => {
                                                if (!day.inYear) return;
                                                const rect = e.currentTarget.getBoundingClientRect();
                                                const mins = Math.floor(((e.clientY - rect.top) / CONSTANTS.PIXELS_PER_HOUR) * 60);
                                                const snapMins = Math.round(mins / CONSTANTS.SNAP_MINUTES) * CONSTANTS.SNAP_MINUTES;
                                                const totalMinutes = i * 60 + snapMins;
                                                const clickHour = CONSTANTS.START_HOUR + Math.floor(totalMinutes / 60);
                                                const clickMin = totalMinutes % 60;
                                                if (clickHour < CONSTANTS.END_HOUR) {
                                                    onSlotClick(day.dayIndex, clickHour, clickMin);
                                                }
                                            }}
                                        />
                                    ))}

                                    {/* Scheduled Lesson Cards */}
                                    {visibleScheduled.map(entry => {
                                        const { appt, lessonNum, isSub, isExtra } = entry;
                                        const effTime = Logic.getEffectiveTime(appt, day.dayIndex, day.dateStr);
                                        const isCustomTime = Logic.hasCustomDateTime(appt, day.dateStr);
                                        const minutesFromStart = (effTime.startHour - CONSTANTS.START_HOUR) * 60 + effTime.startMinute;
                                        const top = (minutesFromStart / 60) * CONSTANTS.PIXELS_PER_HOUR;
                                        const height = Math.max(28, (effTime.durationMinutes / 60) * CONSTANTS.PIXELS_PER_HOUR);

                                        const layout = day.layoutMap.get(appt.id) || { col: 0, total: 1 };
                                        const width = 100 / layout.total;
                                        const left = layout.col * width;

                                        const conflicts = day.conflictMap.get(appt.id) || [];
                                        const isDoubleBooked = conflicts.length > 0 && !appt.isSubstitute && !isSub;
                                        const color = Logic.getApptColor(appt);
                                        const totalScheduled = scheduledCounts.get(appt.id) ?? 0;

                                        const cardClasses = isDoubleBooked
                                            ? 'bg-rose-50 border-l-rose-500 ring-1 ring-rose-300 text-rose-900'
                                            : isSub || appt.isSubstitute
                                                ? 'bg-slate-100 bg-striped border-l-slate-400 text-slate-700'
                                                : `${color.light} ${color.border} ${color.text}`;

                                        const tooltipLines = [
                                            appt.title || t.new_lesson,
                                            `${Logic.formatTime(effTime.startHour, effTime.startMinute)} (${effTime.durationMinutes}m)${isCustomTime ? (lang === 'ja' ? ' • 時間変更' : ' • Custom time') : ''}`,
                                            appt.location ? `📍 ${appt.location}` : '',
                                            appt.tags && appt.tags.length > 0 ? appt.tags.map(tg => `#${tg}`).join(' ') : '',
                                            `#${lessonNum}/${appt.targetLessons}`,
                                            isDoubleBooked ? `⚠ ${t.overlaps_with} ${conflicts.map(c => c.title).join(', ')}` : ''
                                        ].filter(Boolean);

                                        return (
                                            <div
                                                key={`${appt.id}-${day.dateStr}`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setQuickAction({ dateStr: day.dateStr, entry, conflicts });
                                                }}
                                                title={tooltipLines.join('\n')}
                                                className={`absolute rounded-md px-2 py-1.5 text-[10px] border-l-[3px] border border-black/[0.04] cursor-pointer hover:shadow-md hover:brightness-[0.98] transition-all overflow-hidden flex flex-col justify-between box-border ${cardClasses}`}
                                                style={{
                                                    top: `${top + 1}px`,
                                                    height: `${Math.max(26, height - 2)}px`,
                                                    left: `calc(${left}% + 2px)`,
                                                    width: `calc(${width}% - 4px)`,
                                                    zIndex: isDoubleBooked ? 20 + layout.col : 10 + layout.col
                                                }}
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex items-start justify-between gap-1">
                                                        <div className="font-semibold truncate text-[11px] leading-snug">{appt.title || t.new_lesson}</div>
                                                        {isDoubleBooked && <AlertTriangle size={11} className="text-rose-600 flex-shrink-0 mt-0.5" />}
                                                    </div>
                                                    {height >= 38 && (
                                                        <div className="opacity-80 text-[10px] leading-tight truncate tabular-nums">
                                                            {Logic.formatTime(effTime.startHour, effTime.startMinute)} ({effTime.durationMinutes}m)
                                                        </div>
                                                    )}
                                                    {(height >= 54 || isCustomTime || isDoubleBooked) && (
                                                        <div className="flex items-center flex-wrap gap-1 mt-1">
                                                            {height >= 54 && (() => {
                                                                const badge = Logic.formatWeeksBadge(
                                                                    Logic.getEffectiveWeeksOfMonth(appt, day.dayIndex),
                                                                    lang
                                                                );
                                                                if (!badge) return null;
                                                                return <span className={`${badge.cls} px-1.5 py-0.5 rounded text-[9px] font-semibold leading-none`}>{badge.label}</span>;
                                                            })()}
                                                            {isDoubleBooked && (
                                                                <span className="bg-rose-600 text-white px-1 py-0.5 rounded text-[8px] font-semibold leading-none">
                                                                    {t.double_booked}
                                                                </span>
                                                            )}
                                                            {(isSub || appt.isSubstitute) && (
                                                                <span className="bg-slate-600 text-white px-1 py-0.5 rounded text-[8px] font-semibold leading-none truncate max-w-full">
                                                                    {appt.substituteTeachers?.[day.dateStr] ? `${t.sub_with_name} ${appt.substituteTeachers[day.dateStr]}` : t.sub}
                                                                </span>
                                                            )}
                                                            {isExtra && (
                                                                <span className="bg-emerald-600 text-white px-1 py-0.5 rounded text-[8px] font-semibold leading-none">{t.extra_badge}</span>
                                                            )}
                                                            {isCustomTime && (
                                                                <span
                                                                    className="bg-amber-500 text-white px-1 py-0.5 rounded text-[8px] font-semibold leading-none inline-flex items-center gap-0.5"
                                                                    title={lang === 'ja' ? '単発の時間変更' : 'Custom one-off time'}
                                                                >
                                                                    <Clock size={8} /> {lang === 'ja' ? '時間変更' : 'Time'}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>

                                                {height >= 72 && (
                                                    <div className="flex justify-between items-end mt-auto pt-1 gap-1 min-w-0">
                                                        <div className="flex items-center gap-1 min-w-0">
                                                            {appt.location && (
                                                                <span className="text-[9px] text-slate-600 truncate max-w-[90px]">
                                                                    {appt.location}
                                                                </span>
                                                            )}
                                                            {appt.roster?.length > 0 && (
                                                                <span className="bg-white/70 px-1 rounded text-slate-600 flex items-center gap-0.5 text-[9px] font-medium tabular-nums flex-shrink-0">
                                                                    <Users size={8} />{appt.roster.length}
                                                                </span>
                                                            )}
                                                            {appt.textbooks && appt.textbooks.length > 0 && (
                                                                <span className="bg-white/70 p-0.5 rounded text-slate-600 flex-shrink-0">
                                                                    <Book size={8} />
                                                                </span>
                                                            )}
                                                        </div>
                                                        <span className={`font-mono text-[9px] font-semibold px-1 rounded bg-white/75 tabular-nums flex-shrink-0 ${totalScheduled < appt.targetLessons ? 'text-amber-700' : 'text-slate-600'}`}>
                                                            #{lessonNum}/{appt.targetLessons}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}

                                    {/* Under-Quota Suggested Open Slot Cards */}
                                    {visibleSuggestions.map(s => {
                                        const { appt, scheduledCount, shortfall, isRestore } = s;
                                        const effTime = Logic.getEffectiveTime(appt, day.dayIndex);
                                        const minutesFromStart = (effTime.startHour - CONSTANTS.START_HOUR) * 60 + effTime.startMinute;
                                        const top = (minutesFromStart / 60) * CONSTANTS.PIXELS_PER_HOUR;
                                        const height = Math.max(30, (effTime.durationMinutes / 60) * CONSTANTS.PIXELS_PER_HOUR);

                                        const layout = day.layoutMap.get(s.key) || { col: 0, total: 1 };
                                        const width = 100 / layout.total;
                                        const left = layout.col * width;

                                        return (
                                            <button
                                                key={s.key}
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleAddSuggestion(s);
                                                }}
                                                title={`${t.suggested_slot}: ${appt.title} (${scheduledCount}/${appt.targetLessons}, -${shortfall})`}
                                                className="absolute rounded px-1.5 py-1 text-[10px] border-2 border-dashed border-[#03BD5B] bg-[#03BD5B]/[0.07] hover:bg-[#03BD5B]/20 text-[#028741] cursor-pointer transition-all overflow-hidden flex flex-col justify-between text-left box-border"
                                                style={{
                                                    top: `${top}px`,
                                                    height: `${height}px`,
                                                    left: `${left}%`,
                                                    width: `${width}%`,
                                                    zIndex: 8 + layout.col
                                                }}
                                            >
                                                <div className="flex justify-between items-start gap-1 leading-none">
                                                    <span className="font-bold truncate flex items-center gap-0.5 text-[10px]">
                                                        {isRestore ? <RotateCcw size={10} /> : <PlusCircle size={10} />}
                                                        {appt.title || t.new_lesson}
                                                    </span>
                                                    <span className="text-[9px] opacity-80 whitespace-nowrap">
                                                        {Logic.formatTime(effTime.startHour, effTime.startMinute)}
                                                    </span>
                                                </div>
                                                <div className="flex justify-between items-end mt-auto gap-1">
                                                    <span className="text-[9px] font-bold font-mono bg-white/80 px-1 rounded">
                                                        {scheduledCount}/{appt.targetLessons} (-{shortfall})
                                                    </span>
                                                    <span className="bg-[#03BD5B] text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                                                        {isRestore ? t.restore_suggested : t.add_suggested}
                                                    </span>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Quick Date Action Modal */}
            {quickAction && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 modal-enter">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-5 border border-[#ADB9C9]">
                        <div className="flex justify-between items-start mb-4">
                            <div>
                                <div className="text-xs font-bold text-[#8393A7] uppercase">
                                    {t.quick_actions} {quickAction.dateStr}
                                </div>
                                <h3 className="text-lg font-bold text-[#374355]">
                                    {quickAction.entry.appt.title || t.new_lesson}
                                </h3>
                                <div className="text-xs text-[#53657D] mt-0.5">
                                    {(() => {
                                        const qDate = Logic.parseLocalDate(quickAction.dateStr);
                                        const qEff = Logic.getEffectiveTime(quickAction.entry.appt, qDate.getDay(), quickAction.dateStr);
                                        const qCustom = Logic.hasCustomDateTime(quickAction.entry.appt, quickAction.dateStr);
                                        return (
                                            <span className="inline-flex items-center flex-wrap gap-1.5">
                                                <span>{`${Logic.formatTime(qEff.startHour, qEff.startMinute)} · ${qEff.durationMinutes} min · #${quickAction.entry.lessonNum}/${quickAction.entry.appt.targetLessons}`}</span>
                                                {qCustom && (
                                                    <span className="px-1.5 py-0.5 rounded bg-[#FF9947]/20 text-[#92400E] font-bold text-[10px] inline-flex items-center gap-0.5">
                                                        <Clock size={10} /> {lang === 'ja' ? '単発時間' : 'Custom time'}
                                                    </span>
                                                )}
                                            </span>
                                        );
                                    })()}
                                </div>
                            </div>
                            <button onClick={() => { setShowReschedulePicker(false); setQuickAction(null); }} className="text-gray-400 hover:text-gray-600">
                                <X size={18} />
                            </button>
                        </div>

                        {quickAction.conflicts.length > 0 && !quickAction.entry.isSub && (
                            <div className="mb-4 p-3 rounded-lg bg-[#D1335B]/10 border border-[#D1335B]/30 text-xs text-[#D1335B] space-y-2">
                                <div className="font-bold flex items-center gap-1.5">
                                    <AlertTriangle size={14} /> {t.double_booked}
                                </div>
                                <div>
                                    {t.overlaps_with}{' '}
                                    <strong>
                                        {quickAction.conflicts.map(c => {
                                            const cEff = Logic.getEffectiveTime(c, Logic.parseLocalDate(quickAction.dateStr).getDay(), quickAction.dateStr);
                                            return `${c.title || t.new_lesson} (${Logic.formatTime(cEff.startHour, cEff.startMinute)})`;
                                        }).join(', ')}
                                    </strong>
                                </div>
                                <div className="pt-2 border-t border-[#D1335B]/20">
                                    <div className="font-bold text-[#374355] flex items-center gap-1 mb-1.5">
                                        <ArrowRightLeft size={12} className="text-[#03BD5B]" /> {t.move_to_open_date}
                                    </div>
                                    {openSlotSuggestions.length > 0 ? (
                                        <div className="flex flex-wrap gap-1.5">
                                            {openSlotSuggestions.map(dateStr => {
                                                const d = Logic.parseLocalDate(dateStr);
                                                const dayLabel = (lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS)[d.getDay()];
                                                return (
                                                    <button
                                                        key={dateStr}
                                                        type="button"
                                                        onClick={() => handleMoveDate(quickAction.entry.appt, quickAction.dateStr, dateStr)}
                                                        className="px-2.5 py-1 rounded-md bg-white border border-[#03BD5B] text-[#028741] hover:bg-[#03BD5B] hover:text-white font-bold transition-colors"
                                                    >
                                                        {d.getMonth() + 1}/{d.getDate()} ({dayLabel})
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="text-[#8393A7] italic">{t.no_open_dates}</div>
                                    )}
                                </div>
                            </div>
                        )}

                        {showReschedulePicker ? (
                            <div className="mb-3">
                                <RescheduleDatePanel
                                    appt={quickAction.entry.appt}
                                    fromDateStr={quickAction.dateStr}
                                    allAppointments={conflictPool}
                                    personalHolidays={personalHolidays}
                                    academicYearStart={academicYearStart}
                                    lang={lang}
                                    onConfirm={(toDateStr, timeOverride) => handleMoveDate(quickAction.entry.appt, quickAction.dateStr, toDateStr, timeOverride)}
                                    onCancel={() => setShowReschedulePicker(false)}
                                />
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <button
                                    type="button"
                                    onClick={() => setShowReschedulePicker(true)}
                                    className="w-full py-2.5 px-3 rounded-lg bg-[#0081D5] text-white text-sm font-bold hover:bg-[#0071bb] flex items-center justify-center gap-2 transition-colors"
                                >
                                    <ArrowRightLeft size={15} /> {lang === 'ja' ? 'この回の日付・時間を変更' : 'Reschedule date or time'}
                                </button>
                                <button
                                    onClick={() => {
                                        const target = quickAction.entry.appt;
                                        setShowReschedulePicker(false);
                                        setQuickAction(null);
                                        onEditAppt(target);
                                    }}
                                    className="w-full py-2.5 px-3 rounded-lg bg-[#EBEFF3] text-[#374355] border border-[#ADB9C9] text-sm font-bold hover:bg-[#DCE3EC] flex items-center justify-center gap-2 transition-colors"
                                >
                                    <Pencil size={15} /> {t.edit_class_details}
                                </button>
                                <button
                                    onClick={() => {
                                        setSubTarget({ appt: quickAction.entry.appt, dateStr: quickAction.dateStr });
                                        setShowReschedulePicker(false);
                                        setQuickAction(null);
                                    }}
                                    className="w-full py-2.5 px-3 rounded-lg bg-[#374355] text-white text-sm font-bold hover:bg-[#2a3342] flex items-center justify-center gap-2 transition-colors"
                                >
                                    <Send size={15} /> {t.sub_send_btn}
                                </button>
                                <button
                                    onClick={() => handleToggleSubstituteDate(quickAction.entry.appt, quickAction.dateStr)}
                                    className={`w-full py-2.5 px-3 rounded-lg text-sm font-bold flex items-center justify-center gap-2 border transition-colors ${quickAction.entry.isSub ? 'bg-[#374355]/15 text-[#374355] border-[#374355]/40' : 'bg-white text-[#374355] border-[#ADB9C9] hover:bg-[#EBEFF3]'}`}
                                >
                                    <UserCheck size={15} /> {t.toggle_sub_date} {quickAction.entry.isSub ? `(${t.sub})` : ''}
                                </button>
                                <button
                                    onClick={() => handleCancelDate(quickAction.entry.appt, quickAction.dateStr)}
                                    className="w-full py-2.5 px-3 rounded-lg bg-[#D1335B]/10 text-[#D1335B] hover:bg-[#D1335B]/20 text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                                >
                                    <CalendarOff size={15} /> {t.cancel_this_date}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {subTarget && (
                <SubstituteModal
                    appt={subTarget.appt}
                    dateStr={subTarget.dateStr}
                    onSave={(updated, msg) => {
                        onUpdateAppt(updated);
                        if (msg) onShowToast(msg);
                    }}
                    onClose={() => setSubTarget(null)}
                    lang={lang}
                />
            )}
        </div>
    );
};
