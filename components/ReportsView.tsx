import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Appointment, PersonalHolidays, CalendarEvent, CalendarEventCategory, ClientProfile, Language } from '../types';
import { Logic } from '../utils/helpers';
import { CONSTANTS } from '../constants';
import { ClientManager } from './ClientManager';
import { MiniCalendarDatePicker } from './MiniCalendarDatePicker';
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
    Building2,
    SlidersHorizontal,
    MoreHorizontal,
    ArrowUpDown,
    RotateCcw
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
    onBulkUpdateAppointments?: (updated: Appointment[]) => void;
    onShowToast?: (msg: string, type?: 'success' | 'error') => void;
    onPrintGroup: (appts: Appointment[]) => void;
    onOpenPdfExport?: (appts: Appointment[], client?: ClientProfile) => void;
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
    onBulkUpdateAppointments,
    onShowToast,
    onPrintGroup,
    onOpenPdfExport,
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
    const [openMenuRowId, setOpenMenuRowId] = useState<string | null>(null);
    const [isFiltersOpen, setIsFiltersOpen] = useState(false);
    const filtersRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!isFiltersOpen && !openMenuRowId) return;
        const onDown = (e: MouseEvent) => {
            const target = e.target as Node;
            if (isFiltersOpen && !filtersRef.current?.contains(target)) {
                setIsFiltersOpen(false);
            }
            if (openMenuRowId && !(target as HTMLElement)?.closest?.('[data-row-menu]')) {
                setOpenMenuRowId(null);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setIsFiltersOpen(false);
                setOpenMenuRowId(null);
            }
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [isFiltersOpen, openMenuRowId]);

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
            Logic.formatScheduleTimeSummary(d, lang),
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

    const handleBatchPdf = () => {
        const selected = appointments.filter(a => selectedIds.has(a.id));
        if (selected.length === 0) return;
        if (onOpenPdfExport) onOpenPdfExport(selected);
        else Logic.generateGroupPDF(selected, effectiveHolidays, academicYearStart, { lang });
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

    const reportsSecondaryFilterCount =
        (filterTag !== 'all' ? 1 : 0) +
        (filterClient !== 'all' ? 1 : 0);

    return (
        <div className="flex-1 min-h-0 p-3 sm:p-5 lg:p-6 bg-slate-50 overflow-y-auto">
            <div className="max-w-[1600px] mx-auto pb-20">
                {/* Two-Row Page Header */}
                <div className="mb-5 no-print space-y-4">
                    {/* Row 1: Title + neutral summary pills | Primary Actions */}
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                        <div>
                            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{t.data_reports}</h2>
                            <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                <span className="text-xs text-slate-500">
                                    {Logic.formatAcademicYearHeader(academicYearStart, lang)}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-700 text-[11px] font-medium tabular-nums">
                                    {appointments.length} {t.active_classes}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-700 text-[11px] font-medium tabular-nums">
                                    {clients.length} {t.clients_tab}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-700 text-[11px] font-medium tabular-nums">
                                    {Object.keys(personalHolidays).length + events.length} {t.holidays_events_tab}
                                </span>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                            <button
                                type="button"
                                onClick={onAddClass}
                                className="px-3.5 py-2 bg-[#0081D5] text-white rounded-lg text-xs font-semibold shadow-sm hover:bg-[#0070ba] flex items-center gap-1.5 whitespace-nowrap transition-colors"
                            >
                                <Plus size={14} strokeWidth={2.5} /> {t.add_class}
                            </button>
                            {onOpenWizard && (
                                <button
                                    type="button"
                                    onClick={onOpenWizard}
                                    className="px-3.5 py-2 bg-white text-slate-700 border border-slate-200 rounded-lg text-xs font-medium hover:bg-slate-50 hover:border-slate-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                                >
                                    <Wand2 size={14} className="text-slate-500" /> {t.scheduling_wizard}
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Row 2: Underline Tabs */}
                    <div className="border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
                        <button
                            type="button"
                            onClick={() => setActiveTab('classes')}
                            className={`flex items-center gap-1.5 pb-2.5 px-1 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${activeTab === 'classes' ? 'border-[#0081D5] text-[#0081D5] font-semibold' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
                        >
                            <BookOpen size={14} /> {t.classes_tab} ({appointments.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('clients')}
                            className={`flex items-center gap-1.5 pb-2.5 px-1 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${activeTab === 'clients' ? 'border-[#0081D5] text-[#0081D5] font-semibold' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
                        >
                            <Building2 size={14} /> {t.clients_tab} ({clients.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('holidays')}
                            className={`flex items-center gap-1.5 pb-2.5 px-1 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${activeTab === 'holidays' ? 'border-[#0081D5] text-[#0081D5] font-semibold' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
                        >
                            <CalendarOff size={14} /> {t.holidays_events_tab} ({Object.keys(personalHolidays).length + events.length})
                        </button>
                    </div>

                    {/* Streamlined Filter Row (Classes Tab) */}
                    {activeTab === 'classes' && (
                        <div className="flex flex-wrap items-center gap-2.5">
                            <div className="relative flex-1 min-w-[200px] max-w-md">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                                <input
                                    type="text"
                                    placeholder={t.filter_placeholder}
                                    value={filterText}
                                    onChange={(e) => setFilterText(e.target.value)}
                                    className="w-full pl-9 pr-8 py-2 border border-slate-200 rounded-lg bg-white text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#0081D5] focus:ring-2 focus:ring-[#0081D5]/20 outline-none"
                                />
                                {filterText && (
                                    <button
                                        type="button"
                                        onClick={() => setFilterText('')}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                    >
                                        <X size={13} />
                                    </button>
                                )}
                            </div>

                            <select
                                value={filterDay}
                                onChange={(e) => setFilterDay(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                                className={`px-3 py-2 border rounded-lg text-xs font-medium outline-none cursor-pointer focus:border-[#0081D5] ${filterDay !== 'all' ? 'bg-[#0081D5]/5 border-[#0081D5]/40 text-[#0081D5]' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'}`}
                            >
                                <option value="all">{t.all_days}</option>
                                {(lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS).map((dayName, idx) => (
                                    <option key={idx} value={idx}>{dayName}</option>
                                ))}
                            </select>

                            {/* Consolidated Filters (N) Popover */}
                            <div className="relative" ref={filtersRef}>
                                <button
                                    type="button"
                                    onClick={() => setIsFiltersOpen(v => !v)}
                                    className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                                        reportsSecondaryFilterCount > 0 || isFiltersOpen
                                            ? 'border-[#0081D5]/40 bg-[#0081D5]/5 text-[#0081D5]'
                                            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                                    }`}
                                >
                                    <SlidersHorizontal size={13} />
                                    <span>{lang === 'ja' ? 'フィルター' : 'Filters'}</span>
                                    {reportsSecondaryFilterCount > 0 && (
                                        <span className="px-1.5 rounded-full bg-[#0081D5] text-white text-[10px] font-bold tabular-nums leading-4">
                                            {reportsSecondaryFilterCount}
                                        </span>
                                    )}
                                </button>

                                {isFiltersOpen && (
                                    <div className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-72 bg-white rounded-xl shadow-lg border border-slate-200 p-4 z-30 space-y-3.5 text-xs">
                                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                                            <span className="font-semibold text-slate-900">{lang === 'ja' ? 'フィルター' : 'Secondary Filters'}</span>
                                            {reportsSecondaryFilterCount > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => { setFilterTag('all'); setFilterClient('all'); }}
                                                    className="text-[11px] font-medium text-rose-600 hover:underline flex items-center gap-1"
                                                >
                                                    <RotateCcw size={11} /> {t.clear_btn}
                                                </button>
                                            )}
                                        </div>

                                        <div>
                                            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 mb-1">
                                                <Tag size={11} className="text-slate-400" /> {t.all_tags}
                                            </label>
                                            <select
                                                value={filterTag}
                                                onChange={(e) => setFilterTag(e.target.value)}
                                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800 outline-none focus:border-[#0081D5]"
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
                                            <div>
                                                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 mb-1">
                                                    <Building2 size={11} className="text-slate-400" /> {t.client_all_filter}
                                                </label>
                                                <select
                                                    value={filterClient}
                                                    onChange={(e) => setFilterClient(e.target.value)}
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
                                    </div>
                                )}
                            </div>

                            {/* Sort Dropdown */}
                            <div className="relative flex items-center">
                                <ArrowUpDown size={13} className="absolute left-2.5 text-slate-400 pointer-events-none" />
                                <select
                                    value={sortConfig ? `${sortConfig.key}_${sortConfig.direction}` : 'default'}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        if (val === 'default') setSortConfig(null);
                                        else {
                                            const [key, dir] = val.split('_') as [SortKey, 'asc' | 'desc'];
                                            setSortConfig({ key, direction: dir });
                                        }
                                    }}
                                    aria-label="Sort classes"
                                    className="pl-7 pr-3 py-2 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-700 hover:border-slate-300 outline-none cursor-pointer focus:border-[#0081D5]"
                                >
                                    <option value="default">{lang === 'ja' ? '並び替え: デフォルト' : 'Sort: Default'}</option>
                                    <option value="title_asc">{lang === 'ja' ? '名前 A–Z' : 'Title A–Z'}</option>
                                    <option value="title_desc">{lang === 'ja' ? '名前 Z–A' : 'Title Z–A'}</option>
                                    <option value="scheduled_desc">{lang === 'ja' ? '予定数 (多い順)' : 'Scheduled (High–Low)'}</option>
                                    <option value="scheduled_asc">{lang === 'ja' ? '予定数 (少ない順)' : 'Scheduled (Low–High)'}</option>
                                    <option value="studentCount_desc">{lang === 'ja' ? '生徒数 (多い順)' : 'Students (High–Low)'}</option>
                                </select>
                            </div>
                        </div>
                    )}
                </div>

                {/* CLASSES TAB */}
                {activeTab === 'classes' && (
                    <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
                        <div className="lg:col-span-3">
                            <div className="bg-white rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] border border-slate-200 overflow-hidden">
                                <div className="px-5 py-4 border-b border-slate-100 flex justify-between items-center print-header">
                                    <div>
                                        <div className="font-brand font-medium text-[#0081D5] text-lg hidden print:block">Yearly Scheduler for Tutors</div>
                                        <h1 className="text-base sm:text-lg font-semibold text-slate-900">{t.ann_overview}</h1>
                                        <p className="text-xs text-slate-500 mt-0.5">{Logic.formatAcademicYearHeader(academicYearStart, lang)}</p>
                                    </div>
                                    <div className="hidden print:block text-right">
                                        <div className="text-2xl font-bold text-slate-900 tabular-nums">{totals.lessons}</div>
                                        <div className="text-xs text-slate-500">{t.lessons}</div>
                                    </div>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-sm">
                                        <thead className="bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider border-b border-slate-200 text-[11px]">
                                            <tr>
                                                <th className="px-4 py-3 w-10 text-center no-print">
                                                    <input
                                                        type="checkbox"
                                                        checked={selectedIds.size === data.length && data.length > 0}
                                                        onChange={() => {
                                                            if (selectedIds.size === data.length) setSelectedIds(new Set());
                                                            else setSelectedIds(new Set(data.map(a => a.id)));
                                                            setConfirmBulkDelete(false);
                                                        }}
                                                        className="rounded border-slate-300 text-[#0081D5] focus:ring-[#0081D5]"
                                                    />
                                                </th>
                                                <th className="px-4 py-3 cursor-pointer hover:text-slate-800 group transition-colors" onClick={() => handleSort('title')}>
                                                    <div className="flex items-center">{t.class_title} <SortIcon columnKey="title" /></div>
                                                </th>
                                                <th className="px-4 py-3 cursor-pointer hover:text-slate-800 group transition-colors" onClick={() => handleSort('tags')}>
                                                    <div className="flex items-center">{t.tags_label} <SortIcon columnKey="tags" /></div>
                                                </th>
                                                <th className="px-4 py-3">{t.schedule}</th>
                                                <th className="px-3 py-3 text-center cursor-pointer hover:text-slate-800 group transition-colors" onClick={() => handleSort('studentCount')}>
                                                    <div className="flex items-center justify-center">{t.students} <SortIcon columnKey="studentCount" /></div>
                                                </th>
                                                <th className="px-3 py-3 text-center cursor-pointer hover:text-slate-800 group transition-colors whitespace-nowrap" onClick={() => handleSort('scheduled')}>
                                                    <div className="flex items-center justify-center">{t.target} / {t.sched} <SortIcon columnKey="scheduled" /></div>
                                                </th>
                                                <th className="px-4 py-3 text-right no-print">{t.actions}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {data.map(row => {
                                                const dayLabels = (row.daysOfWeek || [])
                                                    .map(d => (lang === 'ja' ? CONSTANTS.DAYS_JP[d] : CONSTANTS.DAYS[d]))
                                                    .join(', ');
                                                const isConfirming = confirmDeleteId === row.id;
                                                const isMet = row.scheduled === row.targetLessons;
                                                const isOver = row.scheduled > row.targetLessons;

                                                return (
                                                    <React.Fragment key={row.id}>
                                                        <tr className={`hover:bg-slate-50/80 transition-colors print-break-inside-avoid ${selectedIds.has(row.id) ? 'bg-[#0081D5]/[0.04]' : ''}`}>
                                                            <td className="px-4 py-3 text-center no-print">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={selectedIds.has(row.id)}
                                                                    onChange={() => toggleSelection(row.id)}
                                                                    className="rounded border-slate-300 text-[#0081D5] focus:ring-[#0081D5]"
                                                                />
                                                            </td>
                                                            <td className="px-4 py-3 cursor-pointer" onClick={() => toggleRow(row.id)}>
                                                                <div className="flex items-center gap-2">
                                                                    <div className={`transition-transform duration-200 ${expandedRowId === row.id ? 'rotate-90' : ''} text-slate-300`}>
                                                                        <ChevronRight size={14} />
                                                                    </div>
                                                                    <div>
                                                                        <div className="font-semibold text-slate-900 hover:text-[#0081D5] text-sm transition-colors">{row.title || t.new_lesson}</div>
                                                                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                                                            {row.location && <span className="text-xs text-slate-500">{row.location}</span>}
                                                                            {row.clientId && clientMap.get(row.clientId) && (() => {
                                                                                const cl = clientMap.get(row.clientId)!;
                                                                                return (
                                                                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                                                                                        <Building2 size={9} /> {cl.name}
                                                                                    </span>
                                                                                );
                                                                            })()}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td className="px-4 py-3">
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
                                                                                className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200/80 text-[10px] font-medium transition-colors"
                                                                            >
                                                                                #{tag}
                                                                            </button>
                                                                        ))
                                                                    ) : (
                                                                        <span className="text-[11px] text-slate-300">—</span>
                                                                    )}
                                                                    {row.tags && row.tags.length > 3 && (
                                                                        <span className="text-[10px] text-slate-400 font-medium self-center">
                                                                            +{row.tags.length - 3}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </td>
                                                            <td className="px-4 py-3">
                                                                <div className="flex flex-col">
                                                                    <span className="text-xs font-medium text-slate-800">{dayLabels} • {row.frequency}</span>
                                                                    <span className="text-xs text-slate-500 tabular-nums">{Logic.formatScheduleTimeSummary(row, lang)} • {row.durationMinutes}m</span>
                                                                </div>
                                                            </td>
                                                            <td className="px-3 py-3 text-center">
                                                                <span className="bg-slate-100 px-2.5 py-0.5 rounded-full text-xs font-medium text-slate-600 tabular-nums">{row.studentCount}</span>
                                                            </td>
                                                            <td className="px-3 py-3 text-center">
                                                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums whitespace-nowrap ${isMet ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70' : isOver ? 'bg-rose-50 text-rose-700 border border-rose-200/70' : 'bg-amber-50 text-amber-700 border border-amber-200/70'}`}>
                                                                    {row.scheduled} / {row.targetLessons}
                                                                </span>
                                                            </td>
                                                            <td className="px-4 py-3 text-right no-print">
                                                                {isConfirming ? (
                                                                    <div className="flex items-center justify-end gap-1.5">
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
                                                                            className="px-2.5 py-1 bg-rose-600 text-white rounded-md text-xs font-semibold hover:bg-rose-700"
                                                                        >
                                                                            {t.confirm_btn}
                                                                        </button>
                                                                        <button
                                                                            onClick={() => setConfirmDeleteId(null)}
                                                                            className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-md text-xs font-medium hover:bg-slate-200"
                                                                        >
                                                                            {t.cancel_btn}
                                                                        </button>
                                                                    </div>
                                                                ) : (
                                                                    <div className="relative inline-flex items-center justify-end gap-1.5" data-row-menu>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => onEditClass(row)}
                                                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 text-slate-700 rounded-lg text-xs font-medium transition-colors"
                                                                        >
                                                                            <Pencil size={12} className="text-slate-500" />
                                                                            <span>{lang === 'ja' ? '編集' : 'Edit'}</span>
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setOpenMenuRowId(prev => prev === row.id ? null : row.id)}
                                                                            aria-label={t.actions}
                                                                            className={`p-1.5 bg-white border rounded-lg text-slate-600 transition-colors ${openMenuRowId === row.id ? 'border-[#0081D5]/40 bg-[#0081D5]/5 text-[#0081D5]' : 'border-slate-200 hover:bg-slate-50 hover:border-slate-300'}`}
                                                                        >
                                                                            <MoreHorizontal size={14} />
                                                                        </button>

                                                                        {openMenuRowId === row.id && (
                                                                            <div className="absolute right-0 top-full mt-1 w-48 bg-white rounded-xl shadow-lg border border-slate-200 py-1 z-30 text-left text-xs">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => { setOpenMenuRowId(null); onDuplicateClass(row); }}
                                                                                    className="w-full px-3 py-2 flex items-center gap-2 text-slate-700 hover:bg-slate-50"
                                                                                >
                                                                                    <Copy size={13} className="text-slate-400" /> {t.duplicate_class}
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={(e) => { handleRowLineCopy(e, row); setOpenMenuRowId(null); }}
                                                                                    className="w-full px-3 py-2 flex items-center gap-2 text-slate-700 hover:bg-slate-50"
                                                                                >
                                                                                    {lineCopied === row.id ? <Check size={13} className="text-emerald-600" /> : <Smartphone size={13} className="text-slate-400" />}
                                                                                    <span>{t.copy_line}</span>
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={(e) => { handleRowICal(e, row); setOpenMenuRowId(null); }}
                                                                                    className="w-full px-3 py-2 flex items-center gap-2 text-slate-700 hover:bg-slate-50"
                                                                                >
                                                                                    <Calendar size={13} className="text-slate-400" /> {t.dl_ical}
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={(e) => { handleRowPrint(e, row); setOpenMenuRowId(null); }}
                                                                                    className="w-full px-3 py-2 flex items-center gap-2 text-slate-700 hover:bg-slate-50"
                                                                                >
                                                                                    <Printer size={13} className="text-slate-400" /> {t.print_report}
                                                                                </button>
                                                                                <div className="my-1 border-t border-slate-100" />
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => { setOpenMenuRowId(null); setConfirmDeleteId(row.id); }}
                                                                                    className="w-full px-3 py-2 flex items-center gap-2 text-rose-600 hover:bg-rose-50"
                                                                                >
                                                                                    <Trash2 size={13} /> {t.delete}
                                                                                </button>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </td>
                                                        </tr>
                                                        {expandedRowId === row.id && (
                                                            <tr className="bg-slate-50/70">
                                                                <td colSpan={7} className="px-6 py-4 border-b border-slate-200">
                                                                    {row.tags && row.tags.length > 0 && (
                                                                        <div className="ml-6 mb-3 flex flex-wrap items-center gap-1.5">
                                                                            <span className="font-semibold text-slate-500 text-[11px] uppercase tracking-wide flex items-center gap-1 mr-1">
                                                                                <Tag size={11} /> {t.tags_label}:
                                                                            </span>
                                                                            {row.tags.map(tag => (
                                                                                <span
                                                                                    key={tag}
                                                                                    className="bg-white border border-slate-200 text-slate-600 px-2 py-0.5 rounded text-xs font-medium"
                                                                                >
                                                                                    #{tag}
                                                                                </span>
                                                                            ))}
                                                                        </div>
                                                                    )}
                                                                    <div className="ml-6 grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                                                                        <div>
                                                                            <div className="font-semibold text-slate-600 text-[11px] uppercase tracking-wide mb-1.5">{t.roster}</div>
                                                                            <div className="flex flex-wrap gap-1.5">
                                                                                {row.roster && row.roster.length > 0 ? (
                                                                                    row.roster.map((student, idx) => (
                                                                                        <div key={idx} className="bg-white border border-slate-200 text-slate-700 px-2.5 py-0.5 rounded-full text-xs flex items-center gap-1">
                                                                                            <User size={11} className="text-slate-400" /> {student}
                                                                                        </div>
                                                                                    ))
                                                                                ) : (
                                                                                    <span className="text-slate-400 italic text-xs">{t.no_students}</span>
                                                                                )}
                                                                            </div>
                                                                        </div>

                                                                        <div>
                                                                            <div className="font-semibold text-slate-600 text-[11px] uppercase tracking-wide mb-1.5">{t.materials}</div>
                                                                            <div className="flex flex-wrap gap-1.5">
                                                                                {row.textbooks && row.textbooks.length > 0 ? (
                                                                                    row.textbooks.map((book, idx) => (
                                                                                        <div key={idx} className="bg-white border border-slate-200 text-slate-700 px-2.5 py-0.5 rounded-full text-xs flex items-center gap-1">
                                                                                            <Book size={11} className="text-slate-400" /> {book}
                                                                                        </div>
                                                                                    ))
                                                                                ) : (
                                                                                    <span className="text-slate-400 italic text-xs">{t.no_materials}</span>
                                                                                )}
                                                                            </div>
                                                                        </div>

                                                                        <div className="flex flex-col gap-2 md:items-end">
                                                                            <div className="text-xs text-slate-600 md:text-right">
                                                                                <div className="font-semibold uppercase tracking-wide text-[11px] mb-1">{t.exceptions}</div>
                                                                                <div className="flex flex-wrap gap-1.5 md:justify-end tabular-nums">
                                                                                    <span className="bg-white border border-rose-200 text-rose-700 px-2 py-0.5 rounded text-[11px] font-medium">
                                                                                        {row.excludedDates?.length || 0} {t.canceled_short}
                                                                                    </span>
                                                                                    <span className="bg-white border border-emerald-200 text-emerald-700 px-2 py-0.5 rounded text-[11px] font-medium">
                                                                                        {row.additionalDates?.length || 0} {t.extra_short}
                                                                                    </span>
                                                                                    <span className="bg-white border border-slate-200 text-slate-600 px-2 py-0.5 rounded text-[11px] font-medium">
                                                                                        {row.substituteDates?.length || 0} {t.sub_short}
                                                                                    </span>
                                                                                </div>
                                                                            </div>
                                                                            <button
                                                                                onClick={() => onEditClass(row)}
                                                                                className="px-3 py-1.5 bg-[#0081D5] text-white rounded-lg text-xs font-semibold hover:bg-[#0070ba] flex items-center gap-1.5"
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
                                    <div className="p-10 text-center text-slate-400 space-y-3 text-sm">
                                        <div>{filterText || filterDay !== 'all' || filterTag !== 'all' ? `${t.no_results} "${filterText || filterTag}".` : `${t.empty_year_title} ${yearLabel}`}</div>
                                        <button
                                            onClick={onAddClass}
                                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0081D5] text-white rounded-lg text-xs font-semibold hover:bg-[#0070ba]"
                                        >
                                            <Plus size={14} /> {t.add_class}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Right Column: Unified White KPI Cards & Export Actions */}
                        <div className="space-y-4 no-print">
                            <div className="bg-white p-5 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] border border-slate-200">
                                <div className="flex items-center justify-between mb-3">
                                    <h3 className="font-medium text-slate-500 text-xs">{t.active_classes}</h3>
                                    <Calendar size={15} className="text-slate-400" />
                                </div>
                                <div className="text-3xl font-bold text-slate-900 tabular-nums">{totals.classes}</div>
                                <p className="text-xs text-slate-400 mt-1">{Logic.formatAcademicYearHeader(academicYearStart, lang)}</p>
                            </div>

                            <div className="bg-white p-5 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] border border-slate-200">
                                <div className="flex items-center justify-between mb-3">
                                    <h3 className="font-medium text-slate-500 text-xs">{t.students}</h3>
                                    <Users size={15} className="text-slate-400" />
                                </div>
                                <div className="text-3xl font-bold text-slate-900 tabular-nums">{totals.students}</div>
                                <p className="text-xs text-slate-400 mt-1">{lang === 'ja' ? '登録生徒数' : 'Registered students'}</p>
                            </div>

                            <div className="bg-white p-5 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] border border-slate-200">
                                <div className="flex items-center justify-between mb-3">
                                    <h3 className="font-medium text-slate-500 text-xs">{t.lessons}</h3>
                                    <Check size={15} className="text-slate-400" />
                                </div>
                                <div className="text-3xl font-bold text-slate-900 tabular-nums">{totals.lessons}</div>
                                <p className="text-xs text-slate-400 mt-1">{lang === 'ja' ? '年間予定レッスン数' : 'Annual lesson count'}</p>
                            </div>

                            {/* Unified White Export & Actions Card */}
                            <div className="bg-white rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] border border-slate-200">
                                <h3 className="font-semibold text-sm text-slate-900 mb-3.5">{t.export_actions}</h3>
                                <div className="space-y-2.5">
                                    <button
                                        type="button"
                                        onClick={handleICalAll}
                                        className="w-full bg-white hover:bg-[#0081D5]/5 text-[#0081D5] border border-[#0081D5]/40 hover:border-[#0081D5] px-3.5 py-2.5 rounded-lg flex items-center justify-between text-xs font-semibold transition-colors"
                                    >
                                        <span className="flex items-center gap-2"><Calendar size={14} /> {t.dl_ical}</span>
                                        <Download size={13} className="opacity-70" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleGlobalLineCopy}
                                        className="w-full bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 hover:border-emerald-400 px-3.5 py-2.5 rounded-lg flex items-center justify-between text-xs font-semibold transition-colors"
                                    >
                                        <span className="flex items-center gap-2"><Smartphone size={14} /> {globalLineCopied ? t.copied : t.copy_line}</span>
                                        {globalLineCopied && <Check size={13} />}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleExportCSV}
                                        className="w-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300 px-3.5 py-2.5 rounded-lg flex items-center justify-between text-xs font-semibold transition-colors"
                                    >
                                        <span className="flex items-center gap-2"><FileText size={14} className="text-slate-500" /> {t.export_csv}</span>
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
                                        <div className="sm:col-span-4">
                                            <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.wizard_date_window}</label>
                                            <MiniCalendarDatePicker
                                                mode="range"
                                                startDate={eventStartDate}
                                                endDate={eventEndDate || eventStartDate}
                                                minDate={yearMinDate}
                                                maxDate={yearMaxDate}
                                                academicYearStart={academicYearStart}
                                                lang={lang}
                                                onChange={(start, end) => {
                                                    setEventStartDate(start);
                                                    setEventEndDate(end);
                                                    setEventFormError(null);
                                                }}
                                                className="w-full"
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
                                <div className="sm:col-span-6">
                                    <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.wizard_date_window}</label>
                                    <MiniCalendarDatePicker
                                        mode="range"
                                        startDate={holidayStartDate}
                                        endDate={holidayEndDate || holidayStartDate}
                                        minDate={yearMinDate}
                                        maxDate={yearMaxDate}
                                        academicYearStart={academicYearStart}
                                        lang={lang}
                                        onChange={(start, end) => {
                                            setHolidayStartDate(start);
                                            setHolidayEndDate(end === start ? '' : end);
                                            setHolidayFormError(null);
                                        }}
                                        className="w-full"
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
                                                            <MiniCalendarDatePicker
                                                                mode="single"
                                                                value={editHolidayNewDate}
                                                                minDate={yearMinDate}
                                                                maxDate={yearMaxDate}
                                                                academicYearStart={academicYearStart}
                                                                lang={lang}
                                                                compact
                                                                onChange={(dateStr) => {
                                                                    setEditHolidayNewDate(dateStr);
                                                                    setEditHolidayError(null);
                                                                }}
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
                        onBulkUpdateAppointments={onBulkUpdateAppointments}
                        onShowToast={onShowToast}
                        onOpenPdfExport={onOpenPdfExport}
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
                        <button onClick={handleBatchPdf} className="flex items-center gap-1.5 hover:text-[#60b6f5] text-xs font-bold whitespace-nowrap">
                            <FileText size={15} /> PDF
                        </button>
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