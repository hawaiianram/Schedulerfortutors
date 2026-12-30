import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Language } from '../types';
import { CONSTANTS } from '../constants';

interface CommonProps {
    lang: Language;
    minDate?: string;
    maxDate?: string;
    academicYearStart?: number;
    className?: string;
    compact?: boolean;
    placeholder?: string;
    align?: 'left' | 'right';
}

export interface SingleDatePickerProps extends CommonProps {
    mode: 'single';
    value: string;
    onChange: (dateStr: string) => void;
    allowClear?: boolean;
}

export interface RangeDatePickerProps extends CommonProps {
    mode: 'range';
    startDate: string;
    endDate: string;
    onChange: (startDate: string, endDate: string) => void;
}

export interface RecurringRangePickerProps extends CommonProps {
    mode: 'recurring-range';
    startMonth: number;
    startDay: number;
    endMonth: number;
    endDay: number;
    onChange: (startMonth: number, startDay: number, endMonth: number, endDay: number) => void;
}

export type MiniCalendarDatePickerProps =
    | SingleDatePickerProps
    | RangeDatePickerProps
    | RecurringRangePickerProps;

const pad2 = (n: number) => String(n).padStart(2, '0');
const toDateStr = (y: number, m0: number, d: number) => `${y}-${pad2(m0 + 1)}-${pad2(d)}`;
const todayStr = () => {
    const now = new Date();
    return toDateStr(now.getFullYear(), now.getMonth(), now.getDate());
};

const monthDayToAcademicDateStr = (month1: number, day: number, academicYearStart: number): string => {
    const y = month1 >= 4 ? academicYearStart : academicYearStart + 1;
    const maxDay = new Date(y, month1, 0).getDate();
    const safeDay = Math.min(Math.max(1, day), maxDay);
    return `${y}-${pad2(month1)}-${pad2(safeDay)}`;
};

