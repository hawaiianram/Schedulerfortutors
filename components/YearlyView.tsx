import React, { useState, useRef, useEffect, useMemo } from 'react';
import { CONSTANTS } from '../constants';
import { Appointment, PersonalHolidays, CalendarEvent, CalendarEventCategory, ClientProfile, Language } from '../types';
import { Logic } from '../utils/helpers';
import {
    X,
    AlertTriangle,
    Calendar,
    UserCheck,
    PlusCircle,
    Filter,
    ChevronDown,
    CheckSquare,
    Square,
    Target,
    CalendarPlus,
    Search,
    MapPin,
    ArrowUpDown,
    RotateCcw,
    Tag,
    Plane,
    Sparkles,
    CalendarOff,
    Trash2,
    Send,
    Building2,
    ArrowRightLeft,
    Clock,
    SlidersHorizontal,
    CheckCircle2
} from 'lucide-react';
import { SubstituteModal } from './SubstituteModal';
import { MiniCalendarDatePicker } from './MiniCalendarDatePicker';
import { RescheduleDatePanel } from './RescheduleDatePanel';

type SortOption =
    | 'title_asc'
    | 'title_desc'
    | 'client'
    | 'location'
    | 'tag'
    | 'day_time'
    | 'progress_asc'
    | 'shortfall_desc'
    | 'sched_desc'
    | 'sched_asc';

type StatusFilter = 'all' | 'under' | 'met' | 'over';
type FrequencyFilter = 'all' | 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly';

interface Props {
    personalHolidays: PersonalHolidays;
    events?: CalendarEvent[];
    onToggleHoliday: (date: string) => void;
    onEditHolidayLabel?: (date: string, label: string) => void;
    onUpsertEvent?: (event: CalendarEvent) => void;
    onDeleteEvent?: (id: string) => void;
    appointments: Appointment[];
    clients?: ClientProfile[];
    onUpdateAppt: (appt: Appointment) => void;
    academicYearStart: number;
    onOpenRollover: () => void;
    lang: Language;
}

