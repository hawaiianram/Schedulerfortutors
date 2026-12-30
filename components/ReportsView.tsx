import React, { useEffect, useMemo, useState } from 'react';
import { Appointment, PersonalHolidays, CalendarEvent, CalendarEventCategory, ClientProfile, Language } from '../types';
import { Logic } from '../utils/helpers';
import { CONSTANTS } from '../constants';
import { ClientManager } from './ClientManager';
import {
    Users,
    Calendar,
    Printer,
    Smartphone,
    FileText,
    Check,
    Download,
    Search,
    ChevronUp,
    ChevronDown,
    ChevronRight,
    User,
    BookOpen,
    Plus,
    Pencil,
    Copy,
    Trash2,
    X,
    CalendarOff,
    Book,
    AlertCircle,
    Flag,
    Lock,
    Wand2,
    Tag,
    Plane,
    Sparkles,
    Building2
} from 'lucide-react';

interface Props {
    appointments: Appointment[];
    personalHolidays: PersonalHolidays;
    events?: CalendarEvent[];
    academicYearStart: number;
    messageTemplate: string;
    onAddClass: () => void;
    onEditClass: (appt: Appointment) => void;
    onDuplicateClass: (appt: Appointment) => void;
    onDelete: (id: string) => void;
    onBulkDelete: (ids: string[]) => void;
    onUpsertHolidays: (entries: Record<string, string>) => void;
    onEditHoliday: (oldDate: string, newDate: string, label: string) => void;
    onDeleteHolidays: (dates: string[]) => void;
    onUpsertEvent?: (event: CalendarEvent) => void;
    onDeleteEvent?: (id: string) => void;
    clients?: ClientProfile[];
    onUpsertClient?: (client: ClientProfile, assignedClassIds: string[]) => void;
    onDeleteClient?: (clientId: string) => void;
    onShowToast?: (msg: string, type?: 'success' | 'error') => void;
    onPrintGroup: (appts: Appointment[]) => void;
    onOpenWizard?: () => void;
    lang: Language;
}

type TabState = 'classes' | 'clients' | 'holidays';
type SortKey = 'title' | 'studentCount' | 'targetLessons' | 'scheduled' | 'tags';

const COMMON_HOLIDAY_LABELS = ['Personal Holiday', 'Clerical Holiday', 'Winter Vacation', 'Spring Vacation', 'Obon', 'School Event'];