const formatDisplayDate = (dateStr: string, lang: Language): string => {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    if (lang === 'ja') return `${y}/${m}/${d}`;
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const formatShortMD = (m1: number, d: number): string => `${m1}/${d}`;

export const MiniCalendarDatePicker: React.FC<MiniCalendarDatePickerProps> = (props) => {
    const {
        lang,
        minDate,
        maxDate,
        academicYearStart = CONSTANTS.DEFAULT_ACADEMIC_YEAR,
        className = '',
        compact = false,
        placeholder,
        align = 'left'
    } = props;

    const t = CONSTANTS.TRANSLATIONS[lang];
    const isRange = props.mode === 'range' || props.mode === 'recurring-range';

    const effectiveMin = props.mode === 'recurring-range'
        ? `${academicYearStart}-04-01`
        : minDate;
    const effectiveMax = props.mode === 'recurring-range'
        ? `${academicYearStart + 1}-03-31`
        : maxDate;

    const activeStart = useMemo(() => {
        if (props.mode === 'single') return props.value || '';
        if (props.mode === 'range') return props.startDate || '';
        return monthDayToAcademicDateStr(props.startMonth, props.startDay, academicYearStart);
    }, [props, academicYearStart]);

    const activeEnd = useMemo(() => {
        if (props.mode === 'single') return props.value || '';
        if (props.mode === 'range') return props.endDate || props.startDate || '';
        return monthDayToAcademicDateStr(props.endMonth, props.endDay, academicYearStart);
    }, [props, academicYearStart]);

    const [open, setOpen] = useState(false);
    const [pendingStart, setPendingStart] = useState<string | null>(null);
    const [hoverDate, setHoverDate] = useState<string | null>(null);
    const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(null);

    const getInitialViewMonth = (): { year: number; month0: number } => {
        const seed = activeStart || effectiveMin || todayStr();
        if (/^\d{4}-\d{2}-\d{2}$/.test(seed)) {
            const [y, m] = seed.split('-').map(Number);
            return { year: y, month0: m - 1 };
        }
        return { year: academicYearStart, month0: 3 };
    };

    const [view, setView] = useState<{ year: number; month0: number }>(getInitialViewMonth);

    const triggerRef = useRef<HTMLButtonElement>(null);
    const popoverRef = useRef<HTMLDivElement>(null);

    const updatePosition = () => {
        if (!triggerRef.current) return;
        const rect = triggerRef.current.getBoundingClientRect();
        const popW = 272;
        const popH = 315;
        const margin = 8;

        let left = align === 'right' ? rect.right - popW : rect.left;
        if (left + popW > window.innerWidth - margin) {
            left = Math.max(margin, window.innerWidth - popW - margin);
        }
        if (left < margin) left = margin;

        let top = rect.bottom + 6;
        if (top + popH > window.innerHeight - margin && rect.top - popH - 6 >= margin) {
            top = rect.top - popH - 6;
        } else if (top + popH > window.innerHeight - margin) {
            top = Math.max(margin, window.innerHeight - popH - margin);
        }
        setPopoverPos({ top, left });
    };

    const handleToggleOpen = () => {
        if (!open) {
            setView(getInitialViewMonth());
            setPendingStart(null);
            setHoverDate(null);
            updatePosition();
            setOpen(true);
        } else {
            setOpen(false);
        }
    };

    useEffect(() => {
        if (!open) return;
        updatePosition();

        const handleOutside = (e: MouseEvent) => {
            const target = e.target as Node;
            if (triggerRef.current?.contains(target)) return;
            if (popoverRef.current?.contains(target)) return;
            setOpen(false);
            setPendingStart(null);
        };
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setOpen(false);
                setPendingStart(null);
            }
        };
        const handleReposition = () => updatePosition();

        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('keydown', handleKey);
        window.addEventListener('resize', handleReposition);
        window.addEventListener('scroll', handleReposition, true);
        return () => {
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('keydown', handleKey);
            window.removeEventListener('resize', handleReposition);
            window.removeEventListener('scroll', handleReposition, true);
        };
    }, [open]);

    const prevMonth = () => {
        setView(v => v.month0 === 0 ? { year: v.year - 1, month0: 11 } : { year: v.year, month0: v.month0 - 1 });
    };

    const nextMonth = () => {
        setView(v => v.month0 === 11 ? { year: v.year + 1, month0: 0 } : { year: v.year, month0: v.month0 + 1 });
    };

    const isOutOfBounds = (dateStr: string): boolean => {
        if (effectiveMin && dateStr < effectiveMin) return true;
        if (effectiveMax && dateStr > effectiveMax) return true;
        return false;
    };

    const canGoPrev = useMemo(() => {
        if (!effectiveMin) return true;
        const lastOfPrev = new Date(view.year, view.month0, 0);
        return toDateStr(lastOfPrev.getFullYear(), lastOfPrev.getMonth(), lastOfPrev.getDate()) >= effectiveMin;
    }, [view, effectiveMin]);

    const canGoNext = useMemo(() => {
        if (!effectiveMax) return true;
        const firstOfNext = new Date(view.year, view.month0 + 1, 1);
        return toDateStr(firstOfNext.getFullYear(), firstOfNext.getMonth(), firstOfNext.getDate()) <= effectiveMax;
    }, [view, effectiveMax]);

    const calendarCells = useMemo(() => {
        const firstDay = new Date(view.year, view.month0, 1).getDay();
        const daysInMonth = new Date(view.year, view.month0 + 1, 0).getDate();
        const cells: Array<{ dateStr: string; day: number } | null> = [];
        for (let i = 0; i < firstDay; i++) cells.push(null);
        for (let d = 1; d <= daysInMonth; d++) {
            cells.push({ dateStr: toDateStr(view.year, view.month0, d), day: d });
        }
        return cells;
    }, [view]);

    const monthHeaderLabel = useMemo(() => {
        const dt = new Date(view.year, view.month0, 1);
        if (lang === 'ja') return `${view.year}年 ${view.month0 + 1}月`;
        return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }, [view, lang]);

    const weekdayHeaders = lang === 'ja' ? CONSTANTS.DAYS_JP : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
    const today = useMemo(() => todayStr(), []);

    // Preview range highlight
    const previewStart = pendingStart
        ? (hoverDate && hoverDate < pendingStart ? hoverDate : pendingStart)
        : activeStart;
    const previewEnd = pendingStart
        ? (hoverDate && hoverDate > pendingStart ? hoverDate : pendingStart)
        : activeEnd;

    const handleDayClick = (dateStr: string) => {
        if (isOutOfBounds(dateStr)) return;

        if (props.mode === 'single') {
            props.onChange(dateStr);
            setOpen(false);
            return;
        }

        if (!pendingStart) {
            setPendingStart(dateStr);
            setHoverDate(dateStr);
            return;
        }

        const start = dateStr < pendingStart ? dateStr : pendingStart;
        const end = dateStr < pendingStart ? pendingStart : dateStr;

        if (props.mode === 'range') {
            props.onChange(start, end);
        } else {
            const [, sm, sd] = start.split('-').map(Number);
            const [, em, ed] = end.split('-').map(Number);
            props.onChange(sm, sd, em, ed);
        }
        setPendingStart(null);
        setHoverDate(null);
        setOpen(false);
    };

    const buttonLabel = useMemo(() => {
        if (props.mode === 'single') {
            return props.value ? formatDisplayDate(props.value, lang) : (placeholder || t.pick_date_placeholder);
        }
        if (props.mode === 'range') {
            if (!props.startDate) return placeholder || t.pick_date_placeholder;
            const s = formatDisplayDate(props.startDate, lang);
            if (!props.endDate || props.endDate === props.startDate) return s;
            return `${s} – ${formatDisplayDate(props.endDate, lang)}`;
        }
        const s = formatShortMD(props.startMonth, props.startDay);
        const e = formatShortMD(props.endMonth, props.endDay);
        return s === e ? s : `${s} – ${e}`;
    }, [props, lang, placeholder, t.pick_date_placeholder]);

    const isEmpty = props.mode === 'single'
        ? !props.value
        : props.mode === 'range'
            ? !props.startDate
            : false;

    const quickMonths = useMemo(() => {
        if (props.mode !== 'recurring-range') return [];
        // Apr (3) .. Mar (2 next year)
        return [
            { m0: 3, y: academicYearStart, label: lang === 'ja' ? '4' : 'A' },
            { m0: 4, y: academicYearStart, label: lang === 'ja' ? '5' : 'M' },
            { m0: 5, y: academicYearStart, label: lang === 'ja' ? '6' : 'J' },
            { m0: 6, y: academicYearStart, label: lang === 'ja' ? '7' : 'J' },
            { m0: 7, y: academicYearStart, label: lang === 'ja' ? '8' : 'A' },
            { m0: 8, y: academicYearStart, label: lang === 'ja' ? '9' : 'S' },
            { m0: 9, y: academicYearStart, label: lang === 'ja' ? '10' : 'O' },
            { m0: 10, y: academicYearStart, label: lang === 'ja' ? '11' : 'N' },
            { m0: 11, y: academicYearStart, label: lang === 'ja' ? '12' : 'D' },
            { m0: 0, y: academicYearStart + 1, label: lang === 'ja' ? '1' : 'J' },
            { m0: 1, y: academicYearStart + 1, label: lang === 'ja' ? '2' : 'F' },
            { m0: 2, y: academicYearStart + 1, label: lang === 'ja' ? '3' : 'M' }
        ];
    }, [props.mode, academicYearStart, lang]);

    const popover = open && popoverPos && typeof document !== 'undefined'
        ? createPortal(
            <div
                ref={popoverRef}
                style={{ top: popoverPos.top, left: popoverPos.left, width: 272 }}
                className="fixed z-[100] bg-white border border-[#ADB9C9] rounded-xl shadow-2xl p-3 select-none"
            >
                {/* Header */}
                <div className="flex items-center justify-between mb-2">
                    <button
                        type="button"
                        onClick={prevMonth}
                        disabled={!canGoPrev}
                        className="p-1 rounded-lg hover:bg-[#EBEFF3] text-[#374355] disabled:opacity-30 disabled:cursor-not-allowed"
                        aria-label="Previous month"
                    >
                        <ChevronLeft size={16} />
                    </button>
                    <div className="text-xs font-bold text-[#374355]">{monthHeaderLabel}</div>
                    <button
                        type="button"
                        onClick={nextMonth}
                        disabled={!canGoNext}
                        className="p-1 rounded-lg hover:bg-[#EBEFF3] text-[#374355] disabled:opacity-30 disabled:cursor-not-allowed"
                        aria-label="Next month"
                    >
                        <ChevronRight size={16} />
                    </button>
                </div>

                {/* Quick academic-year month jump strip for recurring-range */}
                {quickMonths.length > 0 && (
                    <div className="grid grid-cols-12 gap-0.5 mb-2">
                        {quickMonths.map((qm) => {
                            const active = view.year === qm.y && view.month0 === qm.m0;
                            return (
                                <button
                                    key={`${qm.y}-${qm.m0}`}
                                    type="button"
                                    onClick={() => setView({ year: qm.y, month0: qm.m0 })}
                                    className={`text-[10px] font-bold py-0.5 rounded transition-colors ${
                                        active
                                            ? 'bg-[#5E35B1] text-white'
                                            : 'text-[#53657D] hover:bg-[#EBEFF3]'
                                    }`}
                                >
                                    {qm.label}
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* Weekday row */}
                <div className="grid grid-cols-7 gap-0.5 mb-1">
                    {weekdayHeaders.map((w, i) => (
                        <div
                            key={i}
                            className={`text-center text-[10px] font-bold py-0.5 ${
                                i === 0 ? 'text-[#D1335B]' : i === 6 ? 'text-[#0081D5]' : 'text-[#8393A7]'
                            }`}
                        >
                            {w}
                        </div>
                    ))}
                </div>

                {/* Calendar grid */}
                <div className="grid grid-cols-7 gap-y-0.5">
                    {calendarCells.map((cell, idx) => {
                        if (!cell) return <div key={`empty-${idx}`} className="h-8" />;
                        const disabled = isOutOfBounds(cell.dateStr);
                        const isStart = Boolean(previewStart && cell.dateStr === previewStart);
                        const isEnd = Boolean(previewEnd && cell.dateStr === previewEnd);
                        const isSelectedEdge = isStart || isEnd;
                        const inRange = isRange && Boolean(previewStart && previewEnd && cell.dateStr > previewStart && cell.dateStr < previewEnd);
                        const isToday = cell.dateStr === today;
                        const dow = idx % 7;

                        return (
                            <button
                                key={cell.dateStr}
                                type="button"
                                disabled={disabled}
                                onClick={() => handleDayClick(cell.dateStr)}
                                onMouseEnter={() => { if (isRange && pendingStart) setHoverDate(cell.dateStr); }}
                                className={`h-8 w-full text-xs font-medium flex items-center justify-center transition-colors relative ${
                                    disabled
                                        ? 'text-[#C9D3DF] cursor-not-allowed'
                                        : isSelectedEdge
                                            ? (props.mode === 'recurring-range'
                                                ? 'bg-[#5E35B1] text-white font-bold rounded-lg'
                                                : 'bg-[#0081D5] text-white font-bold rounded-lg')
                                            : inRange
                                                ? (props.mode === 'recurring-range'
                                                    ? 'bg-[#5E35B1]/15 text-[#4527A0] rounded-none'
                                                    : 'bg-[#0081D5]/15 text-[#005b96] rounded-none')
                                                : `hover:bg-[#EBEFF3] rounded-lg ${dow === 0 ? 'text-[#D1335B]' : dow === 6 ? 'text-[#0081D5]' : 'text-[#374355]'}`
                                } ${isToday && !isSelectedEdge ? 'ring-1 ring-inset ring-[#0081D5] font-bold' : ''}`}
                            >
                                {cell.day}
                            </button>
                        );
                    })}
                </div>

                {/* Footer */}
                <div className="mt-2 pt-2 border-t border-[#EBEFF3] flex items-center justify-between gap-2">
                    {isRange ? (
                        <span className="text-[10px] text-[#53657D] font-medium truncate">
                            {pendingStart
                                ? `${t.pick_end_date} (${pendingStart.slice(5).replace('-', '/')})`
                                : t.pick_date_range_hint}
                        </span>
                    ) : (
                        <span className="text-[10px] text-[#8393A7]">
                            {props.value ? formatDisplayDate(props.value, lang) : ''}
                        </span>
                    )}
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                        {props.mode === 'single' && props.allowClear && props.value && (
                            <button
                                type="button"
                                onClick={() => { props.onChange(''); setOpen(false); }}
                                className="text-[10px] font-bold text-[#D1335B] hover:underline"
                            >
                                {t.clear_date}
                            </button>
                        )}
                        {!isRange && !isOutOfBounds(today) && (
                            <button
                                type="button"
                                onClick={() => {
                                    if (props.mode === 'single') {
                                        props.onChange(today);
                                        setOpen(false);
                                    }
                                }}
                                className="text-[10px] font-bold text-[#0081D5] hover:underline"
                            >
                                {t.today_btn}
                            </button>
                        )}
                    </div>
                </div>
            </div>,
            document.body
        )
        : null;

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                onClick={handleToggleOpen}
                className={`inline-flex items-center justify-between gap-1.5 border border-[#ADB9C9] bg-white hover:border-[#0081D5] focus:ring-2 focus:ring-[#0081D5] outline-none transition-colors text-left ${
                    compact ? 'rounded px-2 py-1 text-xs' : 'rounded-lg px-2.5 py-2 text-xs sm:text-sm'
                } ${isEmpty ? 'text-[#8393A7]' : 'text-[#374355] font-medium'} ${className}`}
            >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Calendar
                        size={compact ? 12 : 14}
                        className={`flex-shrink-0 ${props.mode === 'recurring-range' ? 'text-[#5E35B1]' : 'text-[#0081D5]'}`}
                    />
                    <span className="truncate whitespace-nowrap">{buttonLabel}</span>
                </span>
                {props.mode === 'single' && props.allowClear && props.value && (
                    <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                            e.stopPropagation();
                            props.onChange('');
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.stopPropagation();
                                props.onChange('');
                            }
                        }}
                        className="p-0.5 rounded hover:bg-[#EBEFF3] text-[#8393A7] hover:text-[#D1335B]"
                        aria-label={t.clear_date}
                    >
                        <X size={11} />
                    </span>
                )}
            </button>
            {popover}
        </>
    );
};
