import React, { useMemo, useState } from 'react';
import { Appointment, DayTimeOverride, PersonalHolidays, ClientProfile, Language } from '../types';
import { Logic } from '../utils/helpers';
import { CONSTANTS } from '../constants';
import {
    X,
    Plus,
    Calculator,
    Trash2,
    Palmtree,
    Download,
    Share2,
    Printer,
    Check,
    FileText,
    Book,
    Settings,
    RotateCcw,
    Wand2,
    Tag,
    Palette,
    Building2,
    MapPin,
    ExternalLink,
    Calendar,
    Users,
    CalendarOff,
    CalendarPlus,
    Clock
} from 'lucide-react';
import { WeeksOfMonthPicker } from './WeeksOfMonthPicker';
import { RescheduleDatePanel } from './RescheduleDatePanel';

interface Props {
    appt: Appointment;
    onSave: (a: Appointment) => void;
    onClose: () => void;
    onDelete: (id: string) => void;
    onPrint: (a: Appointment) => void;
    onOpenWizard?: (a: Appointment) => void;
    onOpenPdfExport?: (appts: Appointment[], client?: ClientProfile) => void;
    availableTags?: string[];
    clients?: ClientProfile[];
    allAppointments?: Appointment[];
    personalHolidays: PersonalHolidays;
    academicYearStart: number;
    lang: Language;
    messageTemplate: string;
    onUpdateTemplate: (t: string) => void;
}

const DEFAULT_TAG_PRESETS = ['Group', 'Private', 'Kids', 'Adult', 'Online', 'Exam Prep'];

type ModalTab = 'schedule' | 'people' | 'dates_export';

