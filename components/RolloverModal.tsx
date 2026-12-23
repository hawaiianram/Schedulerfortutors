import React, { useMemo, useState } from 'react';
import { AcademicYearData, Language } from '../types';
import { CONSTANTS } from '../constants';
import { Logic } from '../utils/helpers';
import { X, ArrowRight, CalendarPlus, CheckSquare, Square } from 'lucide-react';

interface RolloverModalProps {
    years: Record<string, AcademicYearData>;
    defaultSourceYear: number;
    defaultTargetYear: number;
    onClose: () => void;
    onConfirm: (config: {
        sourceYear: number;
        targetYear: number;
        selectedIds: string[];
        keepRosters: boolean;
        keepTextbooks: boolean;
        includeObon: boolean;
        includeWinter: boolean;
        copyFixedHolidays: boolean;
        replaceExisting: boolean;
    }) => void;
    lang: Language;
}

export const RolloverModal: React.FC<RolloverModalProps> = ({
    years,
    defaultSourceYear,
    defaultTargetYear,
    onClose,
    onConfirm,
    lang
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const availableSourceYears = useMemo(() => {
        return Object.keys(years)
            .map(Number)
            .filter(y => !isNaN(y))
            .sort((a, b) => a - b);
    }, [years]);

    const [sourceYear, setSourceYear] = useState<number>(
        availableSourceYears.includes(defaultSourceYear)
            ? defaultSourceYear
            : (availableSourceYears[availableSourceYears.length - 1] ?? 2026)
    );
    const [targetYear, setTargetYear] = useState<number>(defaultTargetYear);

    const sourceAppointments = useMemo(() => {
        return (years[String(sourceYear)]?.appointments || []).slice().sort((a, b) => a.title.localeCompare(b.title));
    }, [years, sourceYear]);

    const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(sourceAppointments.map(a => a.id)));
    const [keepRosters, setKeepRosters] = useState(true);
    const [keepTextbooks, setKeepTextbooks] = useState(true);
    const [includeObon, setIncludeObon] = useState(true);
    const [includeWinter, setIncludeWinter] = useState(true);
    const [copyFixedHolidays, setCopyFixedHolidays] = useState(false);
    const [replaceExisting, setReplaceExisting] = useState(false);

    const targetExistingCount = years[String(targetYear)]?.appointments.length || 0;

    const handleSourceChange = (nextSource: number) => {
        setSourceYear(nextSource);
        const nextAppts = years[String(nextSource)]?.appointments || [];
        setSelectedIds(new Set(nextAppts.map(a => a.id)));
        if (targetYear === nextSource) {
            setTargetYear(nextSource + 1);
        }
    };

    const toggleId = (id: string) => {
        const next = new Set(selectedIds);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        setSelectedIds(next);
    };

    const selectAll = () => setSelectedIds(new Set(sourceAppointments.map(a => a.id)));
    const selectNone = () => setSelectedIds(new Set());

    const canSubmit = targetYear !== sourceYear && targetYear >= 2020 && targetYear <= 2098;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 modal-enter">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden border border-[#ADB9C9]">
                <div className="px-6 py-4 border-b border-[#EBEFF3] flex items-start justify-between bg-[#EBEFF3]/40">
                    <div className="flex items-center gap-3">
                        <div className="bg-[#0081D5]/10 text-[#0081D5] p-2 rounded-lg">
                            <CalendarPlus size={20} />
                        </div>
                        <div>
                            <h2 className="text-lg font-bold text-[#374355]">{t.rollover_title}</h2>
                            <p className="text-xs text-[#53657D] mt-0.5">{t.rollover_desc}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="text-[#8393A7] hover:text-[#374355] p-1">
                        <X size={20} />
                    </button>
                </div>

                <div className="p-6 overflow-y-auto space-y-5 flex-1">
                    {/* Source -> Target selectors */}
                    <div className="grid grid-cols-[1fr_auto_1fr] gap-3 items-end">
                        <div>
                            <label className="text-xs font-bold text-[#8393A7] uppercase tracking-wide block mb-1">
                                {t.source_year}
                            </label>
                            <select
                                value={sourceYear}
                                onChange={(e) => handleSourceChange(Number(e.target.value))}
                                className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 bg-white text-sm font-bold text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                            >
                                {availableSourceYears.map(y => (
                                    <option key={y} value={y}>
                                        {Logic.formatAcademicYear(y)} ({years[String(y)]?.appointments.length || 0})
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="pb-2.5 text-[#0081D5]">
                            <ArrowRight size={20} />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-[#8393A7] uppercase tracking-wide block mb-1">
                                {t.target_year}
                            </label>
                            <select
                                value={targetYear}
                                onChange={(e) => setTargetYear(Number(e.target.value))}
                                className="w-full border border-[#ADB9C9] rounded-lg px-3 py-2 bg-white text-sm font-bold text-[#0081D5] focus:ring-2 focus:ring-[#0081D5] outline-none"
                            >
                                {Array.from({ length: 10 }).map((_, idx) => {
                                    const y = 2025 + idx;
                                    return (
                                        <option key={y} value={y} disabled={y === sourceYear}>
                                            {Logic.formatAcademicYear(y)} ({t.starts_april} {y})
                                        </option>
                                    );
                                })}
                            </select>
                        </div>
                    </div>

                    {targetExistingCount > 0 && (
                        <div className="bg-[#FF9947]/10 border border-[#FF9947]/40 rounded-lg p-3 text-xs text-[#374355]">
                            <label className="flex items-center gap-2 cursor-pointer font-medium">
                                <input
                                    type="checkbox"
                                    checked={replaceExisting}
                                    onChange={(e) => setReplaceExisting(e.target.checked)}
                                />
                                <span>
                                    {t.replace_existing} ({targetExistingCount} existing in {Logic.formatAcademicYear(targetYear)})
                                </span>
                            </label>
                        </div>
                    )}

                    {/* Class Selection */}
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-bold text-[#8393A7] uppercase tracking-wide">
                                {t.select_classes} ({selectedIds.size}/{sourceAppointments.length})
                            </span>
                            {sourceAppointments.length > 0 && (
                                <div className="flex gap-3 text-xs font-bold">
                                    <button onClick={selectAll} className="text-[#0081D5] hover:underline">{t.select_all}</button>
                                    <button onClick={selectNone} className="text-[#8393A7] hover:underline">{t.select_none}</button>
                                </div>
                            )}
                        </div>
                        <div className="border border-[#ADB9C9] rounded-lg max-h-48 overflow-y-auto divide-y divide-[#EBEFF3] bg-white">
                            {sourceAppointments.map(appt => {
                                const isChecked = selectedIds.has(appt.id);
                                const days = (appt.daysOfWeek || [])
                                    .map(d => (lang === 'ja' ? CONSTANTS.DAYS_JP[d] : CONSTANTS.DAYS[d]))
                                    .join(', ');
                                return (
                                    <button
                                        type="button"
                                        key={appt.id}
                                        onClick={() => toggleId(appt.id)}
                                        className="w-full px-3 py-2 flex items-center gap-3 hover:bg-[#EBEFF3]/60 text-left transition-colors"
                                    >
                                        <span className={isChecked ? 'text-[#0081D5]' : 'text-[#ADB9C9]'}>
                                            {isChecked ? <CheckSquare size={16} /> : <Square size={16} />}
                                        </span>
                                        <div className="flex-1 min-w-0">
                                            <div className="text-sm font-bold text-[#374355] truncate">{appt.title || t.new_lesson}</div>
                                            <div className="text-xs text-[#8393A7] truncate">
                                                {days} • {Logic.formatTime(appt.startHour, appt.startMinute)} ({appt.durationMinutes}m)
                                                {appt.location ? ` • ${appt.location}` : ''}
                                            </div>
                                        </div>
                                        <span className="text-xs text-[#53657D] bg-[#EBEFF3] px-2 py-0.5 rounded font-mono">
                                            {appt.frequency}
                                        </span>
                                    </button>
                                );
                            })}
                            {sourceAppointments.length === 0 && (
                                <div className="p-4 text-center text-sm text-[#8393A7]">{t.no_lessons}</div>
                            )}
                        </div>
                    </div>

                    {/* Options */}
                    <div className="bg-[#EBEFF3]/60 border border-[#ADB9C9] rounded-lg p-4 space-y-2.5">
                        <div className="text-xs font-bold text-[#8393A7] uppercase tracking-wide mb-1">{t.options}</div>
                        <label className="flex items-center gap-2.5 text-sm text-[#374355] cursor-pointer">
                            <input type="checkbox" checked={keepRosters} onChange={(e) => setKeepRosters(e.target.checked)} />
                            <span>{t.keep_rosters}</span>
                        </label>
                        <label className="flex items-center gap-2.5 text-sm text-[#374355] cursor-pointer">
                            <input type="checkbox" checked={keepTextbooks} onChange={(e) => setKeepTextbooks(e.target.checked)} />
                            <span>{t.keep_textbooks}</span>
                        </label>
                        <div className="h-px bg-[#ADB9C9]/50 my-2"></div>
                        <label className="flex items-center gap-2.5 text-sm text-[#374355] cursor-pointer">
                            <input type="checkbox" checked={includeObon} onChange={(e) => setIncludeObon(e.target.checked)} />
                            <span>{t.add_obon}</span>
                        </label>
                        <label className="flex items-center gap-2.5 text-sm text-[#374355] cursor-pointer">
                            <input type="checkbox" checked={includeWinter} onChange={(e) => setIncludeWinter(e.target.checked)} />
                            <span>{t.add_winter}</span>
                        </label>
                        <label className="flex items-center gap-2.5 text-sm text-[#374355] cursor-pointer">
                            <input type="checkbox" checked={copyFixedHolidays} onChange={(e) => setCopyFixedHolidays(e.target.checked)} />
                            <span>{t.copy_fixed_holidays}</span>
                        </label>
                    </div>
                </div>

                <div className="px-6 py-4 border-t border-[#EBEFF3] flex justify-end gap-2 bg-white">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 text-sm font-medium text-[#53657D] hover:bg-[#EBEFF3] rounded-lg"
                    >
                        {t.cancel_btn}
                    </button>
                    <button
                        disabled={!canSubmit}
                        onClick={() => onConfirm({
                            sourceYear,
                            targetYear,
                            selectedIds: Array.from(selectedIds),
                            keepRosters,
                            keepTextbooks,
                            includeObon,
                            includeWinter,
                            copyFixedHolidays,
                            replaceExisting
                        })}
                        className="px-5 py-2 text-sm font-bold bg-[#0081D5] text-white rounded-lg hover:bg-[#0081D5]/90 disabled:opacity-50 shadow-sm flex items-center gap-2"
                    >
                        <CalendarPlus size={16} />
                        {t.create_year_btn} {Logic.formatAcademicYear(targetYear)}
                    </button>
                </div>
            </div>
        </div>
    );
};
