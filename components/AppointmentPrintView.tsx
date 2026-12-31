import React, { useMemo, useState } from 'react';
import { Appointment, PersonalHolidays, Language } from '../types';
import { Logic } from '../utils/helpers';
import { CONSTANTS } from '../constants';
import { ChevronLeft, Printer, Calendar, List, Download } from 'lucide-react';

interface Props {
    appts: Appointment[];
    allAppointments: Appointment[];
    personalHolidays: PersonalHolidays;
    academicYearStart: number;
    onBack: () => void;
    onOpenPdfExport?: (appts: Appointment[]) => void;
    lang: Language;
}

type DayStatus = 'Lesson' | 'Holiday' | 'BookedOther' | 'Available';

interface DayItem {
    date: Date;
    status: DayStatus;
    items: {
        appt?: Appointment;
        isSub?: boolean;
        timeStr?: string;
        details?: string;
    }[];
}

export const AppointmentPrintView: React.FC<Props> = ({
    appts, allAppointments, personalHolidays, academicYearStart, onBack, onOpenPdfExport, lang
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
    const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

    const yearLabel = Logic.formatAcademicYear(academicYearStart);
    const nationalHolidays = useMemo(
        () => Logic.getAcademicYearHolidays(academicYearStart),
        [academicYearStart]
    );

    const relevantDays = useMemo(() => {
        const days = new Set<number>();
        appts.forEach(a => (a.daysOfWeek || []).forEach(d => days.add(d)));
        return Array.from(days).sort();
    }, [appts]);

    const fullSchedule = useMemo(() => {
        const allDays = Logic.getAcademicYearDays(academicYearStart);
        const schedule: DayItem[] = [];

        const activeLessonsMap = new Map<string, { appt: Appointment, isSub: boolean }[]>();
        appts.forEach(appt => {
            const lessons = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);
            lessons.forEach(l => {
                const dateKey = Logic.formatDateStr(l.date);
                if (!activeLessonsMap.has(dateKey)) activeLessonsMap.set(dateKey, []);
                activeLessonsMap.get(dateKey)!.push({ appt, isSub: l.isSub });
            });
        });

        allDays.forEach(date => {
            const dayOfWeek = date.getDay();
            if (!relevantDays.includes(dayOfWeek)) return;

            const dateStr = Logic.formatDateStr(date);
            const holiday = nationalHolidays[dateStr] || personalHolidays[dateStr];
            const activeItems = activeLessonsMap.get(dateStr) || [];

            let status: DayStatus = 'Available';
            let items: DayItem['items'] = [];

            if (holiday) {
                status = 'Holiday';
                items.push({ details: holiday });
            } else if (activeItems.length > 0) {
                status = 'Lesson';
                items = activeItems.map(item => {
                    const eff = Logic.getEffectiveTime(item.appt, dayOfWeek, dateStr);
                    return {
                        appt: item.appt,
                        isSub: item.isSub,
                        timeStr: Logic.formatTime(eff.startHour, eff.startMinute)
                    };
                }).sort((a, b) => {
                    const ta = Logic.getEffectiveTime(a.appt!, dayOfWeek, dateStr);
                    const tb = Logic.getEffectiveTime(b.appt!, dayOfWeek, dateStr);
                    return (ta.startHour * 60 + ta.startMinute) - (tb.startHour * 60 + tb.startMinute);
                });
            } else {
                const potentialAppts = appts.filter(a => a.daysOfWeek.includes(dayOfWeek));
                let isBlocked = false;

                const outsideActiveAppts = allAppointments.filter(other => {
                    if (appts.some(selected => selected.id === other.id)) return false;
                    const isStandard = Logic.isStandardLessonDay(other, dateStr, personalHolidays, academicYearStart);
                    const isAdded = other.additionalDates && other.additionalDates.includes(dateStr);
                    return isStandard || isAdded;
                });

                if (outsideActiveAppts.length > 0) {
                    for (const pot of potentialAppts) {
                        const potEff = Logic.getEffectiveTime(pot, dayOfWeek, dateStr);
                        const startA = potEff.startHour * 60 + potEff.startMinute;
                        const endA = startA + potEff.durationMinutes;

                        for (const out of outsideActiveAppts) {
                            const outEff = Logic.getEffectiveTime(out, dayOfWeek, dateStr);
                            const startB = outEff.startHour * 60 + outEff.startMinute;
                            const endB = startB + outEff.durationMinutes;

                            if (startA < endB && startB < endA) {
                                isBlocked = true;
                                break;
                            }
                        }
                        if (isBlocked) break;
                    }
                }

                if (isBlocked) {
                    status = 'BookedOther';
                    items = [{ details: t.booked_other }];
                } else {
                    status = 'Available';
                }
            }

            schedule.push({ date, status, items });
        });

        return schedule.sort((a, b) => a.date.getTime() - b.date.getTime());
    }, [appts, allAppointments, personalHolidays, relevantDays, academicYearStart, nationalHolidays, t.booked_other]);

    const groupedDates = useMemo(() => {
        const groups: Record<string, DayItem[]> = {};
        fullSchedule.forEach(day => {
            const key = `${day.date.getFullYear()}-${String(day.date.getMonth()).padStart(2, '0')}`;
            if (!groups[key]) groups[key] = [];
            groups[key].push(day);
        });
        return groups;
    }, [fullSchedule]);

    const classCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        appts.forEach(a => counts[a.id] = 0);
        fullSchedule.forEach(day => {
            if (day.status === 'Lesson') {
                day.items.forEach(item => {
                    if (item.appt) counts[item.appt.id] = (counts[item.appt.id] || 0) + 1;
                });
            }
        });
        return counts;
    }, [fullSchedule, appts]);

    const sortedKeys = Object.keys(groupedDates).sort();
    const isSingle = appts.length === 1;
    const mainTitle = isSingle ? appts[0].title : t.comb_sched;
    const locations = Array.from(new Set(appts.map(a => a.location || 'TBD'))).join(', ');
    const totalLessons = fullSchedule.filter(d => d.status === 'Lesson').reduce((acc, day) => acc + day.items.length, 0);

    const dayCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        fullSchedule.filter(d => d.status === 'Lesson').forEach(item => {
            const dayName = CONSTANTS.DAYS[item.date.getDay()];
            counts[dayName] = (counts[dayName] || 0) + 1;
        });
        return counts;
    }, [fullSchedule]);

    const allDays = useMemo(() => Logic.getAcademicYearDays(academicYearStart), [academicYearStart]);
    const calendarMonths = useMemo(() => {
        const groups: Record<string, Date[]> = {};
        allDays.forEach(day => {
            const key = `${day.getFullYear()}-${String(day.getMonth()).padStart(2, '0')}`;
            if (!groups[key]) groups[key] = [];
            groups[key].push(day);
        });
        return groups;
    }, [allDays]);

    const getCalendarActiveLessons = (date: Date) => {
        const dateStr = Logic.formatDateStr(date);
        return appts.filter(a => {
            const isStandard = Logic.isStandardLessonDay(a, dateStr, personalHolidays, academicYearStart);
            const isAdded = a.additionalDates && a.additionalDates.includes(dateStr);
            return isStandard || isAdded;
        });
    };

    return (
        <div className="min-h-screen bg-white text-[#374355] p-4 sm:p-6 max-w-[210mm] mx-auto">
            {/* No Print Controls */}
            <div className="no-print mb-6 flex flex-wrap justify-between items-center gap-3 bg-[#EBEFF3] p-3 sm:p-4 rounded-lg">
                <div className="flex flex-wrap items-center gap-3">
                    <button onClick={onBack} className="flex items-center gap-1.5 text-[#53657D] hover:text-[#374355] font-bold text-sm">
                        <ChevronLeft size={18} /> {t.back_cal}
                    </button>
                    <div className="h-6 w-px bg-[#ADB9C9] hidden sm:block"></div>
                    <div className="flex bg-white rounded-lg p-1 border border-[#ADB9C9]">
                        <button onClick={() => setViewMode('list')} className={`px-3 py-1.5 rounded flex items-center gap-1.5 text-xs sm:text-sm font-bold ${viewMode === 'list' ? 'bg-[#0081D5] text-white shadow' : 'text-[#53657D] hover:bg-[#EBEFF3]'}`}>
                            <List size={14} /> {t.list_view}
                        </button>
                        <button onClick={() => setViewMode('calendar')} className={`px-3 py-1.5 rounded flex items-center gap-1.5 text-xs sm:text-sm font-bold ${viewMode === 'calendar' ? 'bg-[#0081D5] text-white shadow' : 'text-[#53657D] hover:bg-[#EBEFF3]'}`}>
                            <Calendar size={14} /> {t.calendar_view}
                        </button>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        disabled={isGeneratingPdf}
                        onClick={async () => {
                            if (onOpenPdfExport) {
                                onOpenPdfExport(appts);
                                return;
                            }
                            setIsGeneratingPdf(true);
                            try {
                                await Logic.generateGroupPDF(appts, personalHolidays, academicYearStart, { lang });
                            } finally {
                                setIsGeneratingPdf(false);
                            }
                        }}
                        className="bg-white border border-[#0081D5] text-[#0081D5] px-3.5 py-2 rounded font-bold flex items-center gap-1.5 text-xs sm:text-sm hover:bg-[#0081D5]/10 disabled:opacity-60"
                    >
                        <Download size={15} /> {isGeneratingPdf ? '...' : t.download_pdf}
                    </button>
                    <button onClick={() => window.print()} className="bg-[#0081D5] text-white px-3.5 py-2 rounded font-bold flex items-center gap-1.5 text-xs sm:text-sm hover:bg-[#0081D5]/90">
                        <Printer size={15} /> {t.print_now}
                    </button>
                </div>
            </div>

            {/* Header */}
            <div className="pb-3 mb-4 border-b-2 border-[#0081D5]">
                <div className="flex justify-between items-end gap-3">
                    <div className="min-w-0">
                        <div className="text-lg sm:text-xl font-medium text-[#0081D5] font-brand mb-1 leading-none">Yearly Scheduler for Tutors</div>
                        <h1 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-[#374355] leading-tight break-words">{mainTitle}</h1>
                    </div>
                    <div className="text-right">
                        <div className="flex items-baseline gap-2 justify-end">
                            <span className="text-4xl font-bold text-[#374355]">{totalLessons}</span>
                            <span className="text-xs font-bold text-[#8393A7] uppercase tracking-widest">{t.tot_classes}</span>
                        </div>
                        <div className="text-xs text-[#8393A7] font-medium">{yearLabel} {t.acad_sched}</div>
                    </div>
                </div>
            </div>

            {/* Details Grid */}
            <div className="mb-6 bg-[#EBEFF3] p-4 rounded-lg border border-[#ADB9C9] text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <div className="mb-3">
                            <span className="font-bold text-[#8393A7] uppercase tracking-wider mr-2">{t.loc}:</span>
                            <span className="font-bold text-[#374355]">{locations}</span>
                        </div>

                        <div className="flex gap-2 flex-wrap">
                            {Object.entries(dayCounts).map(([day, count]) => (
                                <div key={day} className="bg-white border border-[#ADB9C9] px-2 py-1 rounded text-[10px] shadow-sm flex items-center gap-1">
                                    <span className="text-[#8393A7] font-bold">{day}</span>
                                    <span className="text-[#0081D5] font-bold bg-[#EBEFF3] px-1 rounded">{count}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div>
                        <div className="font-bold text-[#8393A7] uppercase tracking-wider mb-1">{t.inc_classes}</div>
                        <div className="space-y-1">
                            {appts.map(a => {
                                const days = (a.daysOfWeek || []).map(d => (lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS)[d]).join(', ');
                                const count = classCounts[a.id];
                                return (
                                    <div key={a.id} className="flex justify-between items-center bg-white px-2 py-1 rounded border border-[#ADB9C9]/50">
                                        <div className="font-bold text-[#374355] flex items-center gap-2">
                                            <div className="w-2 h-2 rounded-full" style={{ backgroundColor: Logic.getApptColor(a).hex }}></div>
                                            <span>{a.title} ({days})</span>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className="font-mono text-[#53657D]">{Logic.formatScheduleTimeSummary(a, lang)}</span>
                                            <span className="bg-[#EBEFF3] text-[#374355] px-1.5 rounded font-bold">{count}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </div>

            {/* VIEW MODE: CALENDAR */}
            {viewMode === 'calendar' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6 text-xs">
                    {Object.keys(calendarMonths).sort().map(monthKey => {
                        const days = calendarMonths[monthKey];
                        const firstDay = days[0];
                        const monthName = firstDay.toLocaleDateString(lang === 'ja' ? 'ja-JP' : 'en-US', { month: 'long', year: 'numeric' });
                        const startOffset = firstDay.getDay();

                        return (
                            <div key={monthKey} className="break-inside-avoid mb-4">
                                <h3 className="font-bold text-[#0081D5] mb-1.5 border-b border-[#0081D5]/20 text-sm">{monthName}</h3>
                                <div className="grid grid-cols-7 border-l border-t border-[#ADB9C9] text-center">
                                    {(lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS).map(d => (
                                        <div key={d} className="bg-[#EBEFF3] border-r border-b border-[#ADB9C9] text-[9px] text-[#8393A7] font-bold py-0.5">{lang === 'ja' ? d : d.charAt(0)}</div>
                                    ))}
                                    {Array.from({ length: startOffset }).map((_, i) => <div key={`empty-${i}`} className="bg-white border-r border-b border-[#ADB9C9]"></div>)}
                                    {days.map(date => {
                                        const dateStr = Logic.formatDateStr(date);
                                        const holiday = nationalHolidays[dateStr] || personalHolidays[dateStr];
                                        const activeLessons = getCalendarActiveLessons(date);
                                        const isHoliday = !!holiday;

                                        return (
                                            <div key={dateStr} className={`bg-white min-h-[40px] p-0.5 flex flex-col items-start justify-start border-r border-b border-[#ADB9C9] ${isHoliday ? 'bg-[#EBEFF3]/50' : ''}`}>
                                                <div className={`text-[9px] mb-0.5 w-full text-left leading-none ${isHoliday ? 'text-[#D1335B] font-bold' : 'text-[#374355]'}`}>{date.getDate()}</div>

                                                {isHoliday && (
                                                    <div className="text-[7px] leading-tight text-[#D1335B] break-words w-full">{holiday}</div>
                                                )}

                                                <div className="flex flex-col gap-0.5 w-full">
                                                    {activeLessons.map((appt, idx) => {
                                                        const color = Logic.getApptColor(appt);
                                                        return (
                                                            <div key={idx} className="flex items-center gap-1">
                                                                <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: color.hex }}></div>
                                                                <span className="text-[7px] font-bold leading-none truncate text-[#374355]">{appt.title}</span>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* VIEW MODE: LIST */}
            {viewMode === 'list' && (
                <div className="columns-2 md:columns-3 gap-6 text-xs">
                    {sortedKeys.map(key => {
                        const monthDays = groupedDates[key];
                        const firstDate = monthDays[0].date;
                        const monthLabel = firstDate.toLocaleDateString(lang === 'ja' ? 'ja-JP' : 'en-US', { year: 'numeric', month: 'long' });

                        return (
                            <div key={key} className="break-inside-avoid mb-6">
                                <h3 className="font-bold text-[#0081D5] border-b border-[#0081D5]/20 mb-2 pb-0.5 text-sm">
                                    {monthLabel}
                                </h3>
                                <div className="space-y-0.5">
                                    {monthDays.map((day, idx) => {
                                        const dateStr = lang === 'ja'
                                            ? `${day.date.getMonth() + 1}/${day.date.getDate()}`
                                            : day.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

                                        const weekday = day.date.toLocaleDateString(lang === 'ja' ? 'ja-JP' : 'en-US', { weekday: 'short' });

                                        let rowClass = "text-[#374355]";
                                        let statusContent = null;

                                        if (day.status === 'Holiday') {
                                            rowClass = "text-[#D1335B] opacity-80";
                                            statusContent = <span className="text-[10px]">{day.items[0]?.details || 'Holiday'}</span>;
                                        } else if (day.status === 'BookedOther') {
                                            rowClass = "text-[#8393A7] italic";
                                            statusContent = <span className="text-[10px]">{t.booked_other}</span>;
                                        } else if (day.status === 'Available') {
                                            rowClass = "text-[#ADB9C9]";
                                            statusContent = <span className="text-[10px] opacity-70">{t.no_lesson}</span>;
                                        }

                                        return (
                                            <div key={idx} className={`flex items-start border-b border-dotted border-gray-200 py-1 ${rowClass}`}>
                                                <div className="w-14 flex-shrink-0 font-medium">
                                                    {dateStr} <span className="text-[10px] opacity-70">({weekday})</span>
                                                </div>

                                                <div className="flex-1 flex flex-wrap gap-1 items-center">
                                                    {day.status === 'Lesson' ? (
                                                        day.items.map((item, i) => {
                                                            const color = Logic.getApptColor(item.appt!);
                                                            return (
                                                                <span key={i} className={`text-[10px] px-1.5 py-0.5 rounded leading-none whitespace-nowrap font-bold ${item.isSub ? 'bg-gray-200 text-gray-600' : `${color.light} ${color.text}`}`}>
                                                                    {item.appt!.title}{item.isSub ? '(S)' : ''}
                                                                </span>
                                                            );
                                                        })
                                                    ) : (
                                                        statusContent
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <div className="mt-8 pt-4 border-t border-[#EBEFF3] flex justify-between items-center text-[#ADB9C9] text-[10px]">
                <div className="font-brand font-bold text-[#0081D5]/50">Yearly Scheduler for Tutors</div>
                <div>{t.gen_on} {new Date().toLocaleDateString()}</div>
            </div>
        </div>
    );
};