export const AppointmentModal: React.FC<Props> = ({
    appt, onSave, onClose, onDelete, onPrint, onOpenWizard, onOpenPdfExport, availableTags = [], clients = [], allAppointments = [], personalHolidays, academicYearStart, lang, messageTemplate, onUpdateTemplate
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const [activeTab, setActiveTab] = useState<ModalTab>('schedule');
    const [formData, setFormData] = useState<Appointment>({
        ...appt,
        daysOfWeek: appt.daysOfWeek || [],
        roster: appt.roster || [],
        textbooks: appt.textbooks || [],
        tags: appt.tags || [],
        excludedDates: appt.excludedDates || [],
        additionalDates: appt.additionalDates || [],
        substituteDates: appt.substituteDates || [],
    });
    const [newStudent, setNewStudent] = useState('');
    const [newTextbook, setNewTextbook] = useState('');
    const [newTag, setNewTag] = useState('');
    const [copySuccess, setCopySuccess] = useState(false);
    const [showAdvancedFreq, setShowAdvancedFreq] = useState(!!appt.dayFrequencies && Object.keys(appt.dayFrequencies).length > 0);
    const [showAdvancedTime, setShowAdvancedTime] = useState(!!appt.dayTimes && Object.keys(appt.dayTimes).length > 0);
    const [privacyMode, setPrivacyMode] = useState(false);
    const [exportNotice, setExportNotice] = useState<string | null>(null);
    const [isTemplateEditorOpen, setIsTemplateEditorOpen] = useState(false);
    const [tempTemplate, setTempTemplate] = useState(messageTemplate);

    const scheduledCount = useMemo(
        () => Logic.getAnnualLessonDates(formData, personalHolidays, academicYearStart).length,
        [formData, personalHolidays, academicYearStart]
    );

    const toggleDay = (dayIndex: number) => {
        const currentDays = formData.daysOfWeek || [];
        if (currentDays.includes(dayIndex)) {
            if (currentDays.length > 1) {
                setFormData({ ...formData, daysOfWeek: currentDays.filter(d => d !== dayIndex) });
            }
        } else {
            setFormData({ ...formData, daysOfWeek: [...currentDays, dayIndex].sort() });
        }
    };

    const handleCopy = () => {
        const text = Logic.generateBilingualLineText(formData, personalHolidays, academicYearStart, messageTemplate);
        const fallbackCopy = () => {
            try {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            } catch {
                // Ignore if blocked by browser policy
            }
        };
        if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(text).catch(fallbackCopy);
        } else {
            fallbackCopy();
        }
        setCopySuccess(true);
        setTimeout(() => setCopySuccess(false), 2000);
    };

    const handleDownloadICal = () => {
        const res = Logic.generateICal([formData], personalHolidays, academicYearStart, privacyMode);
        if (!res) {
            setExportNotice(t.export_empty_error);
            setTimeout(() => setExportNotice(null), 3000);
        }
    };

    const handleExportCSV = () => {
        Logic.generateAppointmentCSV(formData, personalHolidays, academicYearStart);
    };

    const handleExportPDF = async () => {
        const client = formData.clientId ? clients.find(c => c.id === formData.clientId) : undefined;
        if (onOpenPdfExport) {
            onOpenPdfExport([formData], client);
            return;
        }
        try {
            const res = await Logic.generatePDF(formData, personalHolidays, academicYearStart, { client, lang });
            if (!res) {
                setExportNotice(t.export_empty_error);
                setTimeout(() => setExportNotice(null), 3000);
            }
        } catch {
            setExportNotice(t.export_empty_error);
            setTimeout(() => setExportNotice(null), 3000);
        }
    };

    const addStudent = () => {
        const trimmed = newStudent.trim();
        if (!trimmed) return;
        setFormData({ ...formData, roster: [...formData.roster, trimmed] });
        setNewStudent('');
    };

    const addTextbook = () => {
        const trimmed = newTextbook.trim();
        if (!trimmed) return;
        setFormData({ ...formData, textbooks: [...(formData.textbooks || []), trimmed] });
        setNewTextbook('');
    };

    const addTag = (raw?: string) => {
        const trimmed = (raw ?? newTag).trim();
        if (!trimmed) return;
        const current = formData.tags || [];
        if (current.some(existing => existing.toLowerCase() === trimmed.toLowerCase())) {
            if (!raw) setNewTag('');
            return;
        }
        setFormData({ ...formData, tags: [...current, trimmed] });
        if (!raw) setNewTag('');
    };

    const removeTag = (tagToRemove: string) => {
        setFormData({ ...formData, tags: (formData.tags || []).filter(tg => tg !== tagToRemove) });
    };

    const handleAddOneOffDate = (dateStr: string, timeOverride?: DayTimeOverride | null) => {
        setFormData(prev => {
            const base: Appointment = {
                ...prev,
                additionalDates: Array.from(new Set([...(prev.additionalDates || []), dateStr])).sort(),
                excludedDates: (prev.excludedDates || []).filter(d => d !== dateStr)
            };
            return timeOverride !== undefined
                ? Logic.setLessonDateTimeOverride(base, dateStr, timeOverride)
                : base;
        });
    };

    const handleRemoveExtraDate = (dateStr: string) => {
        setFormData(prev => {
            const base: Appointment = {
                ...prev,
                additionalDates: (prev.additionalDates || []).filter(d => d !== dateStr)
            };
            return Logic.setLessonDateTimeOverride(base, dateStr, null);
        });
    };

    const handleResetDateTimeOverride = (dateStr: string) => {
        setFormData(prev => Logic.setLessonDateTimeOverride(prev, dateStr, null));
    };

    const handleRestoreExcludedDate = (dateStr: string) => {
        setFormData(prev => ({
            ...prev,
            excludedDates: (prev.excludedDates || []).filter(d => d !== dateStr)
        }));
    };

    const formatChipDate = (dateStr: string) => {
        const dt = Logic.parseLocalDate(dateStr);
        const dayName = (lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS)[dt.getDay()];
        return `${dt.getMonth() + 1}/${dt.getDate()} (${dayName})`;
    };

    const tagSuggestions = Array.from(new Set([...availableTags, ...DEFAULT_TAG_PRESETS]))
        .filter(s => !(formData.tags || []).some(existing => existing.toLowerCase() === s.toLowerCase()))
        .slice(0, 8);

    const extraCount = (formData.additionalDates || []).length;
    const excludedCount = (formData.excludedDates || []).length;
    const dateTimeOverrideEntries = Object.entries(formData.dateTimes || {}).sort(([a], [b]) => a.localeCompare(b));
    const dateTimeCount = dateTimeOverrideEntries.length;
    const peopleCount = formData.roster.length + (formData.textbooks || []).length;

    const resetTemplate = () => setTempTemplate(CONSTANTS.DEFAULT_MESSAGE_TEMPLATE);
    const saveTemplate = () => {
        onUpdateTemplate(tempTemplate);
        setIsTemplateEditorOpen(false);
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 modal-enter">
            {/* Template Editor Overlay */}
            {isTemplateEditorOpen && (
                <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/25 p-4">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6 border border-[#ADB9C9]">
                        <h3 className="font-bold text-[#374355] mb-4 flex items-center gap-2">
                            <Settings size={20} className="text-[#0081D5]" /> {t.template_editor}
                        </h3>
                        <div className="mb-4">
                            <textarea
                                value={tempTemplate}
                                onChange={(e) => setTempTemplate(e.target.value)}
                                className="w-full h-48 border border-[#ADB9C9] rounded p-2 text-sm font-mono bg-gray-50 focus:bg-white focus:ring-2 focus:ring-[#0081D5] outline-none resize-none"
                            />
                            <div className="mt-2 text-xs text-[#8393A7]">
                                <span className="font-bold">Variables:</span>
                                <code className="bg-gray-100 px-1 rounded ml-1">{'{{year}}'}</code>,
                                <code className="bg-gray-100 px-1 rounded ml-1">{'{{title}}'}</code>,
                                <code className="bg-gray-100 px-1 rounded ml-1">{'{{location}}'}</code>,
                                <code className="bg-gray-100 px-1 rounded ml-1">{'{{startTime}}'}</code>,
                                <code className="bg-gray-100 px-1 rounded ml-1">{'{{endTime}}'}</code>,
                                <code className="bg-gray-100 px-1 rounded ml-1">{'{{dates}}'}</code>,
                                <code className="bg-gray-100 px-1 rounded ml-1">{'{{count}}'}</code>
                            </div>
                        </div>
                        <div className="flex justify-between items-center">
                            <button onClick={resetTemplate} className="text-xs text-[#D1335B] flex items-center gap-1 hover:underline">
                                <RotateCcw size={12} /> {t.reset_default}
                            </button>
                            <div className="flex gap-2">
                                <button onClick={() => setIsTemplateEditorOpen(false)} className="px-3 py-1.5 text-sm text-[#53657D] hover:bg-[#EBEFF3] rounded">{t.cancel_btn}</button>
                                <button onClick={saveTemplate} className="px-4 py-1.5 text-sm bg-[#0081D5] text-white rounded hover:bg-[#0081D5]/90">{t.save_template}</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden border border-[#ADB9C9]">
                {/* Header */}
                <div className="px-5 pt-4 pb-3 border-b border-[#EBEFF3] flex-shrink-0">
                    <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0">
                            <h2 className="text-lg font-bold text-[#374355] truncate">
                                {formData.title ? formData.title : t.create_lesson}
                            </h2>
                            <div className="text-xs text-[#53657D] mt-0.5 tabular-nums flex items-center gap-1.5">
                                <span>{Logic.formatAcademicYearHeader(academicYearStart, lang)}</span>
                                <span aria-hidden="true">·</span>
                                <span className={scheduledCount < formData.targetLessons ? 'text-[#d97526] font-bold' : 'text-[#028741] font-bold'}>
                                    {scheduledCount}/{formData.targetLessons} {t.lessons.toLowerCase()}
                                </span>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-[#EBEFF3] transition-colors"
                            aria-label={t.cancel_btn}
                        >
                            <X size={18} />
                        </button>
                    </div>

                    {/* Clean 3-tab navigation */}
                    <div className="grid grid-cols-3 gap-1 p-1 mt-3 bg-[#EBEFF3] rounded-lg">
                        <button
                            type="button"
                            onClick={() => setActiveTab('schedule')}
                            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-bold rounded-md transition-colors whitespace-nowrap ${
                                activeTab === 'schedule' ? 'bg-white text-[#0081D5] shadow-sm' : 'text-[#53657D] hover:text-[#374355]'
                            }`}
                        >
                            <Calendar size={13} />
                            <span>{lang === 'ja' ? 'スケジュール' : 'Schedule'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('people')}
                            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-bold rounded-md transition-colors whitespace-nowrap ${
                                activeTab === 'people' ? 'bg-white text-[#0081D5] shadow-sm' : 'text-[#53657D] hover:text-[#374355]'
                            }`}
                        >
                            <Users size={13} />
                            <span>{lang === 'ja' ? '生徒・タグ' : 'People & Tags'}</span>
                            {peopleCount > 0 && <span className="text-[10px] opacity-70 tabular-nums">({peopleCount})</span>}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('dates_export')}
                            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-bold rounded-md transition-colors whitespace-nowrap ${
                                activeTab === 'dates_export' ? 'bg-white text-[#0081D5] shadow-sm' : 'text-[#53657D] hover:text-[#374355]'
                            }`}
                        >
                            <CalendarPlus size={13} />
                            <span>{lang === 'ja' ? '振替・出力' : 'Dates & Export'}</span>
                            {(extraCount + excludedCount + dateTimeCount) > 0 && (
                                <span className="text-[10px] opacity-70 tabular-nums">({extraCount + excludedCount + dateTimeCount})</span>
                            )}
                        </button>
                    </div>
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                    {activeTab === 'schedule' && (
                        <>
                            <div className="space-y-2.5">
                                <input
                                    type="text"
                                    value={formData.title}
                                    onChange={e => setFormData({ ...formData, title: e.target.value })}
                                    className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#0081D5] outline-none"
                                    placeholder={t.class_title}
                                />
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        value={formData.location}
                                        onChange={e => setFormData({ ...formData, location: e.target.value })}
                                        className="flex-1 min-w-0 border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-[#0081D5] outline-none"
                                        placeholder={t.loc_placeholder}
                                    />
                                    <a
                                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formData.location.trim() || formData.title.trim() || 'Japan')}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={t.maps_lookup_title}
                                        className="px-2.5 border border-[#ADB9C9] rounded-lg bg-[#EBEFF3]/60 hover:bg-[#0081D5]/10 hover:border-[#0081D5] text-[#53657D] hover:text-[#0081D5] flex items-center gap-1 text-xs font-bold whitespace-nowrap transition-colors"
                                    >
                                        <MapPin size={13} />
                                        <span>{t.maps_lookup_btn}</span>
                                        <ExternalLink size={10} />
                                    </a>
                                </div>
                            </div>

                            {clients.length > 0 && (
                                <div>
                                    <label className="text-xs font-bold text-[#8393A7] flex items-center gap-1 mb-1">
                                        <Building2 size={12} /> {t.client_label}
                                    </label>
                                    <select
                                        value={formData.clientId || ''}
                                        onChange={(e) => {
                                            const nextId = e.target.value || undefined;
                                            const matched = nextId ? clients.find(c => c.id === nextId) : undefined;
                                            setFormData(prev => ({
                                                ...prev,
                                                clientId: nextId,
                                                programId: prev.clientId === nextId ? prev.programId : undefined,
                                                location: prev.location || matched?.defaultLocation || '',
                                                color: prev.color || matched?.defaultColor || undefined,
                                                observeSummerVacation: matched?.observeSummerVacation ? true : prev.observeSummerVacation
                                            }));
                                        }}
                                        className="w-full border border-[#ADB9C9] rounded-lg p-2 text-sm bg-white text-[#374355]"
                                    >
                                        <option value="">{t.client_unassigned_label}</option>
                                        {clients.map(c => (
                                            <option key={c.id} value={c.id}>
                                                {c.name} ({c.type === 'in_house' ? t.client_type_in_house : t.client_type_dispatch})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {/* Multi-day Selector */}
                            <div>
                                <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.days_week}</label>
                                <div className="flex gap-1 justify-between">
                                    {(lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS).map((day, idx) => {
                                        const isSelected = (formData.daysOfWeek || []).includes(idx);
                                        return (
                                            <button
                                                type="button"
                                                key={idx}
                                                onClick={() => toggleDay(idx)}
                                                className={`flex-1 text-xs py-2 rounded-lg border transition-colors ${isSelected ? 'bg-[#0081D5] text-white border-[#0081D5] font-bold shadow-sm' : 'bg-white text-[#53657D] border-[#ADB9C9] hover:bg-[#EBEFF3]'}`}
                                            >
                                                {day}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Time & Duration */}
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.start_time}</label>
                                    <input
                                        type="time"
                                        value={`${String(formData.startHour).padStart(2, '0')}:${String(formData.startMinute).padStart(2, '0')}`}
                                        onChange={e => {
                                            const [h, m] = e.target.value.split(':').map(Number);
                                            if (!isNaN(h) && !isNaN(m)) setFormData({ ...formData, startHour: h, startMinute: m });
                                        }}
                                        className="w-full border border-[#ADB9C9] rounded-lg p-2 text-sm tabular-nums"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.duration}</label>
                                    <input
                                        type="number"
                                        step="5"
                                        min="5"
                                        value={formData.durationMinutes}
                                        onChange={e => setFormData({ ...formData, durationMinutes: Math.max(5, parseInt(e.target.value, 10) || 45) })}
                                        className="w-full border border-[#ADB9C9] rounded-lg p-2 text-sm tabular-nums"
                                    />
                                </div>
                            </div>

                            {/* Per-Day Time Override */}
                            {formData.daysOfWeek.length > 1 && (
                                <div className="bg-[#0081D5]/5 p-3 rounded-lg border border-[#0081D5]/20">
                                    <div className="flex justify-between items-center">
                                        <span className="font-bold text-[#53657D] text-xs">{t.per_day_time}</span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (showAdvancedTime) {
                                                    setFormData(prev => ({ ...prev, dayTimes: undefined }));
                                                    setShowAdvancedTime(false);
                                                } else {
                                                    const seeded: Record<number, { startHour: number; startMinute: number; durationMinutes?: number }> = {};
                                                    formData.daysOfWeek.forEach(d => {
                                                        const eff = Logic.getEffectiveTime(formData, d);
                                                        seeded[d] = { startHour: eff.startHour, startMinute: eff.startMinute, durationMinutes: eff.durationMinutes };
                                                    });
                                                    setFormData(prev => ({ ...prev, dayTimes: seeded }));
                                                    setShowAdvancedTime(true);
                                                }
                                            }}
                                            className="text-[#0081D5] text-xs font-bold hover:underline"
                                        >
                                            {showAdvancedTime ? t.same_time_all_days : t.customize}
                                        </button>
                                    </div>
                                    {showAdvancedTime && (
                                        <div className="mt-2.5 space-y-2">
                                            {[...formData.daysOfWeek].sort((a, b) => a - b).map(d => {
                                                const eff = Logic.getEffectiveTime(formData, d);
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
                                                                setFormData(prev => ({
                                                                    ...prev,
                                                                    dayTimes: {
                                                                        ...(prev.dayTimes || {}),
                                                                        [d]: { startHour: h, startMinute: m, durationMinutes: eff.durationMinutes }
                                                                    }
                                                                }));
                                                            }}
                                                            className="text-xs border border-[#ADB9C9] rounded px-2 py-1.5 flex-1 bg-white text-[#374355] tabular-nums"
                                                        />
                                                        <input
                                                            type="number"
                                                            step={5}
                                                            min={5}
                                                            value={eff.durationMinutes}
                                                            onChange={e => {
                                                                const dur = Math.max(5, parseInt(e.target.value, 10) || formData.durationMinutes);
                                                                setFormData(prev => ({
                                                                    ...prev,
                                                                    dayTimes: {
                                                                        ...(prev.dayTimes || {}),
                                                                        [d]: { startHour: eff.startHour, startMinute: eff.startMinute, durationMinutes: dur }
                                                                    }
                                                                }));
                                                            }}
                                                            className="text-xs border border-[#ADB9C9] rounded px-2 py-1.5 w-16 bg-white text-[#374355] text-right tabular-nums"
                                                            title={t.duration}
                                                        />
                                                        <span className="text-[11px] text-[#8393A7]">m</span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Weeks of the Month Selector */}
                            <div>
                                <WeeksOfMonthPicker
                                    selectedWeeks={Logic.getEffectiveWeeksOfMonth({
                                        frequency: formData.frequency,
                                        weeksOfMonth: formData.weeksOfMonth
                                    })}
                                    onChange={(nextWeeks) => {
                                        const sorted = [...nextWeeks].sort((a, b) => a - b);
                                        const key = sorted.join(',');
                                        const nextFreq = Logic.frequencyFromWeeks(sorted);
                                        const isPreset = key === '1,2,3,4,5' || key === '1,3' || key === '2,4' || key === '1';
                                        setFormData(prev => ({
                                            ...prev,
                                            frequency: nextFreq,
                                            weeksOfMonth: isPreset ? undefined : sorted
                                        }));
                                    }}
                                    lang={lang}
                                    showOverrideHint={showAdvancedFreq && !!formData.dayFrequencies && Object.keys(formData.dayFrequencies).length > 0}
                                />

                                {formData.daysOfWeek.length > 1 && (
                                    <div className="mt-2 bg-[#0081D5]/5 p-3 rounded-lg border border-[#0081D5]/20">
                                        <div className="flex justify-between items-center mb-1">
                                            <span className="font-bold text-[#53657D] text-xs">{t.per_day_freq}</span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (showAdvancedFreq) {
                                                        setFormData({ ...formData, dayFrequencies: undefined });
                                                    }
                                                    setShowAdvancedFreq(!showAdvancedFreq);
                                                }}
                                                className="text-[#0081D5] text-xs font-bold hover:underline"
                                            >
                                                {showAdvancedFreq ? t.reset_global : t.customize}
                                            </button>
                                        </div>
                                        {showAdvancedFreq && (
                                            <div className="space-y-2 mt-2">
                                                {formData.daysOfWeek.map(d => (
                                                    <div key={d} className="flex items-center justify-between gap-2">
                                                        <span className="text-xs font-bold text-[#8393A7] w-12">{lang === 'ja' ? CONSTANTS.DAYS_JP[d] : CONSTANTS.DAYS[d]}</span>
                                                        <select
                                                            value={(formData.dayFrequencies && formData.dayFrequencies[d]) || formData.frequency}
                                                            onChange={(e) => {
                                                                const val = e.target.value as 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly';
                                                                setFormData(prev => ({
                                                                    ...prev,
                                                                    dayFrequencies: { ...prev.dayFrequencies, [d]: val }
                                                                }));
                                                            }}
                                                            className="text-xs border border-[#ADB9C9] rounded p-1.5 flex-1 bg-white text-[#374355]"
                                                        >
                                                            <option value="Weekly">{t.freq_weekly}</option>
                                                            <option value="1st_3rd">{t.freq_1_3}</option>
                                                            <option value="2nd_4th">{t.freq_2_4}</option>
                                                            <option value="Monthly">{t.freq_monthly}</option>
                                                        </select>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="flex items-center gap-2 bg-[#FF9947]/10 p-3 rounded-lg cursor-pointer border border-[#FF9947]/20" onClick={() => setFormData({ ...formData, observeSummerVacation: !formData.observeSummerVacation })}>
                                <input type="checkbox" checked={formData.observeSummerVacation} readOnly />
                                <span className="text-sm flex-1 text-[#374355]">{t.skip_summer}</span>
                                <Palmtree className="text-[#FF9947]" size={16} />
                            </div>

                            {(() => {
                                const selectedClient = formData.clientId ? clients.find(c => c.id === formData.clientId) : undefined;
                                const quotas = selectedClient?.programQuotas || [];
                                if (quotas.length === 0) return null;
                                return (
                                    <div>
                                        <label className="text-xs font-bold text-[#8393A7] block mb-1">{t.program_quota_label}</label>
                                        <select
                                            value={formData.programId && quotas.some(q => q.id === formData.programId) ? formData.programId : ''}
                                            onChange={(e) => {
                                                const pid = e.target.value || undefined;
                                                const matched = pid ? quotas.find(q => q.id === pid) : undefined;
                                                setFormData(prev => ({
                                                    ...prev,
                                                    programId: pid,
                                                    targetLessons: matched ? matched.annualLessons : prev.targetLessons
                                                }));
                                            }}
                                            className="w-full border border-[#ADB9C9] rounded-lg p-2 text-sm bg-white text-[#374355]"
                                        >
                                            <option value="">{t.program_quota_custom}</option>
                                            {quotas.map(q => (
                                                <option key={q.id} value={q.id}>
                                                    {q.name} — {q.annualLessons} {t.client_quota_lessons_suffix}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                );
                            })()}

                            <div className="flex items-center gap-2 bg-[#0081D5]/10 p-3 rounded-lg border border-[#0081D5]/20">
                                <div className="flex-1 text-center">
                                    <label className="text-xs text-[#0081D5]">{t.sched}</label>
                                    <div className="font-bold text-lg text-[#374355] tabular-nums">{scheduledCount}</div>
                                </div>
                                <div className="text-[#8393A7]">/</div>
                                <div className="flex-1 text-center">
                                    <label className="text-xs text-[#0081D5]">{t.target}</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={formData.targetLessons}
                                        onChange={e => setFormData({ ...formData, targetLessons: Math.max(0, parseInt(e.target.value, 10) || 0), programId: undefined })}
                                        className="w-16 text-center border border-[#ADB9C9] rounded font-bold block mx-auto tabular-nums"
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setFormData({ ...formData, targetLessons: scheduledCount, programId: undefined })}
                                    className="text-[#0081D5] p-1.5 hover:bg-[#0081D5]/10 rounded-lg"
                                    title="Match target to scheduled count"
                                >
                                    <Calculator size={16} />
                                </button>
                            </div>

                            {(() => {
                                if (scheduledCount >= formData.targetLessons) return null;
                                const info = Logic.getFifthWeekFillCandidates(
                                    formData,
                                    personalHolidays,
                                    academicYearStart,
                                    allAppointments.length > 0 ? allAppointments : [formData]
                                );
                                const freeCount = info.candidates.filter(c => c.conflicts.length === 0).length;
                                if (freeCount === 0) return null;
                                return (
                                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FF9947]/10 border border-[#FF9947]/30 text-xs">
                                        <span className="text-[#92400E] font-medium">
                                            <strong>{info.shortfall}</strong> {t.fifth_fill_short_msg} <strong>{freeCount}</strong> {t.fifth_fill_open_msg}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const res = Logic.applyFifthWeekAutoFill(
                                                    formData,
                                                    personalHolidays,
                                                    academicYearStart,
                                                    allAppointments.length > 0 ? allAppointments : [formData]
                                                );
                                                if (res.addedDates.length > 0) setFormData(res.updated);
                                            }}
                                            className="px-2.5 py-1 rounded bg-[#FF9947] hover:bg-[#e88435] text-white font-bold text-[11px] whitespace-nowrap"
                                        >
                                            {t.fifth_fill_btn} (+{Math.min(info.shortfall, freeCount)})
                                        </button>
                                    </div>
                                );
                            })()}

                            {onOpenWizard && (
                                <button
                                    type="button"
                                    onClick={() => onOpenWizard(formData)}
                                    className="w-full py-2 px-3 rounded-lg bg-[#0081D5]/10 hover:bg-[#0081D5]/20 text-[#0081D5] text-xs font-bold flex items-center justify-center gap-1.5 border border-[#0081D5]/25 transition-colors"
                                >
                                    <Wand2 size={14} /> {t.wizard_auto_schedule_btn}
                                </button>
                            )}

                            {/* Class Color */}
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-[#8393A7] flex items-center gap-1">
                                    <Palette size={12} /> {t.class_color}
                                </label>
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setFormData({ ...formData, color: undefined })}
                                        className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-colors ${!formData.color ? 'bg-[#374355] text-white border-[#374355]' : 'bg-white text-[#53657D] border-[#ADB9C9] hover:bg-[#EBEFF3]'}`}
                                    >
                                        {t.auto_color}
                                    </button>
                                    {CONSTANTS.COLORS.map(c => {
                                        const selected = formData.color === c.name;
                                        return (
                                            <button
                                                key={c.name}
                                                type="button"
                                                onClick={() => setFormData({ ...formData, color: c.name })}
                                                title={c.name}
                                                aria-label={c.name}
                                                className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${selected ? 'ring-2 ring-offset-2 ring-[#374355] scale-110' : 'hover:scale-105 opacity-85 hover:opacity-100'}`}
                                                style={{ backgroundColor: c.hex }}
                                            >
                                                {selected && <Check size={14} className="text-white" strokeWidth={3} />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </>
                    )}

                    {activeTab === 'people' && (
                        <>
                            <div className="space-y-2">
                                <label className="text-xs font-bold text-[#8393A7] block">{t.roster}</label>
                                <div className="flex gap-1.5">
                                    <input
                                        type="text"
                                        value={newStudent}
                                        onChange={e => setNewStudent(e.target.value)}
                                        onKeyDown={e => e.key === 'Enter' && addStudent()}
                                        className="flex-1 min-w-0 border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm"
                                        placeholder={t.add_student}
                                    />
                                    <button type="button" onClick={addStudent} className="bg-[#0081D5] text-white px-3 rounded-lg flex-shrink-0"><Plus size={16} /></button>
                                </div>
                                <div className="flex flex-col gap-1 max-h-40 overflow-y-auto">
                                    {formData.roster.length === 0 ? (
                                        <p className="text-xs text-[#8393A7] py-1">{lang === 'ja' ? '登録された生徒はいません。' : 'No students added yet.'}</p>
                                    ) : formData.roster.map((s, i) => (
                                        <div key={i} className="bg-[#EBEFF3] px-3 py-1.5 rounded-lg text-xs flex justify-between items-center text-[#374355]">
                                            <span className="truncate">{s}</span>
                                            <button type="button" onClick={() => setFormData({ ...formData, roster: formData.roster.filter((_, idx) => idx !== i) })} className="text-[#8393A7] hover:text-[#D1335B]"><X size={13} /></button>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="space-y-2 pt-3 border-t border-[#EBEFF3]">
                                <label className="text-xs font-bold text-[#8393A7] block">{t.textbooks}</label>
                                <div className="flex gap-1.5">
                                    <input
                                        type="text"
                                        value={newTextbook}
                                        onChange={e => setNewTextbook(e.target.value)}
                                        onKeyDown={e => e.key === 'Enter' && addTextbook()}
                                        className="flex-1 min-w-0 border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm"
                                        placeholder={t.add_textbook}
                                    />
                                    <button type="button" onClick={addTextbook} className="bg-[#9DBF15] text-white px-3 rounded-lg flex-shrink-0"><Plus size={16} /></button>
                                </div>
                                <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                                    {(formData.textbooks || []).length === 0 ? (
                                        <p className="text-xs text-[#8393A7] py-1">{lang === 'ja' ? '登録された教材はありません。' : 'No textbooks added yet.'}</p>
                                    ) : (formData.textbooks || []).map((b, i) => (
                                        <div key={i} className="bg-[#EBEFF3] px-3 py-1.5 rounded-lg text-xs flex justify-between items-center text-[#374355]">
                                            <div className="flex items-center gap-1.5 overflow-hidden">
                                                <Book size={12} className="text-[#789411] flex-shrink-0" />
                                                <span className="truncate">{b}</span>
                                            </div>
                                            <button type="button" onClick={() => setFormData({ ...formData, textbooks: (formData.textbooks || []).filter((_, idx) => idx !== i) })} className="text-[#8393A7] hover:text-[#D1335B]"><X size={13} /></button>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="space-y-2 pt-3 border-t border-[#EBEFF3]">
                                <label className="text-xs font-bold text-[#8393A7] flex items-center gap-1">
                                    <Tag size={12} /> {t.tags_label}
                                </label>
                                <div className="flex gap-1.5">
                                    <input
                                        type="text"
                                        value={newTag}
                                        onChange={e => setNewTag(e.target.value)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault();
                                                addTag();
                                            }
                                        }}
                                        className="flex-1 min-w-0 border border-[#ADB9C9] rounded-lg px-3 py-2 text-sm"
                                        placeholder={t.add_tag_placeholder}
                                    />
                                    <button type="button" onClick={() => addTag()} className="bg-[#A939B9] text-white px-3 rounded-lg flex-shrink-0">
                                        <Plus size={16} />
                                    </button>
                                </div>
                                {(formData.tags || []).length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">
                                        {(formData.tags || []).map(tag => (
                                            <span
                                                key={tag}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-[#A939B9]/10 text-[#A939B9] border border-[#A939B9]/25"
                                            >
                                                <span>{tag}</span>
                                                <button type="button" onClick={() => removeTag(tag)} className="hover:text-[#D1335B]">
                                                    <X size={11} />
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                )}
                                {tagSuggestions.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1">
                                        <span className="text-[10px] text-[#8393A7] font-bold mr-0.5">{t.suggested_tags_label}</span>
                                        {tagSuggestions.map(s => (
                                            <button
                                                key={s}
                                                type="button"
                                                onClick={() => addTag(s)}
                                                className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EBEFF3] text-[#53657D] hover:bg-[#A939B9]/15 hover:text-[#A939B9] transition-colors"
                                            >
                                                + {s}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {activeTab === 'dates_export' && (
                        <>
                            {/* One-off Extra / Rescheduled Dates on ANY weekday */}
                            <RescheduleDatePanel
                                appt={formData}
                                allAppointments={allAppointments.length > 0 ? allAppointments : [formData]}
                                personalHolidays={personalHolidays}
                                academicYearStart={academicYearStart}
                                lang={lang}
                                onConfirm={handleAddOneOffDate}
                            />

                            {(formData.additionalDates || []).length > 0 && (
                                <div className="space-y-1.5">
                                    <div className="text-xs font-bold text-[#028741] flex items-center gap-1.5">
                                        <CalendarPlus size={13} />
                                        {lang === 'ja' ? `単発の追加・振替日 (${formData.additionalDates.length})` : `One-off extra / rescheduled dates (${formData.additionalDates.length})`}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                                        {[...formData.additionalDates].sort().map(d => {
                                            const customOv = formData.dateTimes?.[d];
                                            return (
                                                <span
                                                    key={d}
                                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold bg-[#03BD5B]/10 text-[#028741] border border-[#03BD5B]/25 tabular-nums"
                                                >
                                                    <span>
                                                        {formatChipDate(d)}
                                                        {customOv ? ` · ${Logic.formatTime(customOv.startHour, customOv.startMinute)}` : ''}
                                                    </span>
                                                    <button type="button" onClick={() => handleRemoveExtraDate(d)} className="hover:text-[#D1335B]" aria-label="Remove date">
                                                        <X size={12} />
                                                    </button>
                                                </span>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {dateTimeOverrideEntries.length > 0 && (
                                <div className="space-y-1.5 pt-2 border-t border-[#EBEFF3]">
                                    <div className="text-xs font-bold text-[#92400E] flex items-center gap-1.5">
                                        <Clock size={13} />
                                        {lang === 'ja' ? `単発の時間変更 (${dateTimeOverrideEntries.length})` : `One-off time changes (${dateTimeOverrideEntries.length})`}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                                        {dateTimeOverrideEntries.map(([d, ov]) => {
                                            const dur = ov.durationMinutes && ov.durationMinutes >= 5 ? ov.durationMinutes : formData.durationMinutes;
                                            return (
                                                <span
                                                    key={d}
                                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold bg-[#FF9947]/15 text-[#92400E] border border-[#FF9947]/35 tabular-nums"
                                                >
                                                    <span>
                                                        {formatChipDate(d)} · {Logic.formatTime(ov.startHour, ov.startMinute)} ({dur}m)
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleResetDateTimeOverride(d)}
                                                        className="hover:text-[#0081D5]"
                                                        title={lang === 'ja' ? '通常時間に戻す' : 'Reset to normal time'}
                                                    >
                                                        <RotateCcw size={11} />
                                                    </button>
                                                </span>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {(formData.excludedDates || []).length > 0 && (
                                <div className="space-y-1.5 pt-2 border-t border-[#EBEFF3]">
                                    <div className="text-xs font-bold text-[#D1335B] flex items-center gap-1.5">
                                        <CalendarOff size={13} />
                                        {lang === 'ja' ? `キャンセルした通常日 (${formData.excludedDates.length})` : `Canceled regular dates (${formData.excludedDates.length})`}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                                        {[...formData.excludedDates].sort().map(d => (
                                            <span
                                                key={d}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-bold bg-[#D1335B]/10 text-[#D1335B] border border-[#D1335B]/25 tabular-nums"
                                            >
                                                <span>{formatChipDate(d)}</span>
                                                <button type="button" onClick={() => handleRestoreExcludedDate(d)} className="hover:text-[#0081D5]" title={t.restore_act}>
                                                    <RotateCcw size={11} />
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Export / Share Actions */}
                            {formData.id && (
                                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[#EBEFF3]">
                                    <div className="col-span-2 text-xs font-bold text-[#53657D] mb-0.5">
                                        {lang === 'ja' ? '出力・共有' : 'Export & share'}
                                    </div>
                                    <div className="col-span-2 flex gap-2">
                                        <button type="button" onClick={handleCopy} className={`flex-1 flex items-center justify-center gap-2 p-2.5 rounded-lg text-xs font-bold transition-colors ${copySuccess ? 'bg-[#03BD5B]/20 text-[#03BD5B]' : 'bg-[#EBEFF3] hover:bg-[#DCE3EC] text-[#374355]'}`}>
                                            {copySuccess ? <Check size={14} /> : <Share2 size={14} />} {copySuccess ? t.copied : t.copy_message}
                                        </button>
                                        <button type="button" onClick={() => { setTempTemplate(messageTemplate); setIsTemplateEditorOpen(true); }} className="p-2.5 rounded-lg bg-[#EBEFF3] hover:bg-[#DCE3EC] text-[#53657D]" title={t.template_editor}>
                                            <Settings size={14} />
                                        </button>
                                    </div>

                                    <button type="button" onClick={handleExportCSV} className="flex items-center justify-center gap-2 bg-[#EBEFF3] hover:bg-[#DCE3EC] p-2.5 rounded-lg text-xs font-bold text-[#374355]">
                                        <Download size={14} /> {t.export_csv}
                                    </button>
                                    <button type="button" onClick={handleExportPDF} className="flex items-center justify-center gap-2 bg-[#EBEFF3] hover:bg-[#DCE3EC] p-2.5 rounded-lg text-xs font-bold text-[#374355]">
                                        <FileText size={14} /> {t.export_pdf}
                                    </button>
                                    <button type="button" onClick={() => onPrint(formData)} className="col-span-2 flex items-center justify-center gap-2 bg-[#EBEFF3] hover:bg-[#DCE3EC] p-2.5 rounded-lg text-xs font-bold text-[#374355]">
                                        <Printer size={14} /> {t.print_view}
                                    </button>
                                    <div className="col-span-2 flex items-center justify-center gap-2 mt-1 p-2 bg-gray-50 border border-[#ADB9C9] rounded-lg border-dashed flex-wrap">
                                        <input type="checkbox" id="privacy" checked={privacyMode} onChange={e => setPrivacyMode(e.target.checked)} className="cursor-pointer" />
                                        <label htmlFor="privacy" className="text-xs text-[#53657D] cursor-pointer select-none">{t.hide_student_names}</label>
                                        <button type="button" onClick={handleDownloadICal} className="ml-2 text-xs font-bold text-[#0081D5] hover:underline flex items-center gap-1">
                                            <Download size={12} /> {t.dl_ical_short}
                                        </button>
                                    </div>
                                    {exportNotice && (
                                        <div className="col-span-2 text-xs font-bold text-[#D1335B] bg-[#D1335B]/10 border border-[#D1335B]/25 rounded-lg p-2 text-center">
                                            {exportNotice}
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* Pinned Footer */}
                <div className="px-5 py-3.5 border-t border-[#EBEFF3] bg-[#F8FAFC] flex justify-between items-center flex-shrink-0">
                    <button
                        type="button"
                        onClick={() => onDelete(formData.id)}
                        className="text-[#D1335B] hover:bg-[#D1335B]/10 px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                        <Trash2 size={15} /> {t.delete}
                    </button>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-xs sm:text-sm font-medium text-[#53657D] hover:bg-[#EBEFF3] rounded-lg transition-colors"
                        >
                            {t.cancel_btn}
                        </button>
                        <button
                            type="button"
                            onClick={() => onSave(formData)}
                            className="px-5 py-2 text-xs sm:text-sm font-bold bg-[#0081D5] text-white rounded-lg hover:bg-[#0071bb] shadow-sm transition-colors"
                        >
                            {t.save}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};