export const ReportsView: React.FC<Props> = ({
    appointments,
    personalHolidays,
    events = [],
    academicYearStart,
    messageTemplate,
    onAddClass,
    onEditClass,
    onDuplicateClass,
    onDelete,
    onBulkDelete,
    onUpsertHolidays,
    onEditHoliday,
    onDeleteHolidays,
    onUpsertEvent,
    onDeleteEvent,
    clients = [],
    onUpsertClient,
    onDeleteClient,
    onShowToast,
    onPrintGroup,
    onOpenWizard,
    lang
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const [activeTab, setActiveTab] = useState<TabState>('classes');

    // Classes state
    const [lineCopied, setLineCopied] = useState<string | null>(null);
    const [globalLineCopied, setGlobalLineCopied] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [filterText, setFilterText] = useState('');
    const [filterDay, setFilterDay] = useState<number | 'all'>('all');
    const [filterTag, setFilterTag] = useState<string>('all');
    const [filterClient, setFilterClient] = useState<string>('all');
    const [sortConfig, setSortConfig] = useState<{ key: SortKey; direction: 'asc' | 'desc' } | null>(null);
    const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

    // Holidays state
    const yearMinDate = `${academicYearStart}-04-01`;
    const yearMaxDate = `${academicYearStart + 1}-03-31`;
    const [holidayStartDate, setHolidayStartDate] = useState(yearMinDate);
    const [holidayEndDate, setHolidayEndDate] = useState('');
    const [holidayLabel, setHolidayLabel] = useState('Personal Holiday');
    const [holidayFormError, setHolidayFormError] = useState<string | null>(null);
    const [holidaySearch, setHolidaySearch] = useState('');
    const [holidayTypeFilter, setHolidayTypeFilter] = useState<'all' | 'personal' | 'national'>('all');
    const [selectedHolidays, setSelectedHolidays] = useState<Set<string>>(new Set());
    const [editingHolidayDate, setEditingHolidayDate] = useState<string | null>(null);
    const [editHolidayNewDate, setEditHolidayNewDate] = useState('');
    const [editHolidayLabel, setEditHolidayLabel] = useState('');
    const [editHolidayError, setEditHolidayError] = useState<string | null>(null);

    // Events state
    const [editingEventId, setEditingEventId] = useState<string | null>(null);
    const [eventTitle, setEventTitle] = useState('');
    const [eventStartDate, setEventStartDate] = useState(yearMinDate);
    const [eventEndDate, setEventEndDate] = useState(yearMinDate);
    const [eventCategory, setEventCategory] = useState<CalendarEventCategory>('travel');
    const [eventBlocksLessons, setEventBlocksLessons] = useState(true);
    const [eventNotes, setEventNotes] = useState('');
    const [eventFormError, setEventFormError] = useState<string | null>(null);

    const yearLabel = Logic.formatAcademicYear(academicYearStart);

    // Reset transient selection/forms when active academic year changes
    useEffect(() => {
        setSelectedIds(new Set());
        setFilterTag('all');
        setFilterClient('all');
        setConfirmDeleteId(null);
        setConfirmBulkDelete(false);
        setExpandedRowId(null);
        setSelectedHolidays(new Set());
        setEditingHolidayDate(null);
        setHolidayStartDate(`${academicYearStart}-04-01`);
        setHolidayEndDate('');
        setHolidayFormError(null);
        setEditHolidayError(null);
        setEditingEventId(null);
        setEventTitle('');
        setEventStartDate(`${academicYearStart}-04-01`);
        setEventEndDate(`${academicYearStart}-04-01`);
        setEventNotes('');
        setEventFormError(null);
    }, [academicYearStart]);

    const sortedEvents = useMemo(() => {
        return [...events].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title));
    }, [events]);

    const resetEventForm = () => {
        setEditingEventId(null);
        setEventTitle('');
        setEventStartDate(yearMinDate);
        setEventEndDate(yearMinDate);
        setEventCategory('travel');
        setEventBlocksLessons(true);
        setEventNotes('');
        setEventFormError(null);
    };

    const handleEventSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!onUpsertEvent) return;
        const cleanTitle = eventTitle.trim();
        if (!cleanTitle) {
            setEventFormError(t.event_title_label);
            return;
        }
        if (!eventStartDate) {
            setEventFormError(t.start_date);
            return;
        }
        const safeEnd = eventEndDate && eventEndDate >= eventStartDate ? eventEndDate : eventStartDate;
        onUpsertEvent(Logic.sanitizeCalendarEvent({
            id: editingEventId || Math.random().toString(36).slice(2, 11),
            title: cleanTitle,
            startDate: eventStartDate,
            endDate: safeEnd,
            category: eventCategory,
            blocksLessons: eventBlocksLessons,
            notes: eventNotes.trim()
        }));
        resetEventForm();
    };

    const startEditEvent = (ev: CalendarEvent) => {
        setEditingEventId(ev.id);
        setEventTitle(ev.title);
        setEventStartDate(ev.startDate);
        setEventEndDate(ev.endDate);
        setEventCategory(ev.category);
        setEventBlocksLessons(ev.blocksLessons);
        setEventNotes(ev.notes || '');
        setEventFormError(null);
    };

    const applyEventPreset = (preset: 'halloween' | 'homestay' | 'golden_week') => {
        setEditingEventId(null);
        setEventFormError(null);
        if (preset === 'halloween') {
            const oct31 = `${academicYearStart}-10-31`;
            setEventTitle('Halloween');
            setEventStartDate(oct31);
            setEventEndDate(oct31);
            setEventCategory('event');
            setEventBlocksLessons(false);
            setEventNotes('');
        } else if (preset === 'homestay') {
            setEventTitle('Homestay Program (Abroad)');
            setEventStartDate(`${academicYearStart}-07-20`);
            setEventEndDate(`${academicYearStart}-08-05`);
            setEventCategory('travel');
            setEventBlocksLessons(true);
            setEventNotes('Out of country');
        } else {
            setEventTitle('Golden Week Break');
            setEventStartDate(`${academicYearStart}-04-29`);
            setEventEndDate(`${academicYearStart}-05-06`);
            setEventCategory('no_lesson');
            setEventBlocksLessons(true);
            setEventNotes('');
        }
    };

    const nationalHolidays = useMemo(
        () => Logic.getAcademicYearHolidays(academicYearStart),
        [academicYearStart]
    );

    const nationalHolidayCount = Object.keys(nationalHolidays).length;
    const effectiveHolidays = useMemo(
        () => Logic.getEffectiveHolidays(personalHolidays, events),
        [personalHolidays, events]
    );

    const clientMap = useMemo(() => {
        const map = new Map<string, ClientProfile>();
        clients.forEach(c => map.set(c.id, c));
        return map;
    }, [clients]);

    const personalHolidayCount = Object.keys(personalHolidays).length;

    const unifiedHolidayList = useMemo(() => {
        const lower = holidaySearch.trim().toLowerCase();
        const combined: Array<{
            key: string;
            dateStr: string;
            label: string;
            date: Date;
            type: 'personal' | 'national';
            alsoNational: string | null;
        }> = [];

        Object.entries(nationalHolidays).forEach(([dateStr, name]) => {
            combined.push({
                key: `nat-${dateStr}`,
                dateStr,
                label: name,
                date: Logic.parseLocalDate(dateStr),
                type: 'national',
                alsoNational: null
            });
        });

        Object.entries(personalHolidays).forEach(([dateStr, label]) => {
            combined.push({
                key: `pers-${dateStr}`,
                dateStr,
                label,
                date: Logic.parseLocalDate(dateStr),
                type: 'personal',
                alsoNational: nationalHolidays[dateStr] || null
            });
        });

        combined.sort((a, b) => {
            const cmp = a.dateStr.localeCompare(b.dateStr);
            if (cmp !== 0) return cmp;
            return a.type === 'national' ? -1 : 1;
        });

        return combined.filter(item => {
            if (holidayTypeFilter !== 'all' && item.type !== holidayTypeFilter) return false;
            if (!lower) return true;
            return (
                item.dateStr.includes(lower) ||
                item.label.toLowerCase().includes(lower) ||
                item.type.includes(lower)
            );
        });
    }, [personalHolidays, nationalHolidays, holidaySearch, holidayTypeFilter]);

    const visiblePersonalKeys = useMemo(
        () => unifiedHolidayList.filter(item => item.type === 'personal').map(item => item.dateStr),
        [unifiedHolidayList]
    );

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

    const data = useMemo(() => {
        let processed = appointments.map(appt => {
            const lessons = Logic.getAnnualLessonDates(appt, effectiveHolidays, academicYearStart);
            const scheduled = lessons.length;
            const studentCount = appt.roster ? appt.roster.length : 0;
            const firstTag = appt.tags && appt.tags.length > 0
                ? [...appt.tags].sort((a, b) => a.localeCompare(b))[0]
                : '';

            return {
                ...appt,
                scheduled,
                studentCount,
                firstTag
            };
        });

        if (filterDay !== 'all') {
            processed = processed.filter(item => item.daysOfWeek && item.daysOfWeek.includes(filterDay));
        }

        if (filterTag === '__none__') {
            processed = processed.filter(item => !item.tags || item.tags.length === 0);
        } else if (filterTag !== 'all') {
            const target = filterTag.toLowerCase();
            processed = processed.filter(item =>
                (item.tags || []).some(tag => tag.trim().toLowerCase() === target)
            );
        }

        if (filterClient === '__none__') {
            processed = processed.filter(item => !item.clientId || !clientMap.has(item.clientId));
        } else if (filterClient !== 'all') {
            processed = processed.filter(item => item.clientId === filterClient);
        }

        if (filterText) {
            const lower = filterText.toLowerCase();
            processed = processed.filter(item =>
                item.title.toLowerCase().includes(lower) ||
                (item.location && item.location.toLowerCase().includes(lower)) ||
                (item.tags && item.tags.some(tag => tag.toLowerCase().includes(lower))) ||
                (item.clientId && clientMap.get(item.clientId)?.name.toLowerCase().includes(lower))
            );
        }

        if (sortConfig) {
            processed.sort((a, b) => {
                if (sortConfig.key === 'tags') {
                    const tagA = a.firstTag || 'zzz';
                    const tagB = b.firstTag || 'zzz';
                    const cmp = sortConfig.direction === 'asc'
                        ? tagA.localeCompare(tagB)
                        : tagB.localeCompare(tagA);
                    return cmp !== 0 ? cmp : (a.title || '').localeCompare(b.title || '');
                }

                const aVal = a[sortConfig.key];
                const bVal = b[sortConfig.key];

                if (typeof aVal === 'string' && typeof bVal === 'string') {
                    return sortConfig.direction === 'asc'
                        ? aVal.localeCompare(bVal)
                        : bVal.localeCompare(aVal);
                }

                if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
                if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
                return 0;
            });
        }

        return processed;
    }, [appointments, effectiveHolidays, academicYearStart, filterText, filterDay, filterTag, filterClient, clientMap, sortConfig]);

    const totals = useMemo(() => {
        return {
            classes: data.length,
            students: data.reduce((sum, d) => sum + d.studentCount, 0),
            lessons: data.reduce((sum, d) => sum + d.scheduled, 0)
        };
    }, [data]);

    const handleSort = (key: SortKey) => {
        let direction: 'asc' | 'desc' = 'asc';
        if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
            direction = 'desc';
        }
        setSortConfig({ key, direction });
    };

    const SortIcon = ({ columnKey }: { columnKey: SortKey }) => {
        if (sortConfig?.key !== columnKey) {
            return <div className="w-4 h-4 ml-1 opacity-0 group-hover:opacity-30 transition-opacity"><ChevronUp size={14} /></div>;
        }
        return sortConfig.direction === 'asc'
            ? <ChevronUp size={14} className="ml-1 text-[#0081D5]" />
            : <ChevronDown size={14} className="ml-1 text-[#0081D5]" />;
    };

    const handleExportCSV = () => {
        const headers = ['Title', 'Location', 'Tags', 'Days', 'Frequency', 'Start Time', 'Duration', 'Students', 'Target Lessons', 'Scheduled'];
        const rows = data.map(d => [
            d.title,
            d.location,
            (d.tags || []).join('; '),
            (d.daysOfWeek || []).map(day => CONSTANTS.DAYS[day]).join('/'),
            d.frequency,
            Logic.formatTime(d.startHour, d.startMinute),
            d.durationMinutes,
            d.studentCount,
            d.targetLessons,
            d.scheduled
        ]);
        Logic.downloadCSV(`schedule_report_${yearLabel}.csv`, [headers, ...rows]);
    };

    const handleICalAll = () => {
        Logic.generateICal(appointments, effectiveHolidays, academicYearStart);
    };

    const handleBatchICal = () => {
        const selected = appointments.filter(a => selectedIds.has(a.id));
        if (selected.length === 0) return;
        Logic.generateICal(selected, effectiveHolidays, academicYearStart);
    };

    const handleGlobalLineCopy = () => {
        const text = Logic.generateLineSummary(appointments, academicYearStart);
        navigator.clipboard?.writeText(text).catch(() => {});
        setGlobalLineCopied(true);
        setTimeout(() => setGlobalLineCopied(false), 2000);
    };

    const handleRowLineCopy = (e: React.MouseEvent, appt: Appointment) => {
        e.stopPropagation();
        const text = Logic.generateBilingualLineText(appt, effectiveHolidays, academicYearStart, messageTemplate);
        navigator.clipboard?.writeText(text).catch(() => {});
        setLineCopied(appt.id);
        setTimeout(() => setLineCopied(null), 2000);
    };

    const handleRowICal = (e: React.MouseEvent, appt: Appointment) => {
        e.stopPropagation();
        Logic.generateICal([appt], effectiveHolidays, academicYearStart);
    };

    const handleRowPrint = (e: React.MouseEvent, appt: Appointment) => {
        e.stopPropagation();
        onPrintGroup([appt]);
    };

    const toggleSelection = (id: string) => {
        const next = new Set(selectedIds);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        setSelectedIds(next);
        setConfirmBulkDelete(false);
    };

    const handleBatchPrint = () => {
        const selected = appointments.filter(a => selectedIds.has(a.id));
        if (selected.length === 0) return;
        onPrintGroup(selected);
    };

    const handleBatchDeleteClasses = () => {
        const ids = Array.from(selectedIds);
        if (ids.length === 0) return;
        onBulkDelete(ids);
        setSelectedIds(new Set());
        setConfirmBulkDelete(false);
    };

    const toggleRow = (id: string) => {
        setExpandedRowId(expandedRowId === id ? null : id);
    };

    // Holiday CRUD handlers
    const handleAddHolidaySubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setHolidayFormError(null);

        if (!holidayStartDate) return;
        const end = holidayEndDate || holidayStartDate;

        if (end < holidayStartDate) {
            setHolidayFormError(t.range_error);
            return;
        }
        if (holidayStartDate < yearMinDate || end > yearMaxDate) {
            setHolidayFormError(`${t.out_of_year_error} (${yearMinDate} – ${yearMaxDate})`);
            return;
        }

        const label = holidayLabel.trim() || 'Personal Holiday';
        const entries: Record<string, string> = {};
        const startObj = Logic.parseLocalDate(holidayStartDate);
        const endObj = Logic.parseLocalDate(end);

        for (let d = new Date(startObj); d <= endObj; d.setDate(d.getDate() + 1)) {
            entries[Logic.formatDateStr(d)] = label;
        }

        onUpsertHolidays(entries);
        setHolidayEndDate('');
    };

    const handlePresetHolidays = (preset: 'obon' | 'winter' | 'spring') => {
        const entries: Record<string, string> = {};
        if (preset === 'obon') {
            entries[`${academicYearStart}-08-13`] = 'Obon';
            entries[`${academicYearStart}-08-14`] = 'Obon';
            entries[`${academicYearStart}-08-15`] = 'Obon';
            entries[`${academicYearStart}-08-16`] = 'Obon';
        } else if (preset === 'winter') {
            entries[`${academicYearStart}-12-29`] = 'Winter Vacation';
            entries[`${academicYearStart}-12-30`] = 'Winter Vacation';
            entries[`${academicYearStart}-12-31`] = 'Winter Vacation';
            entries[`${academicYearStart + 1}-01-02`] = 'Winter Vacation';
        } else {
            entries[`${academicYearStart + 1}-03-29`] = 'Clerical Holiday';
            entries[`${academicYearStart + 1}-03-30`] = 'Clerical Holiday';
            entries[`${academicYearStart + 1}-03-31`] = 'Clerical Holiday';
        }
        onUpsertHolidays(entries);
    };

    const startEditHoliday = (dateStr: string, label: string) => {
        setEditingHolidayDate(dateStr);
        setEditHolidayNewDate(dateStr);
        setEditHolidayLabel(label);
        setEditHolidayError(null);
    };

    const saveEditHoliday = (oldDate: string) => {
        if (!editHolidayNewDate || editHolidayNewDate < yearMinDate || editHolidayNewDate > yearMaxDate) {
            setEditHolidayError(`${t.out_of_year_error} (${yearMinDate} – ${yearMaxDate})`);
            return;
        }
        onEditHoliday(oldDate, editHolidayNewDate, editHolidayLabel.trim() || 'Personal Holiday');
        setEditingHolidayDate(null);
        setEditHolidayError(null);
    };

    const toggleHolidaySelection = (dateStr: string) => {
        const next = new Set(selectedHolidays);
        if (next.has(dateStr)) next.delete(dateStr);
        else next.add(dateStr);
        setSelectedHolidays(next);
    };

    const handleBulkDeleteHolidays = () => {
        const dates = Array.from(selectedHolidays);
        if (dates.length === 0) return;
        onDeleteHolidays(dates);
        setSelectedHolidays(new Set());
    };

    const formatShortDate = (d: Date) =>
        lang === 'ja'
            ? `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`
            : d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

    return (
        <div className="flex-1 min-h-0 p-3 sm:p-5 lg:p-8 bg-[#EBEFF3] overflow-y-auto">
            <div className="max-w-[1600px] mx-auto pb-20">
                {/* Header & Mode Switcher */}
                <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-4 lg:mb-6 no-print gap-2.5 lg:gap-4">
                    <div>
                        <h2 className="text-lg sm:text-xl lg:text-2xl font-bold text-[#374355]">{t.data_reports}</h2>
                        <div className="text-xs sm:text-sm text-[#8393A7]">
                            {Logic.formatAcademicYearHeader(academicYearStart, lang)} • {appointments.length} {t.active_classes} • {Object.keys(personalHolidays).length} {t.pers_holiday}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:gap-3 w-full lg:w-auto">
                        {/* Tab Switcher */}
                        <div className="bg-white border border-[#ADB9C9] p-0.5 sm:p-1 rounded-lg flex shadow-sm w-full sm:w-auto">
                            <button
                                onClick={() => setActiveTab('classes')}
                                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${activeTab === 'classes' ? 'bg-[#0081D5] text-white shadow-sm' : 'text-[#53657D] hover:bg-[#EBEFF3]'}`}
                            >
                                <BookOpen size={14} /> {t.classes_tab} ({appointments.length})
                            </button>
                            <button
                                onClick={() => setActiveTab('clients')}
                                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${activeTab === 'clients' ? 'bg-[#0081D5] text-white shadow-sm' : 'text-[#53657D] hover:bg-[#EBEFF3]'}`}
                            >
                                <Building2 size={14} /> {t.clients_tab} ({clients.length})
                            </button>
                            <button
                                onClick={() => setActiveTab('holidays')}
                                className={`flex-1 sm:flex-initial flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${activeTab === 'holidays' ? 'bg-[#0081D5] text-white shadow-sm' : 'text-[#53657D] hover:bg-[#EBEFF3]'}`}
                            >
                                <CalendarOff size={14} /> {t.holidays_events_tab} ({Object.keys(personalHolidays).length + events.length})
                            </button>
                        </div>

                        {activeTab === 'classes' && (
                            <>
                                <select
                                    value={filterDay}
                                    onChange={(e) => setFilterDay(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                                    className="hidden md:block px-3 py-2 border border-[#ADB9C9] rounded-lg bg-white text-xs lg:text-sm font-medium text-[#374355] shadow-sm focus:ring-2 focus:ring-[#0081D5] outline-none"
                                >
                                    <option value="all">{t.all_days}</option>
                                    {(lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS).map((dayName, idx) => (
                                        <option key={idx} value={idx}>{dayName}</option>
                                    ))}
                                </select>

                                <div className="hidden md:flex relative items-center">
                                    <Tag size={14} className="absolute left-3 text-[#A939B9] pointer-events-none" />
                                    <select
                                        value={filterTag}
                                        onChange={(e) => setFilterTag(e.target.value)}
                                        aria-label={t.all_tags}
                                        className={`pl-8 pr-3 py-2 border rounded-lg text-xs lg:text-sm font-medium shadow-sm focus:ring-2 focus:ring-[#A939B9] outline-none cursor-pointer ${filterTag !== 'all' ? 'bg-[#A939B9]/10 border-[#A939B9] text-[#A939B9]' : 'bg-white border-[#ADB9C9] text-[#374355]'}`}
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

                                {clients.length > 0 && (
                                    <div className="hidden lg:flex relative items-center">
                                        <Building2 size={14} className="absolute left-3 text-[#0D9488] pointer-events-none" />
                                        <select
                                            value={filterClient}
                                            onChange={(e) => setFilterClient(e.target.value)}
                                            aria-label={t.client_all_filter}
                                            className={`pl-8 pr-3 py-2 border rounded-lg text-xs lg:text-sm font-medium shadow-sm focus:ring-2 focus:ring-[#0D9488] outline-none cursor-pointer ${filterClient !== 'all' ? 'bg-[#0D9488]/10 border-[#0D9488] text-[#0D9488]' : 'bg-white border-[#ADB9C9] text-[#374355]'}`}
                                        >
                                            <option value="all">{t.client_all_filter}</option>
                                            {clients.map(c => (
                                                <option key={c.id} value={c.id}>{c.name}</option>
                                            ))}
                                            <option value="__none__">{t.client_unassigned_label}</option>
                                        </select>
                                    </div>
                                )}

                                <div className="relative flex-1 sm:flex-none">
                                    <Search className="absolute left-2.5 sm:left-3 top-1/2 transform -translate-y-1/2 text-[#ADB9C9]" size={15} />
                                    <input
                                        type="text"
                                        placeholder={t.filter_placeholder}
                                        value={filterText}
                                        onChange={(e) => setFilterText(e.target.value)}
                                        className="pl-8 sm:pl-9 pr-3 py-1.5 sm:py-2 border border-[#ADB9C9] rounded-lg shadow-sm focus:ring-2 focus:ring-[#0081D5] focus:outline-none w-full sm:w-48 lg:w-56 bg-white text-xs sm:text-sm"
                                    />
                                </div>

                                {onOpenWizard && (
                                    <button
                                        onClick={onOpenWizard}
                                        className="hidden md:flex px-3.5 py-2 bg-[#0081D5]/10 text-[#0081D5] border border-[#0081D5]/30 rounded-lg text-xs lg:text-sm font-bold shadow-sm hover:bg-[#0081D5]/20 items-center gap-1.5 whitespace-nowrap"
                                    >
                                        <Wand2 size={15} /> {t.scheduling_wizard}
                                    </button>
                                )}

                                <button
                                    onClick={onAddClass}
                                    className="px-3 sm:px-4 py-1.5 sm:py-2 bg-[#0081D5] text-white rounded-lg text-xs sm:text-sm font-bold shadow-sm hover:bg-[#0081D5]/90 flex items-center gap-1.5 whitespace-nowrap"
                                >
                                    <Plus size={15} /> {t.add_class}
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {/* CLASSES TAB */}
                {activeTab === 'classes' && (
                    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
                        <div className="lg:col-span-3">
                            <div className="bg-white rounded-xl shadow-sm border border-[#ADB9C9] overflow-hidden">
                                <div className="p-5 border-b border-[#ADB9C9] flex justify-between items-center print-header">
                                    <div>
                                        <div className="font-brand font-medium text-[#0081D5] text-lg hidden print:block">Yearly Scheduler for Tutors</div>
                                        <h1 className="text-xl font-bold text-[#374355]">{t.ann_overview}</h1>
                                        <p className="text-xs text-[#8393A7]">{Logic.formatAcademicYearHeader(academicYearStart, lang)}</p>
                                    </div>
                                    <div className="hidden print:block text-right">
                                        <div className="text-2xl font-bold text-[#374355]">{totals.lessons}</div>
                                        <div className="text-xs text-[#8393A7]">{t.lessons}</div>
                                    </div>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-sm">
                                        <thead className="bg-[#EBEFF3] text-[#53657D] font-bold uppercase tracking-wider border-b border-[#ADB9C9] text-xs">
                                            <tr>
                                                <th className="px-4 py-3.5 w-10 text-center no-print">
                                                    <input
                                                        type="checkbox"
                                                        checked={selectedIds.size === data.length && data.length > 0}
                                                        onChange={() => {
                                                            if (selectedIds.size === data.length) setSelectedIds(new Set());
                                                            else setSelectedIds(new Set(data.map(a => a.id)));
                                                            setConfirmBulkDelete(false);
                                                        }}
                                                        className="rounded border-[#ADB9C9] text-[#0081D5] focus:ring-[#0081D5]"
                                                    />
                                                </th>
                                                <th className="px-5 py-3.5 cursor-pointer hover:bg-[#C9D3DF] group transition-colors" onClick={() => handleSort('title')}>
                                                    <div className="flex items-center">{t.class_title} <SortIcon columnKey="title" /></div>
                                                </th>
                                                <th className="px-4 py-3.5 cursor-pointer hover:bg-[#C9D3DF] group transition-colors" onClick={() => handleSort('tags')}>
                                                    <div className="flex items-center">{t.tags_label} <SortIcon columnKey="tags" /></div>
                                                </th>
                                                <th className="px-5 py-3.5 text-[#53657D]">{t.schedule}</th>
                                                <th className="px-4 py-3.5 text-center cursor-pointer hover:bg-[#C9D3DF] group transition-colors" onClick={() => handleSort('studentCount')}>
                                                    <div className="flex items-center justify-center">{t.students} <SortIcon columnKey="studentCount" /></div>
                                                </th>
                                                <th className="px-4 py-3.5 text-center cursor-pointer hover:bg-[#C9D3DF] group transition-colors" onClick={() => handleSort('targetLessons')}>
                                                    <div className="flex items-center justify-center">{t.target} <SortIcon columnKey="targetLessons" /></div>
                                                </th>
                                                <th className="px-4 py-3.5 text-center cursor-pointer hover:bg-[#C9D3DF] group transition-colors" onClick={() => handleSort('scheduled')}>
                                                    <div className="flex items-center justify-center">{t.sched} <SortIcon columnKey="scheduled" /></div>
                                                </th>
                                                <th className="px-5 py-3.5 text-center no-print">{t.actions}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#EBEFF3]">
                                            {data.map(row => {
                                                const dayLabels = (row.daysOfWeek || [])
                                                    .map(d => (lang === 'ja' ? CONSTANTS.DAYS_JP[d] : CONSTANTS.DAYS[d]))
                                                    .join(', ');
                                                const isConfirming = confirmDeleteId === row.id;

                                                return (
                                                    <React.Fragment key={row.id}>
                                                        <tr className={`hover:bg-[#EBEFF3]/50 print-break-inside-avoid ${selectedIds.has(row.id) ? 'bg-[#0081D5]/10' : ''}`}>
                                                            <td className="px-4 py-3.5 text-center no-print">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={selectedIds.has(row.id)}
                                                                    onChange={() => toggleSelection(row.id)}
                                                                    className="rounded border-[#ADB9C9] text-[#0081D5] focus:ring-[#0081D5]"
                                                                />
                                                            </td>
                                                            <td className="px-5 py-3.5 cursor-pointer" onClick={() => toggleRow(row.id)}>
                                                                <div className="flex items-center gap-2">
                                                                    <div className={`transition-transform duration-200 ${expandedRowId === row.id ? 'rotate-90' : ''} text-[#ADB9C9]`}>
                                                                        <ChevronRight size={14} />
                                                                    </div>
                                                                    <div>
                                                                        <div className="font-bold text-[#0081D5] hover:text-[#0081D5]/80 text-sm">{row.title || t.new_lesson}</div>
                                                                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                                                            {row.location && <span className="text-xs text-[#8393A7]">{row.location}</span>}
                                                                            {row.clientId && clientMap.get(row.clientId) && (() => {
                                                                                const cl = clientMap.get(row.clientId)!;
                                                                                const isInHouse = cl.type === 'in_house';
                                                                                return (
                                                                                    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${isInHouse ? 'bg-[#0081D5]/10 text-[#0081D5]' : 'bg-[#0D9488]/10 text-[#0D9488]'}`}>
                                                                                        <Building2 size={9} /> {cl.name}
                                                                                    </span>
                                                                                );
                                                                            })()}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td className="px-4 py-3.5">
                                                                <div className="flex flex-wrap gap-1 max-w-[160px]">
                                                                    {row.tags && row.tags.length > 0 ? (
                                                                        row.tags.slice(0, 3).map(tag => (
                                                                            <button
                                                                                key={tag}
                                                                                type="button"
                                                                                onClick={(e) => {
                                                                                    e.stopPropagation();
                                                                                    setFilterTag(prev => prev === tag ? 'all' : tag);
                                                                                }}
                                                                                className="px-2 py-0.5 rounded bg-[#A939B9]/10 text-[#A939B9] hover:bg-[#A939B9]/20 text-[10px] font-bold transition-colors"
                                                                            >
                                                                                #{tag}
                                                                            </button>
                                                                        ))
                                                                    ) : (
                                                                        <span className="text-[11px] text-[#C9D3DF]">—</span>
                                                                    )}
                                                                    {row.tags && row.tags.length > 3 && (
                                                                        <span className="text-[10px] text-[#8393A7] font-bold self-center">
                                                                            +{row.tags.length - 3}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </td>
                                                            <td className="px-5 py-3.5">
                                                                <div className="flex flex-col">
                                                                    <span className="text-xs font-bold text-[#53657D]">{dayLabels} • {row.frequency}</span>
                                                                    <span className="text-xs text-[#8393A7]">{Logic.formatTime(row.startHour, row.startMinute)} ({row.durationMinutes}m)</span>
                                                                </div>
                                                            </td>
                                                            <td className="px-4 py-3.5 text-center">
                                                                <span className="bg-[#EBEFF3] px-2.5 py-0.5 rounded-full text-xs font-bold text-[#53657D]">{row.studentCount}</span>
                                                            </td>
                                                            <td className="px-4 py-3.5 text-center text-[#8393A7] font-medium">{row.targetLessons}</td>
                                                            <td className="px-4 py-3.5 text-center">
                                                                <span className={`px-2 py-0.5 rounded text-xs font-bold ${row.scheduled !== row.targetLessons ? 'bg-[#D1335B]/10 text-[#D1335B]' : 'bg-[#03BD5B]/10 text-[#03BD5B]'}`}>
                                                                    {row.scheduled}
                                                                </span>
                                                            </td>
                                                            <td className="px-4 py-3.5 text-center no-print">
                                                                {isConfirming ? (
                                                                    <div className="flex items-center justify-center gap-1.5">
                                                                        <button
                                                                            onClick={() => {
                                                                                onDelete(row.id);
                                                                                setConfirmDeleteId(null);
                                                                                setSelectedIds(prev => {
                                                                                    const next = new Set(prev);
                                                                                    next.delete(row.id);
                                                                                    return next;
                                                                                });
                                                                            }}
                                                                            className="px-2 py-1 bg-[#D1335B] text-white rounded text-xs font-bold hover:bg-[#D1335B]/90"
                                                                        >
                                                                            {t.confirm_btn}
                                                                        </button>
                                                                        <button
                                                                            onClick={() => setConfirmDeleteId(null)}
                                                                            className="px-2 py-1 bg-[#EBEFF3] text-[#53657D] rounded text-xs font-bold hover:bg-[#C9D3DF]"
                                                                        >
                                                                            {t.cancel_btn}
                                                                        </button>
                                                                    </div>
                                                                ) : (
                                                                    <div className="flex items-center justify-center gap-1">
                                                                        <button
                                                                            onClick={() => onEditClass(row)}
                                                                            title={t.edit_class}
                                                                            className="p-1.5 bg-[#0081D5]/10 hover:bg-[#0081D5]/20 text-[#0081D5] rounded transition-colors"
                                                                        >
                                                                            <Pencil size={14} />
                                                                        </button>
                                                                        <button
                                                                            onClick={() => onDuplicateClass(row)}
                                                                            title={t.duplicate_class}
                                                                            className="p-1.5 bg-[#EBEFF3] hover:bg-[#C9D3DF] text-[#53657D] rounded transition-colors"
                                                                        >
                                                                            <Copy size={14} />
                                                                        </button>
                                                                        <button
                                                                            onClick={(e) => handleRowLineCopy(e, row)}
                                                                            title={t.copy_line}
                                                                            className={`p-1.5 rounded transition-colors ${lineCopied === row.id ? 'bg-[#03BD5B] text-white' : 'bg-[#EBEFF3] text-[#53657D] hover:bg-[#C9D3DF]'}`}
                                                                        >
                                                                            {lineCopied === row.id ? <Check size={14} /> : <Smartphone size={14} />}
                                                                        </button>
                                                                        <button
                                                                            onClick={(e) => handleRowICal(e, row)}
                                                                            title={t.dl_ical}
                                                                            className="p-1.5 bg-[#EBEFF3] hover:bg-[#C9D3DF] text-[#53657D] rounded transition-colors"
                                                                        >
                                                                            <Calendar size={14} />
                                                                        </button>
                                                                        <button
                                                                            onClick={(e) => handleRowPrint(e, row)}
                                                                            title={t.print_report}
                                                                            className="p-1.5 bg-[#EBEFF3] hover:bg-[#C9D3DF] text-[#53657D] rounded transition-colors"
                                                                        >
                                                                            <Printer size={14} />
                                                                        </button>
                                                                        <button
                                                                            onClick={() => setConfirmDeleteId(row.id)}
                                                                            title={t.delete}
                                                                            className="p-1.5 bg-[#D1335B]/10 hover:bg-[#D1335B]/20 text-[#D1335B] rounded transition-colors"
                                                                        >
                                                                            <Trash2 size={14} />
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </td>
                                                        </tr>
                                                        {expandedRowId === row.id && (
                                                            <tr className="bg-[#0081D5]/5">
                                                                <td colSpan={8} className="px-6 py-4 border-b border-[#0081D5]/20 shadow-inner">
                                                                    {row.tags && row.tags.length > 0 && (
                                                                        <div className="ml-6 mb-3 flex flex-wrap items-center gap-1.5">
                                                                            <span className="font-bold text-[#A939B9] text-xs uppercase tracking-wide flex items-center gap-1 mr-1">
                                                                                <Tag size={11} /> {t.tags_label}:
                                                                            </span>
                                                                            {row.tags.map(tag => (
                                                                                <span
                                                                                    key={tag}
                                                                                    className="bg-white border border-[#A939B9]/30 text-[#A939B9] px-2.5 py-0.5 rounded-full text-xs font-bold shadow-sm"
                                                                                >
                                                                                    #{tag}
                                                                                </span>
                                                                            ))}
                                                                        </div>
                                                                    )}
                                                                    <div className="ml-6 grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                                                                        <div>
                                                                            <div className="font-bold text-[#0081D5] text-xs uppercase tracking-wide mb-1.5">{t.roster}</div>
                                                                            <div className="flex flex-wrap gap-1.5">
                                                                                {row.roster && row.roster.length > 0 ? (
                                                                                    row.roster.map((student, idx) => (
                                                                                        <div key={idx} className="bg-white border border-[#0081D5]/20 text-[#374355] px-2.5 py-0.5 rounded-full text-xs flex items-center gap-1 shadow-sm">
                                                                                            <User size={11} className="text-[#0081D5]/70" /> {student}
                                                                                        </div>
                                                                                    ))
                                                                                ) : (
                                                                                    <span className="text-[#8393A7] italic text-xs">{t.no_students}</span>
                                                                                )}
                                                                            </div>
                                                                        </div>

                                                                        <div>
                                                                            <div className="font-bold text-[#53657D] text-xs uppercase tracking-wide mb-1.5">{t.materials}</div>
                                                                            <div className="flex flex-wrap gap-1.5">
                                                                                {row.textbooks && row.textbooks.length > 0 ? (
                                                                                    row.textbooks.map((book, idx) => (
                                                                                        <div key={idx} className="bg-white border border-[#ADB9C9] text-[#374355] px-2.5 py-0.5 rounded-full text-xs flex items-center gap-1 shadow-sm">
                                                                                            <Book size={11} className="text-[#9DBF15]" /> {book}
                                                                                        </div>
                                                                                    ))
                                                                                ) : (
                                                                                    <span className="text-[#8393A7] italic text-xs">{t.no_materials}</span>
                                                                                )}
                                                                            </div>
                                                                        </div>

                                                                        <div className="flex flex-col gap-2 md:items-end">
                                                                            <div className="text-xs text-[#53657D] md:text-right">
                                                                                <div className="font-bold uppercase tracking-wide mb-1">{t.exceptions}</div>
                                                                                <div className="flex flex-wrap gap-1.5 md:justify-end">
                                                                                    <span className="bg-white border border-[#D1335B]/30 text-[#D1335B] px-2 py-0.5 rounded text-[11px] font-bold">
                                                                                        {row.excludedDates?.length || 0} {t.canceled_short}
                                                                                    </span>
                                                                                    <span className="bg-white border border-[#03BD5B]/30 text-[#03BD5B] px-2 py-0.5 rounded text-[11px] font-bold">
                                                                                        {row.additionalDates?.length || 0} {t.extra_short}
                                                                                    </span>
                                                                                    <span className="bg-white border border-[#ADB9C9] text-[#53657D] px-2 py-0.5 rounded text-[11px] font-bold">
                                                                                        {row.substituteDates?.length || 0} {t.sub_short}
                                                                                    </span>
                                                                                </div>
                                                                            </div>
                                                                            <button
                                                                                onClick={() => onEditClass(row)}
                                                                                className="px-3 py-1.5 bg-[#0081D5] text-white rounded-lg text-xs font-bold hover:bg-[#0081D5]/90 flex items-center gap-1.5"
                                                                            >
                                                                                <Pencil size={12} /> {t.edit_lesson}
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        )}
                                                    </React.Fragment>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                                {data.length === 0 && (
                                    <div className="p-10 text-center text-[#8393A7] space-y-3">
                                        <div>{filterText || filterDay !== 'all' || filterTag !== 'all' ? `${t.no_results} "${filterText || filterTag}".` : `${t.empty_year_title} ${yearLabel}`}</div>
                                        <button
                                            onClick={onAddClass}
                                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0081D5] text-white rounded-lg text-xs font-bold hover:bg-[#0081D5]/90"
                                        >
                                            <Plus size={14} /> {t.add_class}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Right Column: Schedule Summary & Export Actions */}
                        <div className="space-y-6 no-print">
                            <div className="bg-white p-6 rounded-xl shadow-sm border border-[#ADB9C9]">
                                <h3 className="font-bold text-[#8393A7] uppercase text-xs tracking-wider mb-4">{t.active_classes}</h3>
                                <div className="flex items-center gap-3">
                                    <div className="p-3 bg-[#0081D5]/10 text-[#0081D5] rounded-lg">
                                        <BookOpen size={24} />
                                    </div>
                                    <div className="text-3xl font-extrabold text-[#374355]">{totals.classes}</div>
                                </div>
                                <p className="text-xs text-[#8393A7] mt-2">{Logic.formatAcademicYearHeader(academicYearStart, lang)}</p>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="bg-white p-5 rounded-xl shadow-sm border border-[#ADB9C9]">
                                    <div className="text-[#0081D5] mb-2"><Users size={20} /></div>
                                    <div className="text-2xl font-bold text-[#374355]">{totals.students}</div>
                                    <div className="text-xs text-[#8393A7] font-medium uppercase">{t.students}</div>
                                </div>
                                <div className="bg-white p-5 rounded-xl shadow-sm border border-[#ADB9C9]">
                                    <div className="text-[#A939B9] mb-2"><Calendar size={20} /></div>
                                    <div className="text-2xl font-bold text-[#374355]">{totals.lessons}</div>
                                    <div className="text-xs text-[#8393A7] font-medium uppercase">{t.lessons}</div>
                                </div>
                            </div>

                            <div className="bg-[#374355] rounded-xl p-6 text-white shadow-lg">
                                <h3 className="font-bold mb-4">{t.export_actions}</h3>
                                <div className="space-y-3">
                                    <button onClick={handleICalAll} className="w-full bg-[#0081D5] hover:bg-[#0081D5]/90 text-white px-4 py-3 rounded-lg flex items-center justify-between transition-colors">
                                        <span className="flex items-center gap-2 font-medium"><Calendar size={16} /> {t.dl_ical}</span>
                                        <Download size={14} className="opacity-50" />
                                    </button>
                                    <button onClick={handleGlobalLineCopy} className="w-full bg-[#03BD5B] hover:bg-[#03BD5B]/90 text-white px-4 py-3 rounded-lg flex items-center justify-between transition-colors">
                                        <span className="flex items-center gap-2 font-medium"><Smartphone size={16} /> {globalLineCopied ? t.copied : t.copy_line}</span>
                                        {globalLineCopied && <Check size={14} />}
                                    </button>
                                    <button onClick={handleExportCSV} className="w-full bg-[#53657D] hover:bg-[#3D4D65] text-white px-4 py-3 rounded-lg flex items-center justify-between transition-colors">
                                        <span className="flex items-center gap-2 font-medium"><FileText size={16} /> {t.export_csv}</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* HOLIDAYS & EVENTS TAB */}
                {activeTab === 'holidays' && (
                    <div className="space-y-6">
                        {/* Events & Multi-Day Periods Card */}
                        {onUpsertEvent && (
                            <div className="bg-white rounded-xl shadow-sm border border-[#ADB9C9] overflow-hidden">
                                <form onSubmit={handleEventSubmit} className="p-5 space-y-4 border-b border-[#EBEFF3]">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <h3 className="font-bold text-[#374355] flex items-center gap-2">
                                                <Sparkles size={18} className="text-[#F59E0B]" />
                                                {editingEventId ? t.edit_event_title : t.events_section_title}
                                            </h3>
                                            <p className="text-xs text-[#8393A7] mt-0.5">{t.events_section_desc}</p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[11px] font-bold text-[#8393A7] uppercase mr-1">{t.quick_presets}:</span>
                                            <button type="button" onClick={() => applyEventPreset('homestay')} className="px-2.5 py-1 text-xs font-bold bg-[#00897B]/15 text-[#00695C] rounded hover:bg-[#00897B]/25">
                                                {t.preset_homestay}
                                            </button>
                                            <button type="button" onClick={() => applyEventPreset('halloween')} className="px-2.5 py-1 text-xs font-bold bg-[#F59E0B]/15 text-[#B45309] rounded hover:bg-[#F59E0B]/25">
                                                {t.preset_halloween}
                                            </button>
                                            <button type="button" onClick={() => applyEventPreset('golden_week')} className="px-2.5 py-1 text-xs font-bold bg-[#5E35B1]/15 text-[#4527A0] rounded hover:bg-[#5E35B1]/25">
                                                {t.preset_golden_week}
                                            </button>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                                        <div className="sm:col-span-4">
                                            <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.event_title_label}</label>
                                            <input
                                                type="text"
                                                required
                                                value={eventTitle}
                                                onChange={(e) => { setEventTitle(e.target.value); setEventFormError(null); }}
                                                placeholder={t.event_title_placeholder}
                                                className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                                            />
                                        </div>
                                        <div className="sm:col-span-2">
                                            <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.start_date}</label>
                                            <input
                                                type="date"
                                                required
                                                min={yearMinDate}
                                                max={yearMaxDate}
                                                value={eventStartDate}
                                                onChange={(e) => {
                                                    setEventStartDate(e.target.value);
                                                    if (!eventEndDate || eventEndDate < e.target.value) setEventEndDate(e.target.value);
                                                }}
                                                className="w-full border border-[#ADB9C9] rounded-lg px-2 py-2 text-xs bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                                            />
                                        </div>
                                        <div className="sm:col-span-2">
                                            <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.end_date}</label>
                                            <input
                                                type="date"
                                                min={eventStartDate || yearMinDate}
                                                max={yearMaxDate}
                                                value={eventEndDate}
                                                onChange={(e) => setEventEndDate(e.target.value)}
                                                className="w-full border border-[#ADB9C9] rounded-lg px-2 py-2 text-xs bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                                            />
                                        </div>
                                        <div className="sm:col-span-2">
                                            <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.event_category_label}</label>
                                            <select
                                                value={eventCategory}
                                                onChange={(e) => {
                                                    const cat = e.target.value as CalendarEventCategory;
                                                    setEventCategory(cat);
                                                    setEventBlocksLessons(cat !== 'event');
                                                }}
                                                className="w-full border border-[#ADB9C9] rounded-lg px-2.5 py-2 text-xs font-bold bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                                            >
                                                <option value="travel">{t.cat_travel}</option>
                                                <option value="no_lesson">{t.cat_no_lesson}</option>
                                                <option value="event">{t.cat_event}</option>
                                            </select>
                                        </div>
                                        <div className="sm:col-span-2 flex gap-1.5">
                                            <button
                                                type="submit"
                                                className="flex-1 px-3 py-2 bg-[#0081D5] text-white rounded-lg text-xs font-bold hover:bg-[#0081D5]/90 shadow-sm flex items-center justify-center gap-1"
                                            >
                                                <Plus size={14} /> {editingEventId ? t.save : t.add_event_btn}
                                            </button>
                                            {editingEventId && (
                                                <button
                                                    type="button"
                                                    onClick={resetEventForm}
                                                    className="px-2.5 py-2 bg-[#EBEFF3] text-[#53657D] rounded-lg text-xs font-bold hover:bg-[#C9D3DF]"
                                                    title={t.cancel_btn}
                                                >
                                                    <X size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <label className="inline-flex items-center gap-2 text-xs font-bold text-[#374355] cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={eventBlocksLessons}
                                                onChange={(e) => setEventBlocksLessons(e.target.checked)}
                                                className="rounded border-[#ADB9C9] text-[#0081D5] focus:ring-[#0081D5]"
                                            />
                                            <span>{eventBlocksLessons ? t.event_blocks_lessons : t.event_keeps_lessons}</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={eventNotes}
                                            onChange={(e) => setEventNotes(e.target.value)}
                                            placeholder={t.event_notes_placeholder}
                                            className="flex-1 min-w-[200px] max-w-md border border-[#ADB9C9] rounded-lg px-3 py-1.5 text-xs bg-white text-[#374355] outline-none focus:ring-2 focus:ring-[#0081D5]"
                                        />
                                    </div>

                                    {eventFormError && (
                                        <div className="text-xs font-bold text-[#D1335B] flex items-center gap-1">
                                            <AlertCircle size={13} /> {eventFormError}
                                        </div>
                                    )}
                                </form>

                                {sortedEvents.length > 0 ? (
                                    <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 bg-[#F8FAFC]">
                                        {sortedEvents.map(ev => {
                                            const st = Logic.getEventCategoryStyle(ev.category);
                                            const dayCount = Logic.getEventDayCount(ev);
                                            const IconComp = ev.category === 'travel' ? Plane : (ev.category === 'event' ? Sparkles : CalendarOff);
                                            return (
                                                <div key={ev.id} className={`bg-white rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 shadow-sm ${st.border}`}>
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="flex items-start gap-2.5 min-w-0">
                                                            <div className={`p-2 rounded-lg flex-shrink-0 ${st.softBg} ${st.text}`}>
                                                                <IconComp size={16} />
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className="font-bold text-sm text-[#374355] truncate">{ev.title}</div>
                                                                <div className="text-[11px] font-mono text-[#53657D] mt-0.5">
                                                                    {ev.startDate === ev.endDate ? ev.startDate : `${ev.startDate} → ${ev.endDate}`}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${ev.blocksLessons ? `${st.softBg} ${st.text}` : 'bg-[#F59E0B]/15 text-[#B45309]'}`}>
                                                            {ev.blocksLessons ? t.event_blocks_badge : t.event_info_badge}
                                                        </span>
                                                    </div>
                                                    {ev.notes && <p className="text-xs text-[#53657D]">{ev.notes}</p>}
                                                    <div className="flex items-center justify-between pt-2 border-t border-[#EBEFF3] text-[11px]">
                                                        <span className="font-bold text-[#8393A7]">
                                                            {dayCount} {dayCount === 1 ? t.event_day_unit : t.event_days_unit}
                                                        </span>
                                                        <div className="flex items-center gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => startEditEvent(ev)}
                                                                className="p-1.5 bg-[#0081D5]/10 hover:bg-[#0081D5]/20 text-[#0081D5] rounded"
                                                                title={t.edit_event_title}
                                                            >
                                                                <Pencil size={13} />
                                                            </button>
                                                            {onDeleteEvent && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        if (editingEventId === ev.id) resetEventForm();
                                                                        onDeleteEvent(ev.id);
                                                                    }}
                                                                    className="p-1.5 bg-[#D1335B]/10 hover:bg-[#D1335B]/20 text-[#D1335B] rounded"
                                                                    title={t.delete}
                                                                >
                                                                    <Trash2 size={13} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="px-5 py-6 text-center text-xs text-[#8393A7] bg-[#F8FAFC]">
                                        {t.no_events_yet}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Add Holiday Form Card */}
                        <form onSubmit={handleAddHolidaySubmit} className="bg-white rounded-xl shadow-sm border border-[#ADB9C9] p-5 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="font-bold text-[#374355] flex items-center gap-2">
                                    <Plus size={18} className="text-[#0081D5]" /> {t.add_holiday}
                                </h3>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[11px] font-bold text-[#8393A7] uppercase mr-1">{t.quick_presets}:</span>
                                    <button type="button" onClick={() => handlePresetHolidays('obon')} className="px-2.5 py-1 text-xs font-bold bg-[#FF9947]/15 text-[#d97526] rounded hover:bg-[#FF9947]/25">
                                        {t.preset_obon}
                                    </button>
                                    <button type="button" onClick={() => handlePresetHolidays('winter')} className="px-2.5 py-1 text-xs font-bold bg-[#0081D5]/10 text-[#0081D5] rounded hover:bg-[#0081D5]/20">
                                        {t.preset_winter}
                                    </button>
                                    <button type="button" onClick={() => handlePresetHolidays('spring')} className="px-2.5 py-1 text-xs font-bold bg-[#EBEFF3] text-[#53657D] rounded hover:bg-[#C9D3DF]">
                                        {t.preset_spring}
                                    </button>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                                <div className="sm:col-span-3">
                                    <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.start_date}</label>
                                    <input
                                        type="date"
                                        min={yearMinDate}
                                        max={yearMaxDate}
                                        value={holidayStartDate}
                                        onChange={(e) => {
                                            setHolidayStartDate(e.target.value);
                                            if (holidayEndDate && holidayEndDate < e.target.value) setHolidayEndDate('');
                                            setHolidayFormError(null);
                                        }}
                                        className="w-full border border-[#ADB9C9] rounded-lg px-2.5 py-2 text-sm bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                                        required
                                    />
                                </div>
                                <div className="sm:col-span-3">
                                    <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.end_date}</label>
                                    <input
                                        type="date"
                                        min={holidayStartDate || yearMinDate}
                                        max={yearMaxDate}
                                        value={holidayEndDate}
                                        onChange={(e) => {
                                            setHolidayEndDate(e.target.value);
                                            setHolidayFormError(null);
                                        }}
                                        className="w-full border border-[#ADB9C9] rounded-lg px-2.5 py-2 text-sm bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                                    />
                                </div>
                                <div className="sm:col-span-4">
                                    <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.holiday_label}</label>
                                    <input
                                        type="text"
                                        list="holiday-label-suggestions"
                                        value={holidayLabel}
                                        onChange={(e) => setHolidayLabel(e.target.value)}
                                        placeholder={t.holiday_placeholder}
                                        className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                                    />
                                    <datalist id="holiday-label-suggestions">
                                        {COMMON_HOLIDAY_LABELS.map(lbl => (
                                            <option key={lbl} value={lbl} />
                                        ))}
                                    </datalist>
                                </div>
                                <div className="sm:col-span-2">
                                    <button
                                        type="submit"
                                        className="w-full px-4 py-2 bg-[#0081D5] text-white rounded-lg text-sm font-bold hover:bg-[#0081D5]/90 shadow-sm flex items-center justify-center gap-1.5"
                                    >
                                        <Plus size={15} /> {t.save}
                                    </button>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8393A7]">
                                <span>{t.holiday_exists_hint} ({yearMinDate} – {yearMaxDate})</span>
                                {holidayFormError && (
                                    <span className="text-[#D1335B] font-bold flex items-center gap-1">
                                        <AlertCircle size={13} /> {holidayFormError}
                                    </span>
                                )}
                            </div>
                        </form>

                        {/* Unified Holidays Table */}
                        <div className="bg-white rounded-xl shadow-sm border border-[#ADB9C9] overflow-hidden">
                            <div className="p-4 border-b border-[#ADB9C9] flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h3 className="font-bold text-[#374355]">{t.unified_holidays_title}</h3>
                                    <p className="text-xs text-[#8393A7]">
                                        {yearLabel} • {personalHolidayCount + nationalHolidayCount} {t.total_holidays.toLowerCase()}
                                    </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    {/* Type Filter Buttons */}
                                    <div className="bg-[#EBEFF3] p-0.5 rounded-lg flex text-xs font-bold">
                                        <button
                                            type="button"
                                            onClick={() => setHolidayTypeFilter('all')}
                                            className={`px-2.5 py-1 rounded-md transition-colors ${holidayTypeFilter === 'all' ? 'bg-white text-[#0081D5] shadow-sm' : 'text-[#53657D] hover:text-[#374355]'}`}
                                        >
                                            {t.all_types} ({personalHolidayCount + nationalHolidayCount})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setHolidayTypeFilter('personal')}
                                            className={`px-2.5 py-1 rounded-md transition-colors flex items-center gap-1 ${holidayTypeFilter === 'personal' ? 'bg-white text-[#374355] shadow-sm' : 'text-[#53657D] hover:text-[#374355]'}`}
                                        >
                                            <span className="w-2 h-2 rounded-full bg-[#374355]"></span>
                                            {t.type_personal} ({personalHolidayCount})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setHolidayTypeFilter('national')}
                                            className={`px-2.5 py-1 rounded-md transition-colors flex items-center gap-1 ${holidayTypeFilter === 'national' ? 'bg-white text-[#D1335B] shadow-sm' : 'text-[#53657D] hover:text-[#374355]'}`}
                                        >
                                            <span className="w-2 h-2 rounded-full bg-[#D1335B]"></span>
                                            {t.type_national} ({nationalHolidayCount})
                                        </button>
                                    </div>

                                    <div className="relative">
                                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#ADB9C9]" size={14} />
                                        <input
                                            type="text"
                                            value={holidaySearch}
                                            onChange={(e) => setHolidaySearch(e.target.value)}
                                            placeholder={t.search_holidays}
                                            className="pl-8 pr-3 py-1.5 border border-[#ADB9C9] rounded-lg text-xs bg-white focus:ring-2 focus:ring-[#0081D5] outline-none w-48"
                                        />
                                    </div>

                                    {selectedHolidays.size > 0 && (
                                        <button
                                            onClick={handleBulkDeleteHolidays}
                                            className="px-3 py-1.5 bg-[#D1335B] text-white rounded-lg text-xs font-bold hover:bg-[#D1335B]/90 flex items-center gap-1"
                                        >
                                            <Trash2 size={13} /> {t.delete} ({selectedHolidays.size})
                                        </button>
                                    )}
                                </div>
                            </div>

                            {editHolidayError && (
                                <div className="px-4 py-2 bg-[#D1335B]/10 text-[#D1335B] text-xs font-bold border-b border-[#D1335B]/20 flex items-center gap-1.5">
                                    <AlertCircle size={13} /> {editHolidayError}
                                </div>
                            )}

                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="bg-[#EBEFF3] text-[#53657D] font-bold uppercase tracking-wider border-b border-[#ADB9C9] text-xs">
                                        <tr>
                                            <th className="px-4 py-3 w-10 text-center">
                                                <input
                                                    type="checkbox"
                                                    disabled={visiblePersonalKeys.length === 0}
                                                    checked={visiblePersonalKeys.length > 0 && visiblePersonalKeys.every(d => selectedHolidays.has(d))}
                                                    onChange={() => {
                                                        const allChecked = visiblePersonalKeys.every(d => selectedHolidays.has(d));
                                                        if (allChecked) {
                                                            setSelectedHolidays(new Set());
                                                        } else {
                                                            setSelectedHolidays(new Set(visiblePersonalKeys));
                                                        }
                                                    }}
                                                    className="rounded border-[#ADB9C9] text-[#0081D5] focus:ring-[#0081D5] disabled:opacity-40"
                                                />
                                            </th>
                                            <th className="px-4 py-3 w-40">{t.date_col}</th>
                                            <th className="px-4 py-3 w-16">{t.day_col}</th>
                                            <th className="px-4 py-3 w-36">{t.type_col}</th>
                                            <th className="px-4 py-3">{t.label_col}</th>
                                            <th className="px-4 py-3 text-center w-28">{t.actions}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#EBEFF3]">
                                        {unifiedHolidayList.map(item => {
                                            const isNational = item.type === 'national';
                                            const isEditing = !isNational && editingHolidayDate === item.dateStr;
                                            const weekday = (lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS)[item.date.getDay()];

                                            return (
                                                <tr
                                                    key={item.key}
                                                    className={`hover:bg-[#EBEFF3]/50 ${isNational ? 'bg-[#D1335B]/[0.02]' : (selectedHolidays.has(item.dateStr) ? 'bg-[#0081D5]/10' : '')}`}
                                                >
                                                    <td className="px-4 py-2.5 text-center">
                                                        {isNational ? (
                                                            <Lock size={12} className="text-[#ADB9C9] mx-auto" />
                                                        ) : (
                                                            <input
                                                                type="checkbox"
                                                                checked={selectedHolidays.has(item.dateStr)}
                                                                onChange={() => toggleHolidaySelection(item.dateStr)}
                                                                className="rounded border-[#ADB9C9] text-[#0081D5] focus:ring-[#0081D5]"
                                                            />
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-2.5 font-mono text-xs text-[#374355]">
                                                        {isEditing ? (
                                                            <input
                                                                type="date"
                                                                min={yearMinDate}
                                                                max={yearMaxDate}
                                                                value={editHolidayNewDate}
                                                                onChange={(e) => {
                                                                    setEditHolidayNewDate(e.target.value);
                                                                    setEditHolidayError(null);
                                                                }}
                                                                className="border border-[#0081D5] rounded px-2 py-1 text-xs bg-white"
                                                            />
                                                        ) : (
                                                            <div>
                                                                <div className="font-bold">{formatShortDate(item.date)}</div>
                                                                <div className="text-[10px] text-[#8393A7]">{item.dateStr}</div>
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className={`px-4 py-2.5 text-xs font-bold ${isNational ? 'text-[#D1335B]' : 'text-[#53657D]'}`}>{weekday}</td>
                                                    <td className="px-4 py-2.5">
                                                        {isNational ? (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-[#D1335B]/10 text-[#D1335B] border border-[#D1335B]/20 whitespace-nowrap">
                                                                <Flag size={11} /> {t.type_national}
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-[#374355]/10 text-[#374355] border border-[#374355]/20 whitespace-nowrap">
                                                                <CalendarOff size={11} /> {t.type_personal}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-2.5">
                                                        {isEditing ? (
                                                            <input
                                                                type="text"
                                                                value={editHolidayLabel}
                                                                onChange={(e) => setEditHolidayLabel(e.target.value)}
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Enter') saveEditHoliday(item.dateStr);
                                                                    if (e.key === 'Escape') setEditingHolidayDate(null);
                                                                }}
                                                                className="w-full border border-[#0081D5] rounded px-2 py-1 text-xs bg-white"
                                                                autoFocus
                                                            />
                                                        ) : (
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className={`font-medium text-sm ${isNational ? 'text-[#D1335B]' : 'text-[#374355]'}`}>{item.label}</span>
                                                                {item.alsoNational && (
                                                                    <span className="text-[10px] bg-[#D1335B]/10 text-[#D1335B] px-1.5 py-0.5 rounded font-bold">
                                                                        {t.also_national}: {item.alsoNational}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-center">
                                                        {isNational ? (
                                                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#ADB9C9]">{t.auto_label}</span>
                                                        ) : isEditing ? (
                                                            <div className="flex items-center justify-center gap-1">
                                                                <button
                                                                    onClick={() => saveEditHoliday(item.dateStr)}
                                                                    className="p-1.5 bg-[#03BD5B] text-white rounded hover:bg-[#03BD5B]/90"
                                                                    title={t.save}
                                                                >
                                                                    <Check size={14} />
                                                                </button>
                                                                <button
                                                                    onClick={() => {
                                                                        setEditingHolidayDate(null);
                                                                        setEditHolidayError(null);
                                                                    }}
                                                                    className="p-1.5 bg-[#EBEFF3] text-[#53657D] rounded hover:bg-[#C9D3DF]"
                                                                    title={t.cancel_btn}
                                                                >
                                                                    <X size={14} />
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div className="flex items-center justify-center gap-1">
                                                                <button
                                                                    onClick={() => startEditHoliday(item.dateStr, item.label)}
                                                                    title={t.edit_class}
                                                                    className="p-1.5 bg-[#0081D5]/10 hover:bg-[#0081D5]/20 text-[#0081D5] rounded transition-colors"
                                                                >
                                                                    <Pencil size={14} />
                                                                </button>
                                                                <button
                                                                    onClick={() => {
                                                                        onDeleteHolidays([item.dateStr]);
                                                                        setSelectedHolidays(prev => {
                                                                            const next = new Set(prev);
                                                                            next.delete(item.dateStr);
                                                                            return next;
                                                                        });
                                                                    }}
                                                                    title={t.delete}
                                                                    className="p-1.5 bg-[#D1335B]/10 hover:bg-[#D1335B]/20 text-[#D1335B] rounded transition-colors"
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            </div>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {unifiedHolidayList.length === 0 && (
                                <div className="p-8 text-center text-sm text-[#8393A7]">
                                    {holidaySearch ? `${t.no_results} "${holidaySearch}".` : t.no_personal_holidays}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* CLIENTS TAB */}
                {activeTab === 'clients' && (
                    <ClientManager
                        clients={clients}
                        appointments={appointments}
                        effectiveHolidays={effectiveHolidays}
                        academicYearStart={academicYearStart}
                        messageTemplate={messageTemplate}
                        onUpsertClient={onUpsertClient || (() => {})}
                        onDeleteClient={onDeleteClient || (() => {})}
                        onShowToast={onShowToast}
                        lang={lang}
                    />
                )}

                {/* Floating Batch Action Bar (Classes Tab) */}
                {activeTab === 'classes' && selectedIds.size > 0 && (
                    <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 bg-[#374355] text-white px-5 py-3 rounded-full shadow-xl flex items-center gap-4 z-50 no-print">
                        <div className="font-bold text-sm whitespace-nowrap">
                            {selectedIds.size} {t.selected}
                        </div>
                        <div className="h-4 w-px bg-[#53657D]"></div>
                        <button onClick={handleBatchPrint} className="flex items-center gap-1.5 hover:text-[#60b6f5] text-xs font-bold whitespace-nowrap">
                            <Printer size={15} /> {t.print_group}
                        </button>
                        <button onClick={handleBatchICal} className="flex items-center gap-1.5 hover:text-[#60b6f5] text-xs font-bold whitespace-nowrap">
                            <Calendar size={15} /> {t.export_ical_sel}
                        </button>
                        {confirmBulkDelete ? (
                            <div className="flex items-center gap-1.5 bg-[#D1335B] px-3 py-1 rounded-full">
                                <span className="text-xs font-bold">{t.confirm_delete}</span>
                                <button onClick={handleBatchDeleteClasses} className="text-xs font-extrabold underline ml-1">
                                    {t.confirm_btn}
                                </button>
                                <button onClick={() => setConfirmBulkDelete(false)} className="ml-1 opacity-80 hover:opacity-100">
                                    <X size={13} />
                                </button>
                            </div>
                        ) : (
                            <button onClick={() => setConfirmBulkDelete(true)} className="flex items-center gap-1.5 text-[#ff8aa8] hover:text-white text-xs font-bold whitespace-nowrap">
                                <Trash2 size={15} /> {t.delete_selected}
                            </button>
                        )}
                        <button
                            onClick={() => { setSelectedIds(new Set()); setConfirmBulkDelete(false); }}
                            className="ml-1 bg-[#53657D] hover:bg-[#8393A7] rounded-full p-1"
                            title={t.clear_btn}
                        >
                            <X size={13} />
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};