export const YearlyView: React.FC<Props> = ({
    personalHolidays,
    events = [],
    onToggleHoliday,
    onEditHolidayLabel,
    onUpsertEvent,
    onDeleteEvent,
    appointments,
    clients = [],
    onUpdateAppt,
    academicYearStart,
    onOpenRollover,
    lang
}) => {
    const [selectedDate, setSelectedDate] = useState<string | null>(null);
    const [rescheduleApptId, setRescheduleApptId] = useState<string | null>(null);
    const [subTarget, setSubTarget] = useState<{ appt: Appointment; dateStr: string } | null>(null);
    const [subNameDrafts, setSubNameDrafts] = useState<Record<string, string>>({});
    const [showQuickEventForm, setShowQuickEventForm] = useState(false);
    const [quickEventTitle, setQuickEventTitle] = useState('');
    const [quickEventEndDate, setQuickEventEndDate] = useState('');
    const [quickEventCategory, setQuickEventCategory] = useState<CalendarEventCategory>('travel');
    const [quickEventBlocks, setQuickEventBlocks] = useState(true);
    const [quickEventNotes, setQuickEventNotes] = useState('');
    const [holidayLabelDraft, setHolidayLabelDraft] = useState('');
    const [selectedFilters, setSelectedFilters] = useState<string[]>([]);
    const [isFilterOpen, setIsFilterOpen] = useState(false);
    const [searchText, setSearchText] = useState('');
    const [locationFilter, setLocationFilter] = useState<string>('all');
    const [clientFilter, setClientFilter] = useState<string>('all');
    const [tagFilter, setTagFilter] = useState<string>('all');
    const [dayFilters, setDayFilters] = useState<number[]>([]);
    const [frequencyFilter, setFrequencyFilter] = useState<FrequencyFilter>('all');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [conflictsOnly, setConflictsOnly] = useState(false);
    const [sortBy, setSortBy] = useState<SortOption>('title_asc');
    const [showTargets, setShowTargets] = useState(true);
    const [isFiltersPopoverOpen, setIsFiltersPopoverOpen] = useState(false);
    const filterRef = useRef<HTMLDivElement>(null);
    const popoverRef = useRef<HTMLDivElement>(null);
    const t = CONSTANTS.TRANSLATIONS[lang];

    useEffect(() => {
        if (!isFiltersPopoverOpen) return;
        const onDown = (e: MouseEvent) => {
            if (!popoverRef.current?.contains(e.target as Node)) {
                setIsFiltersPopoverOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsFiltersPopoverOpen(false);
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [isFiltersPopoverOpen]);

    const nationalHolidays = useMemo(
        () => Logic.getAcademicYearHolidays(academicYearStart),
        [academicYearStart]
    );

    const effectiveHolidays = useMemo(
        () => Logic.getEffectiveHolidays(personalHolidays, events),
        [personalHolidays, events]
    );

    const eventsByDate = useMemo(
        () => Logic.getEventsByDateMap(events),
        [events]
    );

    const clientMap = useMemo(() => {
        const m = new Map<string, ClientProfile>();
        clients.forEach(c => m.set(c.id, c));
        return m;
    }, [clients]);

    const activeClient = useMemo(
        () => (clientFilter !== 'all' && clientFilter !== '__none__' ? clientMap.get(clientFilter) : undefined),
        [clientFilter, clientMap]
    );

    const activeClientBlackoutMap = useMemo(
        () => (activeClient ? Logic.getClientBlackoutMap(activeClient, academicYearStart) : {}),
        [activeClient, academicYearStart]
    );

    const clientBlackoutsByDate = useMemo(() => {
        const map = new Map<string, Array<{ clientId: string; clientName: string; label: string }>>();
        clients.forEach(c => {
            const bMap = Logic.getClientBlackoutMap(c, academicYearStart);
            Object.entries(bMap).forEach(([dateStr, label]) => {
                const arr = map.get(dateStr) || [];
                arr.push({ clientId: c.id, clientName: c.name, label });
                map.set(dateStr, arr);
            });
        });
        return map;
    }, [clients, academicYearStart]);

    useEffect(() => {
        if (selectedDate) {
            setHolidayLabelDraft(personalHolidays[selectedDate] || '');
            setQuickEventEndDate(selectedDate);
            setShowQuickEventForm(false);
            setQuickEventTitle('');
            setQuickEventNotes('');
            const drafts: Record<string, string> = {};
            appointments.forEach(a => {
                drafts[a.id] = a.substituteTeachers?.[selectedDate] || '';
            });
            setSubNameDrafts(drafts);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedDate]);

    const yearLabel = Logic.formatAcademicYear(academicYearStart);

    // Clear filters & modal selection when switching academic year
    useEffect(() => {
        setSelectedDate(null);
        setSelectedFilters([]);
        setSearchText('');
        setLocationFilter('all');
        setClientFilter('all');
        setTagFilter('all');
        setDayFilters([]);
        setFrequencyFilter('all');
        setStatusFilter('all');
        setConflictsOnly(false);
    }, [academicYearStart]);

    // Close dropdowns when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (filterRef.current && !filterRef.current.contains(event.target as Node)) {
                setIsFilterOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    // Generate months for selected Japanese Academic Year (April startYear - March startYear+1)
    const months = useMemo(() => {
        const list: Date[] = [];
        const currentDate = new Date(academicYearStart, 3, 1);
        const endDate = new Date(academicYearStart + 1, 2, 31);
        while (currentDate <= endDate) {
            list.push(new Date(currentDate));
            currentDate.setMonth(currentDate.getMonth() + 1);
        }
        return list;
    }, [academicYearStart]);

    const toggleFilter = (id: string) => {
        setSelectedFilters(prev => {
            if (prev.includes(id)) return prev.filter(x => x !== id);
            return [...prev, id];
        });
    };

    const toggleDayFilter = (dayIdx: number) => {
        setDayFilters(prev =>
            prev.includes(dayIdx) ? prev.filter(d => d !== dayIdx) : [...prev, dayIdx].sort()
        );
    };

    const clearAllFilters = () => {
        setSelectedFilters([]);
        setSearchText('');
        setLocationFilter('all');
        setClientFilter('all');
        setTagFilter('all');
        setDayFilters([]);
        setFrequencyFilter('all');
        setStatusFilter('all');
        setConflictsOnly(false);
    };

    const locationOptions = useMemo(() => {
        const set = new Set<string>();
        let hasEmpty = false;
        appointments.forEach(a => {
            const loc = (a.location || '').trim();
            if (loc) set.add(loc);
            else hasEmpty = true;
        });
        return {
            values: Array.from(set).sort((a, b) => a.localeCompare(b)),
            hasEmpty
        };
    }, [appointments]);

    const tagOptions = useMemo(() => {
        const set = new Set<string>();
        let hasEmpty = false;
        appointments.forEach(a => {
            const tags = a.tags || [];
            if (tags.length === 0) {
                hasEmpty = true;
            } else {
                tags.forEach(tag => {
                    const clean = tag.trim();
                    if (clean) set.add(clean);
                });
            }
        });
        return {
            values: Array.from(set).sort((a, b) => a.localeCompare(b)),
            hasEmpty
        };
    }, [appointments]);

    const scheduledCounts = useMemo(() => {
        const map = new Map<string, number>();
        appointments.forEach(appt => {
            map.set(appt.id, Logic.getAnnualLessonDates(appt, effectiveHolidays, academicYearStart).length);
        });
        return map;
    }, [appointments, effectiveHolidays, academicYearStart]);

    const hasActiveFilter =
        selectedFilters.length > 0 ||
        searchText.trim() !== '' ||
        locationFilter !== 'all' ||
        clientFilter !== 'all' ||
        tagFilter !== 'all' ||
        dayFilters.length > 0 ||
        frequencyFilter !== 'all' ||
        statusFilter !== 'all' ||
        conflictsOnly;

    const filteredAppointments = useMemo(() => {
        const q = searchText.trim().toLowerCase();
        return appointments.filter(appt => {
            if (selectedFilters.length > 0 && !selectedFilters.includes(appt.id)) return false;

            if (locationFilter === '__none__') {
                if ((appt.location || '').trim() !== '') return false;
            } else if (locationFilter !== 'all') {
                if ((appt.location || '').trim() !== locationFilter) return false;
            }

            if (clientFilter === '__none__') {
                if (appt.clientId && clientMap.has(appt.clientId)) return false;
            } else if (clientFilter !== 'all') {
                if (appt.clientId !== clientFilter) return false;
            }

            if (tagFilter === '__none__') {
                if ((appt.tags || []).length > 0) return false;
            } else if (tagFilter !== 'all') {
                const apptTags = appt.tags || [];
                if (!apptTags.some(tag => tag.trim().toLowerCase() === tagFilter.toLowerCase())) return false;
            }

            if (dayFilters.length > 0) {
                const apptDays = appt.daysOfWeek || [];
                if (!dayFilters.some(d => apptDays.includes(d))) return false;
            }

            if (frequencyFilter !== 'all') {
                const perDayValues = appt.dayFrequencies ? Object.values(appt.dayFrequencies) : [];
                const matchesGlobal = appt.frequency === frequencyFilter;
                const matchesPerDay = perDayValues.includes(frequencyFilter);
                if (!matchesGlobal && !matchesPerDay) return false;
            }

            const scheduled = scheduledCounts.get(appt.id) ?? 0;
            if (statusFilter === 'under' && scheduled >= appt.targetLessons) return false;
            if (statusFilter === 'met' && scheduled !== appt.targetLessons) return false;
            if (statusFilter === 'over' && scheduled <= appt.targetLessons) return false;

            if (q) {
                const clientName = appt.clientId ? (clientMap.get(appt.clientId)?.name || '') : '';
                const haystack = [
                    appt.title || '',
                    appt.location || '',
                    clientName,
                    ...(appt.tags || []),
                    ...(appt.roster || []),
                    ...(appt.textbooks || [])
                ].join(' ').toLowerCase();
                if (!haystack.includes(q)) return false;
            }

            return true;
        });
    }, [appointments, selectedFilters, locationFilter, clientFilter, clientMap, tagFilter, dayFilters, frequencyFilter, statusFilter, searchText, scheduledCounts]);

    const filteredIdSet = useMemo(
        () => new Set(filteredAppointments.map(a => a.id)),
        [filteredAppointments]
    );

    const subEntriesByDate = useMemo(() => {
        const map = new Map<string, { title: string; name: string }[]>();
        const list = hasActiveFilter ? filteredAppointments : appointments;
        list.forEach(appt => {
            const subDates = appt.substituteDates || [];
            subDates.forEach(dateStr => {
                if (effectiveHolidays[dateStr]) return;
                if (appt.excludedDates && appt.excludedDates.includes(dateStr)) return;
                const isScheduled =
                    Logic.isStandardLessonDay(appt, dateStr, effectiveHolidays, academicYearStart) ||
                    (appt.additionalDates && appt.additionalDates.includes(dateStr));
                if (!isScheduled) return;
                const existing = map.get(dateStr) || [];
                existing.push({
                    title: appt.title || t.new_lesson,
                    name: appt.substituteTeachers?.[dateStr] || ''
                });
                map.set(dateStr, existing);
            });
        });
        return map;
    }, [appointments, filteredAppointments, hasActiveFilter, effectiveHolidays, academicYearStart, t.new_lesson]);

    const sortAppointments = (list: Appointment[]) => {
        return [...list].sort((a, b) => {
            const schedA = scheduledCounts.get(a.id) ?? 0;
            const schedB = scheduledCounts.get(b.id) ?? 0;
            const pctA = a.targetLessons > 0 ? schedA / a.targetLessons : 1;
            const pctB = b.targetLessons > 0 ? schedB / b.targetLessons : 1;
            const shortA = a.targetLessons - schedA;
            const shortB = b.targetLessons - schedB;
            const dayA = a.daysOfWeek?.length ? Math.min(...a.daysOfWeek) : 7;
            const dayB = b.daysOfWeek?.length ? Math.min(...b.daysOfWeek) : 7;
            const timeA = a.startHour * 60 + a.startMinute;
            const timeB = b.startHour * 60 + b.startMinute;

            switch (sortBy) {
                case 'title_desc':
                    return (b.title || '').localeCompare(a.title || '');
                case 'client': {
                    const cA = a.clientId ? clientMap.get(a.clientId) : undefined;
                    const cB = b.clientId ? clientMap.get(b.clientId) : undefined;
                    const rankA = cA ? (cA.type === 'in_house' ? 0 : 1) : 2;
                    const rankB = cB ? (cB.type === 'in_house' ? 0 : 1) : 2;
                    if (rankA !== rankB) return rankA - rankB;
                    const nameCmp = (cA?.name || 'zzz').localeCompare(cB?.name || 'zzz');
                    return nameCmp !== 0 ? nameCmp : (a.title || '').localeCompare(b.title || '');
                }
                case 'location': {
                    const locCmp = (a.location || 'zzz').localeCompare(b.location || 'zzz');
                    return locCmp !== 0 ? locCmp : (a.title || '').localeCompare(b.title || '');
                }
                case 'tag': {
                    const tagA = (a.tags && a.tags.length > 0) ? [...a.tags].sort((x, y) => x.localeCompare(y))[0] : 'zzz';
                    const tagB = (b.tags && b.tags.length > 0) ? [...b.tags].sort((x, y) => x.localeCompare(y))[0] : 'zzz';
                    const tagCmp = tagA.localeCompare(tagB);
                    return tagCmp !== 0 ? tagCmp : (a.title || '').localeCompare(b.title || '');
                }
                case 'day_time':
                    if (dayA !== dayB) return dayA - dayB;
                    if (timeA !== timeB) return timeA - timeB;
                    return (a.title || '').localeCompare(b.title || '');
                case 'progress_asc':
                    return pctA !== pctB ? pctA - pctB : (a.title || '').localeCompare(b.title || '');
                case 'shortfall_desc':
                    return shortB !== shortA ? shortB - shortA : (a.title || '').localeCompare(b.title || '');
                case 'sched_desc':
                    return schedB !== schedA ? schedB - schedA : (a.title || '').localeCompare(b.title || '');
                case 'sched_asc':
                    return schedA !== schedB ? schedA - schedB : (a.title || '').localeCompare(b.title || '');
                case 'title_asc':
                default:
                    return (a.title || '').localeCompare(b.title || '');
            }
        });
    };

    const lessonStats = useMemo(() => {
        return sortAppointments(filteredAppointments).map(appt => {
            const scheduled = scheduledCounts.get(appt.id) ?? 0;
            const dayLabels = (appt.daysOfWeek || [])
                .map(d => (lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS)[d])
                .join('/');
            const clientObj = appt.clientId ? clientMap.get(appt.clientId) : undefined;
            return {
                id: appt.id,
                title: appt.title || t.new_lesson,
                location: appt.location || '',
                clientName: clientObj?.name || '',
                clientType: clientObj?.type,
                tags: appt.tags || [],
                scheduleLabel: `${dayLabels} ${Logic.formatScheduleTimeSummary(appt, lang)}`,
                scheduled,
                target: appt.targetLessons,
                met: scheduled >= appt.targetLessons,
                over: scheduled > appt.targetLessons,
                percent: appt.targetLessons > 0 ? Math.min(100, Math.round((scheduled / appt.targetLessons) * 100)) : 0,
                colorHex: Logic.getApptColor(appt).hex
            };
        });
    }, [filteredAppointments, scheduledCounts, sortBy, clientMap, lang, t.new_lesson]);

    const getDayInfo = (dateStr: string) => {
        const activeLessons = appointments.filter(a => {
            const isStandard = Logic.isStandardLessonDay(a, dateStr, effectiveHolidays, academicYearStart);
            const isAdded = a.additionalDates && a.additionalDates.includes(dateStr);
            return isStandard || isAdded;
        });

        const checkConflictInList = (list: Appointment[]) => {
            if (list.length <= 1) return false;
            const dow = Logic.parseLocalDate(dateStr).getDay();
            const sorted = [...list].sort((a, b) => {
                const ta = Logic.getEffectiveTime(a, dow, dateStr);
                const tb = Logic.getEffectiveTime(b, dow, dateStr);
                return (ta.startHour * 60 + ta.startMinute) - (tb.startHour * 60 + tb.startMinute);
            });
            for (let i = 0; i < sorted.length - 1; i++) {
                const isSubA = sorted[i].isSubstitute || (sorted[i].substituteDates && sorted[i].substituteDates.includes(dateStr));
                const isSubB = sorted[i + 1].isSubstitute || (sorted[i + 1].substituteDates && sorted[i + 1].substituteDates.includes(dateStr));
                if (isSubA || isSubB) continue;

                const ta = Logic.getEffectiveTime(sorted[i], dow, dateStr);
                const tb = Logic.getEffectiveTime(sorted[i + 1], dow, dateStr);
                const endA = ta.startHour * 60 + ta.startMinute + ta.durationMinutes;
                const startB = tb.startHour * 60 + tb.startMinute;
                if (startB < endA) return true;
            }
            return false;
        };

        const displayLessons = hasActiveFilter
            ? activeLessons.filter(a => filteredIdSet.has(a.id))
            : activeLessons;

        const hasConflict = checkConflictInList(displayLessons);

        return { activeLessons, displayLessons, hasConflict };
    };

    const getDayStyles = (dateStr: string, date: Date): {
        className: string;
        style?: React.CSSProperties;
        dotColor?: string;
        isConflict?: boolean;
        isSolidBg?: boolean;
    } => {
        const isHoliday = nationalHolidays[dateStr];
        const isPersonal = personalHolidays[dateStr];
        const dayEvents = eventsByDate.get(dateStr) || [];
        const blockingEvent = dayEvents.find(e => e.blocksLessons);

        if (blockingEvent) {
            const evStyle = Logic.getEventCategoryStyle(blockingEvent.category);
            return {
                className: `${evStyle.bg} text-white font-semibold cursor-pointer hover:opacity-90`,
                isSolidBg: true
            };
        }
        if (isPersonal) {
            return {
                className: 'bg-slate-800 text-white font-semibold cursor-pointer hover:bg-slate-700',
                isSolidBg: true
            };
        }
        if (isHoliday) {
            return {
                className: 'bg-rose-50 text-rose-700 border border-rose-200/80 font-semibold cursor-pointer hover:bg-rose-100/70',
                isSolidBg: true
            };
        }

        const m = date.getMonth();
        const d = date.getDate();
        const isSummer = Logic.isObon(m, d) || Logic.isSummerVacation(m, d);

        const { displayLessons, hasConflict } = getDayInfo(dateStr);

        if (conflictsOnly) {
            if (hasConflict) {
                return {
                    className: 'bg-rose-50 text-rose-700 font-bold cursor-pointer ring-1 ring-rose-300',
                    dotColor: '#E11D48',
                    isConflict: true
                };
            }
            if (isSummer) return { className: 'bg-orange-50/50 text-orange-400 cursor-pointer' };
            return { className: 'hover:bg-slate-100 cursor-pointer text-slate-300' };
        }

        const hasInfoEvent = dayEvents.length > 0;
        const clientBlackoutLabel = activeClientBlackoutMap[dateStr];

        if (hasConflict) {
            return {
                className: 'bg-rose-50/90 text-rose-700 font-bold cursor-pointer ring-1 ring-rose-300 hover:bg-rose-100/70',
                dotColor: '#E11D48',
                isConflict: true
            };
        }

        if (clientBlackoutLabel && displayLessons.length === 0) {
            return {
                className: 'bg-purple-50 text-purple-700 font-semibold cursor-pointer hover:bg-purple-100/70 border border-purple-200/60',
                isSolidBg: true
            };
        }

        if (hasInfoEvent && displayLessons.length === 0) {
            const evStyle = Logic.getEventCategoryStyle(dayEvents[0].category);
            return {
                className: `${evStyle.softBg} ${evStyle.text} font-semibold cursor-pointer border ${evStyle.border}`,
                isSolidBg: true
            };
        }

        if (displayLessons.length > 0) {
            const appt = displayLessons[0];
            const color = Logic.getApptColor(appt);
            return {
                className: `font-semibold cursor-pointer hover:bg-slate-100/90 ${clientBlackoutLabel ? 'bg-purple-50/60 ring-1 ring-purple-200 ring-inset' : (hasInfoEvent ? 'bg-amber-50/60 ring-1 ring-amber-200 ring-inset' : (isSummer ? 'bg-orange-50/40' : ''))}`,
                style: { color: color.hex },
                dotColor: color.hex
            };
        }

        if (isSummer) return { className: 'bg-orange-50/60 text-orange-700/80 hover:bg-orange-100/60 cursor-pointer' };

        return { className: 'hover:bg-slate-100 cursor-pointer text-slate-600' };
    };

    const toggleLessonStatus = (appt: Appointment, dateStr: string) => {
        const naturallyScheduled = Logic.isStandardLessonDay(appt, dateStr, effectiveHolidays, academicYearStart, true);

        if (naturallyScheduled) {
            const currentExclusions = appt.excludedDates || [];
            const newExclusions = currentExclusions.includes(dateStr)
                ? currentExclusions.filter(d => d !== dateStr)
                : [...currentExclusions, dateStr];
            onUpdateAppt({ ...appt, excludedDates: newExclusions });
        } else {
            const currentAdditions = appt.additionalDates || [];
            const newAdditions = currentAdditions.includes(dateStr)
                ? currentAdditions.filter(d => d !== dateStr)
                : [...currentAdditions, dateStr];
            onUpdateAppt({ ...appt, additionalDates: newAdditions });
        }
    };

    const toggleSubstitute = (appt: Appointment, dateStr: string) => {
        const currentSubs = appt.substituteDates || [];
        const removing = currentSubs.includes(dateStr);
        const newSubs = removing
            ? currentSubs.filter(d => d !== dateStr)
            : [...currentSubs, dateStr];
        const nextTeachers: Record<string, string> = { ...(appt.substituteTeachers || {}) };
        if (removing) {
            delete nextTeachers[dateStr];
        }
        onUpdateAppt({
            ...appt,
            substituteDates: newSubs,
            substituteTeachers: Object.keys(nextTeachers).length > 0 ? nextTeachers : undefined
        });
    };

    const handleSaveSubName = (appt: Appointment, dateStr: string) => {
        const trimmed = (subNameDrafts[appt.id] || '').trim();
        const nextSubs = Array.from(new Set([...(appt.substituteDates || []), dateStr])).sort();
        const nextTeachers: Record<string, string> = { ...(appt.substituteTeachers || {}) };
        if (trimmed) {
            nextTeachers[dateStr] = trimmed;
        } else {
            delete nextTeachers[dateStr];
        }
        onUpdateAppt({
            ...appt,
            substituteDates: nextSubs,
            substituteTeachers: Object.keys(nextTeachers).length > 0 ? nextTeachers : undefined
        });
    };

    const selectedDateObj = selectedDate ? Logic.parseLocalDate(selectedDate) : null;
    const selectedDayAppts = selectedDateObj
        ? appointments.filter(a => a.daysOfWeek && a.daysOfWeek.includes(selectedDateObj.getDay()))
        : [];

    const secondaryFilterCount =
        (clientFilter !== 'all' ? 1 : 0) +
        (tagFilter !== 'all' ? 1 : 0) +
        (frequencyFilter !== 'all' ? 1 : 0) +
        (statusFilter !== 'all' ? 1 : 0) +
        (selectedFilters.length > 0 ? 1 : 0) +
        (dayFilters.length > 0 ? 1 : 0) +
        (conflictsOnly ? 1 : 0);

    return (
        <div className="flex-1 min-h-0 p-3 sm:p-5 lg:p-6 bg-slate-50 overflow-y-auto">
            <div className="max-w-[1920px] mx-auto pb-16">
                {/* Header + Aligned Inline Legend */}
                <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center mb-4 gap-3">
                    <div>
                        <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">{t.acad_cal} {yearLabel}</h2>
                        <p className="hidden sm:block text-slate-500 text-xs mt-0.5">{t.manage_hint}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[11px] font-medium text-slate-600">
                        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-rose-100 border border-rose-300 rounded-sm"></span> {t.nat_holiday}</div>
                        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-slate-800 rounded-sm"></span> {t.pers_holiday}</div>
                        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-teal-600 rounded-sm"></span> {t.travel_legend}</div>
                        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-purple-600 rounded-sm"></span> {t.no_lesson_event_legend}</div>
                        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-amber-500 rounded-sm"></span> {t.special_event_legend}</div>
                        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-indigo-600 rounded-full"></span> {t.sub_dispatched_legend}</div>
                        <div className="flex items-center gap-1.5"><span className="w-2 h-2 bg-[#0081D5] rounded-full"></span> {t.lesson_day}</div>
                        <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-rose-500 rounded-sm"></span> {t.conflict}</div>
                    </div>
                </div>

                {/* Compact Single-Row Toolbar */}
                {appointments.length > 0 && (
                    <div className="bg-white border border-slate-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] px-3 py-2 mb-5 flex flex-wrap items-center gap-2.5">
                        {/* Search Input */}
                        <div className="relative flex-1 min-w-[180px] max-w-xs">
                            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchText}
                                onChange={(e) => setSearchText(e.target.value)}
                                placeholder={t.search_classes_short}
                                className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50/60 focus:bg-white focus:border-[#0081D5] focus:ring-2 focus:ring-[#0081D5]/20 outline-none text-slate-800 placeholder:text-slate-400"
                            />
                            {searchText && (
                                <button
                                    type="button"
                                    onClick={() => setSearchText('')}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                >
                                    <X size={12} />
                                </button>
                            )}
                        </div>

                        {/* Primary Filter: All Locations */}
                        <div className="relative flex items-center">
                            <MapPin size={13} className="absolute left-2.5 text-slate-400 pointer-events-none" />
                            <select
                                value={locationFilter}
                                onChange={(e) => setLocationFilter(e.target.value)}
                                aria-label={t.all_locations}
                                className={`pl-7 pr-3 py-1.5 text-xs font-medium border rounded-lg cursor-pointer outline-none focus:border-[#0081D5] ${locationFilter !== 'all' ? 'bg-[#0081D5]/5 border-[#0081D5]/40 text-[#0081D5]' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'}`}
                            >
                                <option value="all">{t.all_locations}</option>
                                {locationOptions.values.map(loc => (
                                    <option key={loc} value={loc}>{loc}</option>
                                ))}
                                {locationOptions.hasEmpty && (
                                    <option value="__none__">{t.no_location}</option>
                                )}
                            </select>
                        </div>

                        {/* Consolidated Filters (N) Popover */}
                        <div className="relative" ref={popoverRef}>
                            <button
                                type="button"
                                onClick={() => setIsFiltersPopoverOpen(v => !v)}
                                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                                    secondaryFilterCount > 0 || isFiltersPopoverOpen
                                        ? 'border-[#0081D5]/40 bg-[#0081D5]/5 text-[#0081D5]'
                                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                                }`}
                            >
                                <SlidersHorizontal size={13} />
                                <span>{lang === 'ja' ? 'フィルター' : 'Filters'}</span>
                                {secondaryFilterCount > 0 && (
                                    <span className="px-1.5 rounded-full bg-[#0081D5] text-white text-[10px] font-bold tabular-nums leading-4">
                                        {secondaryFilterCount}
                                    </span>
                                )}
                            </button>

                            {isFiltersPopoverOpen && (
                                <div className="absolute left-0 sm:left-auto sm:right-0 lg:left-0 mt-1.5 w-80 sm:w-[340px] bg-white rounded-xl shadow-xl border border-slate-200 p-4 z-30 space-y-3.5 text-xs">
                                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                                        <span className="font-semibold text-slate-900">{lang === 'ja' ? '詳細フィルター・並び替え' : 'Filters & Sort'}</span>
                                        {hasActiveFilter && (
                                            <button
                                                type="button"
                                                onClick={clearAllFilters}
                                                className="text-[11px] font-medium text-rose-600 hover:underline flex items-center gap-1"
                                            >
                                                <RotateCcw size={11} /> {t.clear_filters}
                                            </button>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-2 gap-2.5">
                                        {clients.length > 0 && (
                                            <div className="col-span-2">
                                                <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                                                    <Building2 size={11} className="text-slate-400" /> {t.client_all_filter}
                                                </label>
                                                <select
                                                    value={clientFilter}
                                                    onChange={(e) => setClientFilter(e.target.value)}
                                                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:border-[#0081D5]"
                                                >
                                                    <option value="all">{t.client_all_filter}</option>
                                                    {clients.map(c => (
                                                        <option key={c.id} value={c.id}>{c.name}</option>
                                                    ))}
                                                    <option value="__none__">{t.client_unassigned_label}</option>
                                                </select>
                                            </div>
                                        )}

                                        <div>
                                            <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                                                <Tag size={11} className="text-slate-400" /> {t.all_tags}
                                            </label>
                                            <select
                                                value={tagFilter}
                                                onChange={(e) => setTagFilter(e.target.value)}
                                                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:border-[#0081D5]"
                                            >
                                                <option value="all">{t.all_tags}</option>
                                                {tagOptions.values.map(tag => (
                                                    <option key={tag} value={tag}>{tag}</option>
                                                ))}
                                                {tagOptions.hasEmpty && (
                                                    <option value="__none__">{t.no_tag}</option>
                                                )}
                                            </select>
                                        </div>

                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">{t.all_frequencies}</label>
                                            <select
                                                value={frequencyFilter}
                                                onChange={(e) => setFrequencyFilter(e.target.value as FrequencyFilter)}
                                                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:border-[#0081D5]"
                                            >
                                                <option value="all">{t.all_frequencies}</option>
                                                <option value="Weekly">{t.freq_weekly}</option>
                                                <option value="1st_3rd">{t.freq_1_3}</option>
                                                <option value="2nd_4th">{t.freq_2_4}</option>
                                                <option value="Monthly">{t.freq_monthly}</option>
                                            </select>
                                        </div>

                                        <div>
                                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">{t.all_statuses}</label>
                                            <select
                                                value={statusFilter}
                                                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                                                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:border-[#0081D5]"
                                            >
                                                <option value="all">{t.all_statuses}</option>
                                                <option value="under">{t.status_under}</option>
                                                <option value="met">{t.status_met}</option>
                                                <option value="over">{t.status_over}</option>
                                            </select>
                                        </div>

                                        <div>
                                            <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                                                <ArrowUpDown size={11} className="text-slate-400" /> {t.sort_by}
                                            </label>
                                            <select
                                                value={sortBy}
                                                onChange={(e) => setSortBy(e.target.value as SortOption)}
                                                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:border-[#0081D5]"
                                            >
                                                <option value="title_asc">{t.sort_title_asc}</option>
                                                <option value="title_desc">{t.sort_title_desc}</option>
                                                <option value="client">{t.sort_client}</option>
                                                <option value="location">{t.sort_location}</option>
                                                <option value="tag">{t.sort_tag}</option>
                                                <option value="day_time">{t.sort_day_time}</option>
                                                <option value="progress_asc">{t.sort_progress_asc}</option>
                                                <option value="shortfall_desc">{t.sort_shortfall_desc}</option>
                                                <option value="sched_desc">{t.sort_sched_desc}</option>
                                                <option value="sched_asc">{t.sort_sched_asc}</option>
                                            </select>
                                        </div>
                                    </div>

                                    {/* Day of Week Pills */}
                                    <div>
                                        <div className="text-[11px] font-semibold text-slate-600 mb-1.5">{t.all_days}</div>
                                        <div className="flex flex-wrap gap-1">
                                            <button
                                                type="button"
                                                onClick={() => setDayFilters([])}
                                                className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${dayFilters.length === 0 ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                                            >
                                                {t.all_days}
                                            </button>
                                            {(lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS).map((dayName, idx) => {
                                                const active = dayFilters.includes(idx);
                                                return (
                                                    <button
                                                        key={idx}
                                                        type="button"
                                                        onClick={() => toggleDayFilter(idx)}
                                                        className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors ${active ? 'bg-[#0081D5] text-white border-[#0081D5]' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                                                    >
                                                        {dayName}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Specific Classes Multi-Select */}
                                    <div className="relative" ref={filterRef}>
                                        <button
                                            type="button"
                                            onClick={() => setIsFilterOpen(!isFilterOpen)}
                                            className={`w-full border ${selectedFilters.length > 0 || isFilterOpen ? 'border-[#0081D5]/40 bg-[#0081D5]/5 text-[#0081D5]' : 'border-slate-200 bg-white text-slate-700'} rounded-lg px-2.5 py-1.5 flex items-center justify-between hover:bg-slate-50 transition-colors text-xs font-medium`}
                                        >
                                            <span className="flex items-center gap-1.5">
                                                <Filter size={12} />
                                                {selectedFilters.length === 0 ? t.all_classes : `${selectedFilters.length} ${t.selected}`}
                                            </span>
                                            <ChevronDown size={13} />
                                        </button>
                                        {isFilterOpen && (
                                            <div className="mt-1.5 bg-white rounded-lg border border-slate-200 max-h-44 overflow-y-auto p-1.5 space-y-0.5">
                                                {sortAppointments(appointments).map(a => (
                                                    <div
                                                        key={a.id}
                                                        onClick={() => toggleFilter(a.id)}
                                                        className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-slate-50 cursor-pointer"
                                                    >
                                                        <div className={selectedFilters.includes(a.id) ? 'text-[#0081D5]' : 'text-slate-300'}>
                                                            {selectedFilters.includes(a.id) ? <CheckSquare size={14} /> : <Square size={14} />}
                                                        </div>
                                                        <span className="text-xs font-medium text-slate-700 truncate">{a.title || t.new_lesson}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Conflicts Only Toggle */}
                                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                                        <span className="font-medium text-slate-700 flex items-center gap-1.5">
                                            <AlertTriangle size={13} className="text-rose-500" /> {t.conflicts_only_label}
                                        </span>
                                        <button
                                            type="button"
                                            role="switch"
                                            aria-checked={conflictsOnly}
                                            onClick={() => setConflictsOnly(v => !v)}
                                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${conflictsOnly ? 'bg-rose-600' : 'bg-slate-200'}`}
                                        >
                                            <span className="inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform" style={{ transform: conflictsOnly ? 'translateX(18px)' : 'translateX(2px)' }} />
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Show Targets Toggle Switch */}
                        <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-slate-200">
                            <button
                                type="button"
                                role="switch"
                                aria-checked={showTargets}
                                onClick={() => setShowTargets(v => !v)}
                                className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors ${showTargets ? 'bg-[#0081D5]' : 'bg-slate-200'}`}
                            >
                                <span className="inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform" style={{ transform: showTargets ? 'translateX(18px)' : 'translateX(2px)' }} />
                            </button>
                            <span className="text-xs font-medium text-slate-700 cursor-pointer select-none whitespace-nowrap" onClick={() => setShowTargets(v => !v)}>
                                {lang === 'ja' ? '目標パネル表示' : 'Show Targets'}
                            </span>
                        </div>

                        {/* Active Count & Clear */}
                        <div className="ml-auto flex items-center gap-3 text-xs">
                            {hasActiveFilter && (
                                <button
                                    type="button"
                                    onClick={clearAllFilters}
                                    className="text-rose-600 hover:underline font-medium flex items-center gap-1"
                                >
                                    <RotateCcw size={11} /> {t.clear_btn}
                                </button>
                            )}
                            <span className="text-slate-500 font-medium tabular-nums whitespace-nowrap">
                                <strong className="text-slate-800">{filteredAppointments.length}</strong> {t.classes_count}
                            </span>
                        </div>
                    </div>
                )}

                {appointments.length === 0 && (
                    <div className="mb-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
                        <div>
                            <div className="font-semibold text-slate-900">{t.empty_year_title} {yearLabel}</div>
                            <p className="text-xs text-slate-500 mt-0.5">{t.empty_year_desc}</p>
                        </div>
                        <button
                            onClick={onOpenRollover}
                            className="px-4 py-2 bg-[#0081D5] text-white rounded-lg text-xs font-semibold hover:bg-[#0070ba] flex items-center gap-2 whitespace-nowrap shadow-sm"
                        >
                            <CalendarPlus size={15} />
                            {t.prepare_next_year}
                        </button>
                    </div>
                )}

                {activeClient && Object.keys(activeClientBlackoutMap).length > 0 && (
                    <div className="mb-4 px-3.5 py-2 rounded-lg bg-purple-50 border border-purple-200 flex flex-wrap items-center justify-between gap-2 text-xs text-purple-800">
                        <span className="inline-flex items-center gap-2 font-medium">
                            <span className="w-2.5 h-2.5 rounded-sm bg-purple-500 inline-block" />
                            {activeClient.name} — {t.client_blackout_legend}
                        </span>
                        <span className="font-semibold tabular-nums">
                            {Object.keys(activeClientBlackoutMap).length} {t.client_blackout_days_count}
                        </span>
                    </div>
                )}

                <div className="flex flex-col xl:flex-row gap-4 lg:gap-5 items-start">
                    {/* Calendar Grid */}
                    <div className={`flex-1 w-full grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 ${showTargets ? '2xl:grid-cols-4' : 'lg:grid-cols-4'} gap-3 sm:gap-4`}>
                        {months.map((monthDate) => {
                            const year = monthDate.getFullYear();
                            const month = monthDate.getMonth();
                            const daysInMonth = new Date(year, month + 1, 0).getDate();
                            const firstDay = new Date(year, month, 1).getDay();
                            const locale = lang === 'ja' ? 'ja-JP' : 'en-US';

                            return (
                                <div key={`${year}-${month}`} className="bg-white rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] border border-slate-200 p-3 sm:p-3.5">
                                    <h3 className="text-center font-semibold mb-2.5 text-xs sm:text-sm text-slate-900 pb-2 border-b border-slate-100">
                                        {monthDate.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
                                    </h3>
                                    <div className="grid grid-cols-7 gap-0.5 text-center mb-1.5">
                                        {(lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS).map(d => (
                                            <div key={d} className="text-[10px] text-slate-400 uppercase font-medium">
                                                {lang === 'ja' ? d : d.slice(0, 1)}
                                            </div>
                                        ))}
                                    </div>
                                    <div className="grid grid-cols-7 gap-1 text-xs">
                                        {Array.from({ length: firstDay }).map((_, i) => <div key={`empty-${i}`} />)}
                                        {Array.from({ length: daysInMonth }).map((_, i) => {
                                            const date = new Date(year, month, i + 1);
                                            const dateStr = Logic.formatDateStr(date);
                                            const styles = getDayStyles(dateStr, date);
                                            const dayEvents = eventsByDate.get(dateStr) || [];
                                            const hasInfoDot = dayEvents.some(e => !e.blocksLessons);
                                            const subEntries = subEntriesByDate.get(dateStr) || [];
                                            const hasSubDot = subEntries.length > 0;
                                            const dateBlackouts = (clientBlackoutsByDate.get(dateStr) || []).filter(b =>
                                                !activeClient || b.clientId === activeClient.id
                                            );
                                            const tooltipParts = [
                                                nationalHolidays[dateStr],
                                                personalHolidays[dateStr],
                                                ...dayEvents.map(e => e.title),
                                                ...dateBlackouts.map(b => `${b.clientName}: ${b.label}`),
                                                ...subEntries.map(s => s.name ? `${t.sub_with_name} ${s.name} (${s.title})` : `${t.sub_dispatched_legend} (${s.title})`)
                                            ].filter(Boolean);
                                            return (
                                                <div
                                                    key={i}
                                                    onClick={() => setSelectedDate(dateStr)}
                                                    className={`relative aspect-square flex flex-col items-center justify-center rounded-md transition-colors text-[11px] tabular-nums ${styles.className}`}
                                                    style={styles.style}
                                                    title={tooltipParts.length > 0 ? tooltipParts.join(' • ') : dateStr}
                                                >
                                                    <span className="leading-none">{i + 1}</span>
                                                    {styles.dotColor && (
                                                        <span
                                                            className="w-1 h-1 rounded-full mt-0.5 flex-shrink-0"
                                                            style={{ backgroundColor: styles.dotColor }}
                                                        />
                                                    )}
                                                    {hasSubDot && (
                                                        <span className="absolute top-0.5 left-0.5 w-1.5 h-1.5 rounded-full bg-indigo-600 ring-1 ring-white" />
                                                    )}
                                                    {hasInfoDot && styles.dotColor && (
                                                        <span className="absolute top-0.5 right-0.5 w-1 h-1 rounded-full bg-amber-500" />
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Collapsible Lesson Targets Sidebar */}
                    {showTargets && (
                        <div className="hidden lg:block w-full xl:w-80 flex-shrink-0 bg-white rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] border border-slate-200 overflow-hidden xl:sticky xl:top-4 order-first xl:order-last">
                            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Target size={15} className="text-[#0081D5]" />
                                    <span className="font-semibold text-sm text-slate-900">{t.lesson_targets}</span>
                                </div>
                                <span className="text-[11px] text-slate-500 font-medium tabular-nums">
                                    {lessonStats.length} {t.classes_count}
                                </span>
                            </div>
                            <div className="p-2.5 space-y-1.5 max-h-[340px] xl:max-h-[calc(100vh-220px)] overflow-y-auto">
                                {lessonStats.map(stat => {
                                    const isSpotlighted = selectedFilters.length === 1 && selectedFilters[0] === stat.id;
                                    return (
                                        <button
                                            key={stat.id}
                                            type="button"
                                            onClick={() => setSelectedFilters(prev =>
                                                prev.length === 1 && prev[0] === stat.id ? [] : [stat.id]
                                            )}
                                            className={`w-full text-left p-2.5 rounded-lg transition-all group border ${isSpotlighted ? 'bg-[#0081D5]/5 border-[#0081D5]/40 ring-1 ring-[#0081D5]/20' : 'border-slate-100 hover:border-slate-200 hover:bg-slate-50/70'}`}
                                        >
                                            <div className="flex justify-between items-center gap-2 mb-0.5">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: stat.colorHex }} />
                                                    <span className="text-xs font-semibold text-slate-900 truncate group-hover:text-[#0081D5] transition-colors" title={stat.title}>{stat.title}</span>
                                                </div>
                                                <span className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap tabular-nums ${stat.met ? 'text-emerald-600' : 'text-amber-700'}`}>
                                                    {stat.met && <CheckCircle2 size={12} />}
                                                    {stat.scheduled} / {stat.target}
                                                </span>
                                            </div>
                                            <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1.5 gap-2 pl-3.5">
                                                <span className="truncate">{stat.location || t.no_location}</span>
                                                <span className="whitespace-nowrap tabular-nums">{stat.scheduleLabel}</span>
                                            </div>
                                            {(stat.clientName || stat.tags.length > 0) && (
                                                <div className="flex flex-wrap gap-1 mb-1.5 pl-3.5">
                                                    {stat.clientName && (
                                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-medium">
                                                            <Building2 size={8} /> {stat.clientName}
                                                        </span>
                                                    )}
                                                    {stat.tags.slice(0, 3).map(tag => (
                                                        <span
                                                            key={tag}
                                                            className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-medium"
                                                        >
                                                            #{tag}
                                                        </span>
                                                    ))}
                                                    {stat.tags.length > 3 && (
                                                        <span className="text-[9px] text-slate-400 font-medium">
                                                            +{stat.tags.length - 3}
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-500 ${stat.met ? 'bg-emerald-500' : 'bg-amber-500'}`}
                                                    style={{ width: `${stat.percent}%` }}
                                                ></div>
                                            </div>
                                        </button>
                                    );
                                })}
                                {lessonStats.length === 0 && (
                                    <div className="p-6 text-center text-xs text-slate-400">{t.no_classes_filter}</div>
                                )}
                            </div>
                            <div className="px-3 py-2 bg-slate-50/70 border-t border-slate-100 text-[10px] text-center text-slate-400">
                                {t.updates_auto}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Date Management Modal */}
            {selectedDate && selectedDateObj && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 modal-enter">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
                        <div className="flex justify-between items-center mb-6">
                            <div>
                                <h2 className="text-xl font-bold text-[#374355]">
                                    {selectedDateObj.toLocaleDateString(lang === 'ja' ? 'ja-JP' : 'en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                                </h2>
                                <p className="text-sm text-[#8393A7]">
                                    {nationalHolidays[selectedDate] ? nationalHolidays[selectedDate] : t.manage_date}
                                </p>
                            </div>
                            <button onClick={() => setSelectedDate(null)}><X className="text-gray-400 hover:text-gray-600" /></button>
                        </div>

                        {/* Global Holiday Toggle */}
                        <div className="bg-[#EBEFF3] p-3.5 rounded-lg mb-4 space-y-2.5 border border-[#ADB9C9]">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${personalHolidays[selectedDate] ? 'bg-[#374355] text-white' : 'bg-[#C9D3DF] text-white'}`}>
                                        <Calendar size={18} />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="font-bold text-sm text-[#374355]">{t.pers_holiday}</div>
                                        <div className="text-[11px] text-[#8393A7]">{t.cancels_all}</div>
                                    </div>
                                </div>
                                <button
                                    onClick={() => onToggleHoliday(selectedDate)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${personalHolidays[selectedDate] ? 'bg-[#D1335B]/10 text-[#D1335B]' : 'bg-white border text-[#53657D] hover:bg-[#EBEFF3]'}`}
                                >
                                    {personalHolidays[selectedDate] ? t.remove_hol : t.set_hol}
                                </button>
                            </div>
                            {personalHolidays[selectedDate] && onEditHolidayLabel && (
                                <div className="flex gap-1.5">
                                    <input
                                        type="text"
                                        value={holidayLabelDraft}
                                        onChange={e => setHolidayLabelDraft(e.target.value)}
                                        placeholder={t.holiday_label_placeholder}
                                        className="flex-1 px-2.5 py-1.5 text-xs border border-[#ADB9C9] rounded-lg bg-white text-[#374355] outline-none focus:ring-2 focus:ring-[#0081D5]"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => onEditHolidayLabel(selectedDate, holidayLabelDraft.trim() || 'Personal Holiday')}
                                        className="px-3 py-1.5 text-xs font-bold bg-[#374355] text-white rounded-lg hover:bg-[#53657D] whitespace-nowrap"
                                    >
                                        {t.save_label}
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Client Blackouts active on this date */}
                        {(() => {
                            const activeDateBlackouts = (clientBlackoutsByDate.get(selectedDate) || []).filter(b =>
                                !activeClient || b.clientId === activeClient.id
                            );
                            if (activeDateBlackouts.length === 0) return null;
                            return (
                                <div className="mb-4 p-3 rounded-lg bg-[#5E35B1]/10 border border-[#5E35B1]/25 space-y-1">
                                    <div className="text-[11px] font-bold text-[#5E35B1] flex items-center gap-1.5">
                                        <Building2 size={13} /> {t.client_blackout_legend}
                                    </div>
                                    {activeDateBlackouts.map(b => (
                                        <div key={b.clientId} className="text-xs text-[#374355] pl-5">
                                            <strong className="text-[#5E35B1]">{b.clientName}</strong>: {b.label}
                                        </div>
                                    ))}
                                </div>
                            );
                        })()}

                        {/* Events on this date + Quick Add Event / Range */}
                        <div className="mb-4 space-y-2">
                            {(eventsByDate.get(selectedDate) || []).map(ev => {
                                const st = Logic.getEventCategoryStyle(ev.category);
                                const IconComp = ev.category === 'travel' ? Plane : (ev.category === 'event' ? Sparkles : CalendarOff);
                                return (
                                    <div key={ev.id} className={`p-2.5 rounded-lg border flex items-start justify-between gap-2 ${st.softBg} ${st.border}`}>
                                        <div className="flex items-start gap-2 min-w-0">
                                            <IconComp size={15} className={`mt-0.5 flex-shrink-0 ${st.text}`} />
                                            <div className="min-w-0">
                                                <div className={`text-xs font-bold ${st.text} truncate`}>{ev.title}</div>
                                                <div className="text-[10px] text-[#53657D]">
                                                    {ev.startDate === ev.endDate ? ev.startDate : `${ev.startDate} → ${ev.endDate}`}
                                                    {' • '}
                                                    {ev.blocksLessons ? t.event_blocks_badge : t.event_info_badge}
                                                </div>
                                                {ev.notes && <div className="text-[10px] text-[#53657D] mt-0.5">{ev.notes}</div>}
                                            </div>
                                        </div>
                                        {onDeleteEvent && (
                                            <button
                                                type="button"
                                                onClick={() => onDeleteEvent(ev.id)}
                                                title={t.delete}
                                                className="p-1 text-[#D1335B] hover:bg-[#D1335B]/10 rounded"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        )}
                                    </div>
                                );
                            })}

                            {onUpsertEvent && !showQuickEventForm && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setQuickEventEndDate(selectedDate);
                                        setShowQuickEventForm(true);
                                    }}
                                    className="w-full py-2 px-3 rounded-lg border border-dashed border-[#0081D5]/50 text-xs font-bold text-[#0081D5] hover:bg-[#0081D5]/5 flex items-center justify-center gap-1.5"
                                >
                                    <PlusCircle size={14} /> {t.add_event_here}
                                </button>
                            )}

                            {onUpsertEvent && showQuickEventForm && (
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        if (!quickEventTitle.trim()) return;
                                        onUpsertEvent(Logic.sanitizeCalendarEvent({
                                            id: Math.random().toString(36).slice(2, 11),
                                            title: quickEventTitle.trim(),
                                            startDate: selectedDate,
                                            endDate: quickEventEndDate && quickEventEndDate >= selectedDate ? quickEventEndDate : selectedDate,
                                            category: quickEventCategory,
                                            blocksLessons: quickEventBlocks,
                                            notes: quickEventNotes.trim()
                                        }));
                                        setQuickEventTitle('');
                                        setQuickEventNotes('');
                                        setShowQuickEventForm(false);
                                    }}
                                    className="p-3 rounded-lg border border-[#ADB9C9] bg-[#F8FAFC] space-y-2.5"
                                >
                                    <input
                                        type="text"
                                        required
                                        value={quickEventTitle}
                                        onChange={e => setQuickEventTitle(e.target.value)}
                                        placeholder={t.event_title_placeholder}
                                        className="w-full px-2.5 py-1.5 text-xs border border-[#ADB9C9] rounded-lg bg-white text-[#374355] outline-none focus:ring-2 focus:ring-[#0081D5]"
                                        autoFocus
                                    />
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="text-[10px] font-bold text-[#8393A7] block mb-0.5">{t.end_date}</label>
                                            <MiniCalendarDatePicker
                                                mode="single"
                                                value={quickEventEndDate || selectedDate}
                                                minDate={selectedDate}
                                                maxDate={`${academicYearStart + 1}-03-31`}
                                                academicYearStart={academicYearStart}
                                                lang={lang}
                                                compact
                                                onChange={(dateStr) => setQuickEventEndDate(dateStr)}
                                                className="w-full"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-[#8393A7] block mb-0.5">{t.event_category_label}</label>
                                            <select
                                                value={quickEventCategory}
                                                onChange={e => {
                                                    const cat = e.target.value as CalendarEventCategory;
                                                    setQuickEventCategory(cat);
                                                    setQuickEventBlocks(cat !== 'event');
                                                }}
                                                className="w-full px-2 py-1 text-xs border border-[#ADB9C9] rounded-lg bg-white text-[#374355] font-bold"
                                            >
                                                <option value="travel">{t.cat_travel}</option>
                                                <option value="no_lesson">{t.cat_no_lesson}</option>
                                                <option value="event">{t.cat_event}</option>
                                            </select>
                                        </div>
                                    </div>
                                    <label className="flex items-center gap-2 text-[11px] font-medium text-[#374355] cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={quickEventBlocks}
                                            onChange={e => setQuickEventBlocks(e.target.checked)}
                                            className="rounded border-[#ADB9C9] text-[#0081D5]"
                                        />
                                        {t.event_blocks_lessons}
                                    </label>
                                    <input
                                        type="text"
                                        value={quickEventNotes}
                                        onChange={e => setQuickEventNotes(e.target.value)}
                                        placeholder={t.event_notes_placeholder}
                                        className="w-full px-2.5 py-1 text-xs border border-[#ADB9C9] rounded-lg bg-white text-[#374355]"
                                    />
                                    <div className="flex justify-end gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => setShowQuickEventForm(false)}
                                            className="px-3 py-1 text-xs font-bold text-[#53657D] bg-white border border-[#ADB9C9] rounded-lg"
                                        >
                                            {t.cancel_btn}
                                        </button>
                                        <button
                                            type="submit"
                                            className="px-3 py-1 text-xs font-bold text-white bg-[#0081D5] rounded-lg hover:bg-[#0081D5]/90"
                                        >
                                            {t.save}
                                        </button>
                                    </div>
                                </form>
                            )}
                        </div>

                        {/* Lesson List with Conflict Resolution */}
                        {!effectiveHolidays[selectedDate] && (
                            <div>
                                <h3 className="font-bold text-[#8393A7] mb-3 text-sm uppercase tracking-wide">{t.sched_lessons}</h3>
                                <div className="space-y-3">
                                    {selectedDayAppts.map(appt => {
                                        const naturallyScheduled = Logic.isStandardLessonDay(appt, selectedDate, effectiveHolidays, academicYearStart, true);
                                        const isExcluded = appt.excludedDates && appt.excludedDates.includes(selectedDate);
                                        const isAdded = appt.additionalDates && appt.additionalDates.includes(selectedDate);

                                        const isScheduled = (naturallyScheduled && !isExcluded) || isAdded;
                                        const isSub = appt.substituteDates && appt.substituteDates.includes(selectedDate);

                                        const activeOthers = appointments.filter(other => {
                                            if (other.id === appt.id) return false;
                                            const otherNat = Logic.isStandardLessonDay(other, selectedDate, effectiveHolidays, academicYearStart, true);
                                            const otherExc = other.excludedDates && other.excludedDates.includes(selectedDate);
                                            const otherAdd = other.additionalDates && other.additionalDates.includes(selectedDate);
                                            const otherScheduled = (otherNat && !otherExc) || otherAdd;
                                            const otherSub = other.substituteDates && other.substituteDates.includes(selectedDate);
                                            return otherScheduled && !otherSub;
                                        });

                                        const selectedDow = selectedDateObj.getDay();
                                        const myEff = Logic.getEffectiveTime(appt, selectedDow, selectedDate);
                                        const isCustomTime = Logic.hasCustomDateTime(appt, selectedDate);
                                        const myStart = myEff.startHour * 60 + myEff.startMinute;
                                        const myEnd = myStart + myEff.durationMinutes;

                                        const isClashing = isScheduled && !isSub && activeOthers.some(other => {
                                            const oEff = Logic.getEffectiveTime(other, selectedDow, selectedDate);
                                            const otherStart = oEff.startHour * 60 + oEff.startMinute;
                                            const otherEnd = otherStart + oEff.durationMinutes;
                                            return myStart < otherEnd && myEnd > otherStart;
                                        });

                                        const color = Logic.getApptColor(appt);

                                        return (
                                            <div key={appt.id} className={`p-3 rounded-lg border flex flex-col gap-2 ${isClashing ? 'bg-[#D1335B]/5 border-[#D1335B]/30' : 'bg-white border-[#ADB9C9]'}`}>
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-3 overflow-hidden">
                                                        <div
                                                            className={`w-2 h-10 rounded ${isScheduled ? (isClashing ? 'bg-[#D1335B]' : (isSub ? 'bg-[#8393A7] bg-striped' : '')) : 'bg-[#EBEFF3]'}`}
                                                            style={isScheduled && !isClashing && !isSub ? { backgroundColor: color.hex } : {}}
                                                        ></div>
                                                        <div>
                                                            <div className={`font-bold text-sm truncate ${!isScheduled ? 'text-[#C9D3DF] line-through' : 'text-[#374355]'}`}>{appt.title}</div>
                                                            <div className="text-xs text-[#8393A7] flex items-center flex-wrap gap-2">
                                                                <span>{Logic.formatTime(myEff.startHour, myEff.startMinute)}</span>
                                                                {isCustomTime && (
                                                                    <span className="text-[#92400E] font-bold bg-[#FF9947]/20 px-1.5 rounded inline-flex items-center gap-0.5 text-[10px]">
                                                                        <Clock size={10} /> {lang === 'ja' ? '時間変更' : 'Custom time'}
                                                                    </span>
                                                                )}
                                                                {isSub && (
                                                                    <span className="text-[#53657D] font-bold bg-[#EBEFF3] px-1 rounded">
                                                                        {appt.substituteTeachers?.[selectedDate] ? `${t.sub_with_name} ${appt.substituteTeachers[selectedDate]}` : t.sub}
                                                                    </span>
                                                                )}
                                                                {isAdded && <span className="text-[#03BD5B] font-bold bg-[#03BD5B]/10 px-1 rounded flex items-center gap-1"><PlusCircle size={10} /> Manual</span>}
                                                                {!isScheduled && appt.clientId && (() => {
                                                                    const b = (clientBlackoutsByDate.get(selectedDate) || []).find(item => item.clientId === appt.clientId);
                                                                    return b ? (
                                                                        <span className="text-[#5E35B1] font-bold bg-[#5E35B1]/10 px-1.5 rounded">
                                                                            {b.label}
                                                                        </span>
                                                                    ) : null;
                                                                })()}
                                                                {isClashing && <span className="text-[#D1335B] font-bold flex items-center gap-1"><AlertTriangle size={10} /> {t.conflict}</span>}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="flex gap-1.5 flex-shrink-0">
                                                        {isScheduled && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setRescheduleApptId(prev => prev === appt.id ? null : appt.id)}
                                                                    title={lang === 'ja' ? 'この回の日付・時間を変更' : 'Reschedule date or time'}
                                                                    className={`p-2 rounded transition-colors ${rescheduleApptId === appt.id ? 'bg-[#0081D5] text-white' : 'bg-[#0081D5]/10 text-[#0081D5] hover:bg-[#0081D5]/20'}`}
                                                                >
                                                                    <ArrowRightLeft size={15} />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setSubTarget({ appt, dateStr: selectedDate })}
                                                                    title={t.sub_send_btn}
                                                                    className="p-2 rounded transition-colors bg-[#EBEFF3] text-[#53657D] hover:bg-[#C9D3DF]"
                                                                >
                                                                    <Send size={15} />
                                                                </button>
                                                                <button
                                                                    onClick={() => toggleSubstitute(appt, selectedDate)}
                                                                    title={t.toggle_sub_date}
                                                                    className={`p-2 rounded transition-colors ${isSub ? 'bg-[#374355] text-white' : 'bg-[#EBEFF3] text-[#53657D] hover:bg-[#C9D3DF]'}`}
                                                                >
                                                                    <UserCheck size={16} />
                                                                </button>
                                                            </>
                                                        )}
                                                        <button
                                                            onClick={() => toggleLessonStatus(appt, selectedDate)}
                                                            className={`text-xs font-bold px-3 py-1.5 rounded-md transition-colors ${isScheduled
                                                                ? 'bg-[#D1335B]/10 text-[#D1335B] hover:bg-[#D1335B]/20'
                                                                : 'bg-[#03BD5B]/10 text-[#03BD5B] hover:bg-[#03BD5B]/20'
                                                                }`}
                                                        >
                                                            {isScheduled ? t.cancel_act : (naturallyScheduled ? t.restore_act : t.force_add)}
                                                        </button>
                                                    </div>
                                                </div>
                                                {isScheduled && rescheduleApptId === appt.id && (
                                                    <div className="pt-1">
                                                        <RescheduleDatePanel
                                                            appt={appt}
                                                            fromDateStr={selectedDate}
                                                            allAppointments={appointments}
                                                            personalHolidays={effectiveHolidays}
                                                            academicYearStart={academicYearStart}
                                                            lang={lang}
                                                            onConfirm={(toDateStr, timeOverride) => {
                                                                onUpdateAppt(Logic.moveLessonDate(appt, selectedDate, toDateStr, effectiveHolidays, academicYearStart, timeOverride));
                                                                setRescheduleApptId(null);
                                                            }}
                                                            onCancel={() => setRescheduleApptId(null)}
                                                        />
                                                    </div>
                                                )}
                                                {isScheduled && isSub && (
                                                    <form
                                                        onSubmit={(e) => {
                                                            e.preventDefault();
                                                            handleSaveSubName(appt, selectedDate);
                                                        }}
                                                        className="flex items-center gap-1.5 pt-1.5 border-t border-[#EBEFF3]"
                                                    >
                                                        <span className="w-2 h-2 rounded-full bg-[#4F46E5] flex-shrink-0" />
                                                        <input
                                                            type="text"
                                                            value={subNameDrafts[appt.id] ?? ''}
                                                            onChange={(e) => setSubNameDrafts(prev => ({ ...prev, [appt.id]: e.target.value }))}
                                                            placeholder={t.sub_name_placeholder}
                                                            aria-label={t.sub_name_label}
                                                            className="flex-1 min-w-0 px-2.5 py-1 text-xs border border-[#ADB9C9] rounded-md bg-white text-[#374355] focus:ring-2 focus:ring-[#4F46E5] outline-none"
                                                        />
                                                        <button
                                                            type="submit"
                                                            className="px-2.5 py-1 text-[11px] font-bold bg-[#4F46E5] hover:bg-[#4338CA] text-white rounded-md transition-colors whitespace-nowrap"
                                                        >
                                                            {t.save}
                                                        </button>
                                                    </form>
                                                )}
                                                {isClashing && (
                                                    <div className="text-[10px] text-[#D1335B] font-bold bg-[#D1335B]/10 p-1 rounded text-center">
                                                        {t.conflict_det}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}

                                    {selectedDayAppts.length === 0 && (
                                        <div className="text-center text-[#8393A7] text-sm py-4">{t.no_lessons}</div>
                                    )}
                                </div>
                            </div>
                        )}

                        {effectiveHolidays[selectedDate] && (
                            <div className="text-center p-5 text-[#53657D] bg-[#EBEFF3] rounded-lg border-2 border-dashed border-[#ADB9C9] text-sm font-medium">
                                {effectiveHolidays[selectedDate]} — {t.hol_active}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {subTarget && (
                <SubstituteModal
                    appt={subTarget.appt}
                    dateStr={subTarget.dateStr}
                    onSave={(updated) => onUpdateAppt(updated)}
                    onClose={() => setSubTarget(null)}
                    lang={lang}
                />
            )}
        </div>
    );
};