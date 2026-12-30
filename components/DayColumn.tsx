import React, { useMemo } from 'react';
import { CONSTANTS } from '../constants';
import { Appointment, DayLayoutMap, Language } from '../types';
import { Logic } from '../utils/helpers';
import { AlertTriangle, Book, Users } from 'lucide-react';

interface DayColumnProps {
    day: string;
    dayIndex: number;
    appointments: Appointment[];
    dayLayout: DayLayoutMap;
    conflictingIds?: Set<string>;
    weekPattern?: 'all' | 'weekA' | 'weekB';
    onDragDrop: (e: React.DragEvent, dayIndex: number) => void;
    onSlotClick: (dayIndex: number, hour: number, minute: number) => void;
    onEditAppt: (appt: Appointment) => void;
    appointmentStats: Record<string, any[]>;
    lang: Language;
}

export const DayColumn: React.FC<DayColumnProps> = React.memo(({
    day,
    dayIndex,
    appointments,
    dayLayout,
    conflictingIds,
    weekPattern = 'all',
    onDragDrop,
    onSlotClick,
    onEditAppt,
    appointmentStats,
    lang
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];

    const sortedAppointments = useMemo(() => {
        return [...appointments].sort((a, b) =>
            (a.startHour * 60 + a.startMinute) - (b.startHour * 60 + b.startMinute)
        );
    }, [appointments]);

    const visibleAppointments = sortedAppointments.filter(
        a => a.startHour >= CONSTANTS.START_HOUR && a.startHour < CONSTANTS.END_HOUR
    );
    const offGridAppointments = sortedAppointments.filter(
        a => a.startHour < CONSTANTS.START_HOUR || a.startHour >= CONSTANTS.END_HOUR
    );

    const isCompactSunday = dayIndex === 0 && appointments.length === 0;
    const shortHeaderLabel = isCompactSunday
        ? (lang === 'ja' ? day : day.slice(0, 2))
        : day;

    const headerStyle = isCompactSunday
        ? 'bg-[#E5EAF0] text-[#8393A7]'
        : weekPattern === 'weekA'
            ? 'bg-indigo-50 text-indigo-900 border-b-indigo-200'
            : weekPattern === 'weekB'
                ? 'bg-amber-50 text-amber-900 border-b-amber-200'
                : 'bg-[#EBEFF3] text-[#374355]';

    const colWidthClass = isCompactSunday
        ? 'w-11 sm:w-12 lg:w-14 flex-shrink-0 bg-[#F4F6F9]'
        : 'flex-1 min-w-[115px] sm:min-w-[130px] lg:min-w-[140px] bg-white';

    return (
        <div className={`border-r border-[#ADB9C9] relative group flex flex-col ${colWidthClass}`}>
            {/* Header */}
            <div
                title={day}
                className={`h-10 border-b border-[#ADB9C9] flex items-center justify-center font-bold sticky top-0 z-10 shadow-sm box-border ${headerStyle} ${isCompactSunday ? 'text-[11px]' : 'text-sm'}`}
            >
                <span>{shortHeaderLabel}</span>
                {offGridAppointments.length > 0 && (
                    <button
                        onClick={() => onEditAppt(offGridAppointments[0])}
                        title={`${t.off_grid_notice}: ${offGridAppointments.map(a => a.title).join(', ')}`}
                        className="absolute right-1.5 text-[9px] font-bold bg-[#FF9947]/20 text-[#d97526] px-1.5 py-0.5 rounded border border-[#FF9947]/40 hover:bg-[#FF9947]/30"
                    >
                        {offGridAppointments.length} &lt;8am
                    </button>
                )}
            </div>

            {/* Grid Container - drag/drop handled directly on grid container so offsetY matches top exactly */}
            <div
                className="relative flex-1 overflow-hidden"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => onDragDrop(e, dayIndex)}
            >
                {/* Background Grid Lines */}
                {Array.from({ length: CONSTANTS.END_HOUR - CONSTANTS.START_HOUR }).map((_, i) => (
                    <div
                        key={i}
                        className={`border-t border-[#EBEFF3] transition-colors box-border first:border-t-0 ${isCompactSunday ? 'hover:bg-[#E5EAF0]/70' : 'hover:bg-[#EBEFF3]/40'}`}
                        style={{ height: CONSTANTS.PIXELS_PER_HOUR }}
                        onClick={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const mins = Math.floor(((e.clientY - rect.top) / CONSTANTS.PIXELS_PER_HOUR) * 60);
                            const snapMins = Math.round(mins / CONSTANTS.SNAP_MINUTES) * CONSTANTS.SNAP_MINUTES;
                            const totalMinutes = i * 60 + snapMins;
                            const clickHour = CONSTANTS.START_HOUR + Math.floor(totalMinutes / 60);
                            const clickMin = totalMinutes % 60;
                            if (clickHour < CONSTANTS.END_HOUR) {
                                onSlotClick(dayIndex, clickHour, clickMin);
                            }
                        }}
                    />
                ))}

                {/* Appointments */}
                {visibleAppointments.map((appt) => {
                    const minutesFromStart = (appt.startHour - CONSTANTS.START_HOUR) * 60 + appt.startMinute;
                    const top = (minutesFromStart / 60) * CONSTANTS.PIXELS_PER_HOUR;
                    const height = Math.max(24, (appt.durationMinutes / 60) * CONSTANTS.PIXELS_PER_HOUR);

                    const colorStyles = Logic.getApptColor(appt);

                    const layout = dayLayout.get(appt.id) || { col: 0, total: 1 };
                    const width = 100 / layout.total;
                    const left = layout.col * width;

                    const dayFreq = (appt.dayFrequencies && appt.dayFrequencies[dayIndex]) || appt.frequency || 'Weekly';
                    const hasConflict = conflictingIds
                        ? conflictingIds.has(appt.id)
                        : (layout.total > 1 && !appt.isSubstitute);

                    const scheduledCount = appointmentStats[appt.id] ? appointmentStats[appt.id].length : 0;
                    const isMismatch = scheduledCount !== appt.targetLessons;

                    const bgClass = appt.isSubstitute
                        ? 'bg-gray-100 bg-striped border-gray-400 text-gray-700'
                        : `${colorStyles.light} ${colorStyles.border} ${colorStyles.text}`;

                    const hasTextbooks = appt.textbooks && appt.textbooks.length > 0;
                    const studentCount = appt.roster ? appt.roster.length : 0;

                    const freqBadge = dayFreq === '1st_3rd'
                        ? { label: t.week_pattern_a_badge, cls: 'bg-indigo-600 text-white' }
                        : dayFreq === '2nd_4th'
                            ? { label: t.week_pattern_b_badge, cls: 'bg-amber-600 text-white' }
                            : dayFreq === 'Monthly'
                                ? { label: t.week_pattern_m_badge, cls: 'bg-slate-600 text-white' }
                                : null;

                    return (
                        <div
                            key={`${appt.id}-${dayIndex}`}
                            draggable
                            onDragStart={(e) => e.dataTransfer.setData("text/plain", appt.id)}
                            onClick={(e) => { e.stopPropagation(); onEditAppt(appt); }}
                            className={`absolute rounded px-1.5 py-1 text-[10px] border-l-4 shadow-sm cursor-pointer hover:shadow-md hover:scale-[1.01] transition-all overflow-hidden flex flex-col justify-between box-border ${bgClass}`}
                            style={{
                                top: `${top}px`,
                                height: `${height}px`,
                                left: `${left}%`,
                                width: `${width}%`,
                                zIndex: 10 + layout.col
                            }}
                        >
                            {/* Top Line: Title & Time */}
                            <div className="flex justify-between items-start leading-none mb-0.5 gap-1">
                                <div className="font-bold truncate text-[11px]">{appt.title || t.new_lesson}</div>
                                <div className="opacity-75 text-[9px] whitespace-nowrap">{Logic.formatTime(appt.startHour, appt.startMinute)}</div>
                            </div>

                            {(freqBadge || appt.isSubstitute) && (
                                <div className="flex items-center flex-wrap gap-1 mb-0.5">
                                    {freqBadge && (
                                        <span className={`px-1 py-0.5 rounded text-[8px] font-bold leading-none whitespace-nowrap shadow-sm ${freqBadge.cls}`}>
                                            {freqBadge.label}
                                        </span>
                                    )}
                                    {appt.isSubstitute && (
                                        <span className="text-[9px] font-bold italic text-gray-500">{t.sub}</span>
                                    )}
                                </div>
                            )}

                            {/* Bottom Line: Metadata & Indicators */}
                            <div className="flex justify-between items-end mt-auto gap-1">
                                <div className="flex items-center gap-1 min-w-0">
                                    {appt.location && (
                                        <div className="text-[9px] bg-white/60 px-1 rounded text-[#374355] truncate max-w-[90px]">
                                            {appt.location}
                                        </div>
                                    )}
                                    {studentCount > 0 && (
                                        <div className="bg-white/60 px-1 rounded text-[#374355] flex items-center gap-0.5 text-[9px] font-bold" title={`${studentCount} ${t.students}`}>
                                            <Users size={9} strokeWidth={2.5} />
                                            <span>{studentCount}</span>
                                        </div>
                                    )}
                                    {hasTextbooks && (
                                        <div className="bg-white/60 p-0.5 rounded text-[#374355] flex items-center" title={appt.textbooks?.join(', ')}>
                                            <Book size={9} strokeWidth={2.5} />
                                        </div>
                                    )}
                                    {appt.tags && appt.tags.length > 0 && (
                                        <div
                                            className="bg-[#A939B9]/15 text-[#8a2b98] px-1 rounded text-[8px] font-bold truncate max-w-[64px]"
                                            title={appt.tags.join(', ')}
                                        >
                                            #{appt.tags[0]}{appt.tags.length > 1 ? ` +${appt.tags.length - 1}` : ''}
                                        </div>
                                    )}
                                </div>
                                <div className="flex gap-1 ml-auto flex-shrink-0">
                                    {hasConflict && <AlertTriangle size={12} className="text-[#D1335B] font-bold animate-pulse" />}
                                    {isMismatch && !appt.isSubstitute && (
                                        <span className="font-bold text-[#D1335B] text-[9px] bg-white/60 px-1 rounded" title={`${scheduledCount} / ${appt.targetLessons}`}>
                                            {t.mismatch}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
});