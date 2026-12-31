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
        return [...appointments].sort((a, b) => {
            const ta = Logic.getEffectiveTime(a, dayIndex);
            const tb = Logic.getEffectiveTime(b, dayIndex);
            return (ta.startHour * 60 + ta.startMinute) - (tb.startHour * 60 + tb.startMinute);
        });
    }, [appointments, dayIndex]);

    const visibleAppointments = sortedAppointments.filter(a => {
        const eff = Logic.getEffectiveTime(a, dayIndex);
        return eff.startHour >= CONSTANTS.START_HOUR && eff.startHour < CONSTANTS.END_HOUR;
    });
    const offGridAppointments = sortedAppointments.filter(a => {
        const eff = Logic.getEffectiveTime(a, dayIndex);
        return eff.startHour < CONSTANTS.START_HOUR || eff.startHour >= CONSTANTS.END_HOUR;
    });

    const isCompactSunday = dayIndex === 0 && appointments.length === 0;
    const shortHeaderLabel = isCompactSunday
        ? (lang === 'ja' ? day : day.slice(0, 2))
        : day;

    const headerStyle = isCompactSunday
        ? 'bg-slate-50 text-slate-400'
        : weekPattern === 'weekA'
            ? 'bg-indigo-50/70 text-indigo-900 border-b-indigo-200'
            : weekPattern === 'weekB'
                ? 'bg-amber-50/70 text-amber-900 border-b-amber-200'
                : 'bg-slate-50 text-slate-700';

    const colWidthClass = isCompactSunday
        ? 'w-11 sm:w-12 lg:w-14 flex-shrink-0 bg-slate-50/60'
        : 'flex-1 min-w-[125px] sm:min-w-[140px] lg:min-w-[155px] bg-white';

    return (
        <div className={`border-r border-slate-200 last:border-r-0 relative group flex flex-col ${colWidthClass}`}>
            {/* Header */}
            <div
                title={day}
                className={`h-10 border-b border-slate-200 flex items-center justify-center font-semibold sticky top-0 z-10 box-border ${headerStyle} ${isCompactSunday ? 'text-[11px]' : 'text-xs'}`}
            >
                <span>{shortHeaderLabel}</span>
                {offGridAppointments.length > 0 && (
                    <button
                        onClick={() => onEditAppt(offGridAppointments[0])}
                        title={`${t.off_grid_notice}: ${offGridAppointments.map(a => a.title).join(', ')}`}
                        className="absolute right-1.5 text-[9px] font-semibold bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded border border-amber-200 hover:bg-amber-100"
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
                        className={`border-t border-slate-100 transition-colors box-border first:border-t-0 ${isCompactSunday ? 'hover:bg-slate-100/70' : 'hover:bg-slate-50'}`}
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
                    const effTime = Logic.getEffectiveTime(appt, dayIndex);
                    const minutesFromStart = (effTime.startHour - CONSTANTS.START_HOUR) * 60 + effTime.startMinute;
                    const top = (minutesFromStart / 60) * CONSTANTS.PIXELS_PER_HOUR;
                    const height = Math.max(26, (effTime.durationMinutes / 60) * CONSTANTS.PIXELS_PER_HOUR);

                    const endTotal = effTime.startHour * 60 + effTime.startMinute + effTime.durationMinutes;
                    const endHour = Math.floor(endTotal / 60);
                    const endMinute = endTotal % 60;

                    const colorStyles = Logic.getApptColor(appt);

                    const layout = dayLayout.get(appt.id) || { col: 0, total: 1 };
                    const width = 100 / layout.total;
                    const left = layout.col * width;

                    const effectiveWeeks = Logic.getEffectiveWeeksOfMonth(appt, dayIndex);
                    const hasConflict = conflictingIds
                        ? conflictingIds.has(appt.id)
                        : (layout.total > 1 && !appt.isSubstitute);

                    const scheduledCount = appointmentStats[appt.id] ? appointmentStats[appt.id].length : 0;
                    const isMismatch = scheduledCount !== appt.targetLessons;

                    const bgClass = appt.isSubstitute
                        ? 'bg-slate-100 bg-striped border-l-slate-400 text-slate-700'
                        : hasConflict
                            ? `${colorStyles.light} border-l-rose-500 ring-1 ring-rose-300 ${colorStyles.text}`
                            : `${colorStyles.light} ${colorStyles.border} ${colorStyles.text}`;

                    const hasTextbooks = appt.textbooks && appt.textbooks.length > 0;
                    const studentCount = appt.roster ? appt.roster.length : 0;
                    const freqBadge = Logic.formatWeeksBadge(effectiveWeeks, lang);
                    const timeRange = `${Logic.formatTime(effTime.startHour, effTime.startMinute)} – ${Logic.formatTime(endHour, endMinute)} (${effTime.durationMinutes}m)`;

                    const tooltipParts = [
                        appt.title || t.new_lesson,
                        timeRange,
                        appt.location ? `📍 ${appt.location}` : '',
                        studentCount > 0 ? `${studentCount} ${t.students}` : '',
                        hasTextbooks ? `Books: ${appt.textbooks?.join(', ')}` : '',
                        appt.tags && appt.tags.length > 0 ? appt.tags.map(tg => `#${tg}`).join(' ') : '',
                        `Scheduled: ${scheduledCount}/${appt.targetLessons}`,
                        hasConflict ? `⚠ ${t.conflicts}` : ''
                    ].filter(Boolean);

                    return (
                        <div
                            key={`${appt.id}-${dayIndex}`}
                            draggable
                            onDragStart={(e) => e.dataTransfer.setData("text/plain", appt.id)}
                            onClick={(e) => { e.stopPropagation(); onEditAppt(appt); }}
                            title={tooltipParts.join('\n')}
                            className={`absolute rounded-md px-2 py-1.5 text-[10px] border-l-[3px] border border-black/[0.04] cursor-pointer hover:shadow-md hover:brightness-[0.98] transition-all overflow-hidden flex flex-col justify-between box-border ${bgClass}`}
                            style={{
                                top: `${top + 1}px`,
                                height: `${Math.max(24, height - 2)}px`,
                                left: `calc(${left}% + 2px)`,
                                width: `calc(${width}% - 4px)`,
                                zIndex: 10 + layout.col
                            }}
                        >
                            {/* Primary Content: Title + Time + Week A/B */}
                            <div className="min-w-0">
                                <div className="flex items-start justify-between gap-1">
                                    <div className="font-semibold truncate text-[11px] leading-snug">{appt.title || t.new_lesson}</div>
                                    {hasConflict && <AlertTriangle size={11} className="text-rose-600 flex-shrink-0 mt-0.5" />}
                                </div>
                                {height >= 38 && (
                                    <div className="opacity-80 text-[10px] leading-tight truncate tabular-nums">
                                        {Logic.formatTime(effTime.startHour, effTime.startMinute)} ({effTime.durationMinutes}m)
                                    </div>
                                )}
                                {height >= 54 && (freqBadge || appt.isSubstitute) && (
                                    <div className="flex items-center flex-wrap gap-1 mt-1">
                                        {freqBadge && (
                                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold leading-none whitespace-nowrap ${freqBadge.cls}`}>
                                                {freqBadge.label}
                                            </span>
                                        )}
                                        {appt.isSubstitute && (
                                            <span className="text-[9px] font-semibold italic text-slate-600 bg-white/70 px-1 rounded">{t.sub}</span>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Quiet Secondary Metadata Line (only when card is tall enough) */}
                            {height >= 72 && (
                                <div className="flex items-center justify-between gap-1 mt-auto pt-1 min-w-0">
                                    <div className="flex items-center gap-1 min-w-0">
                                        {appt.location && (
                                            <span className="text-[9px] text-slate-600 truncate max-w-[110px]">
                                                {appt.location}
                                            </span>
                                        )}
                                        {studentCount > 0 && (
                                            <span className="bg-white/70 px-1 rounded text-slate-600 flex items-center gap-0.5 text-[9px] font-medium flex-shrink-0 tabular-nums">
                                                <Users size={9} />{studentCount}
                                            </span>
                                        )}
                                        {hasTextbooks && (
                                            <span className="bg-white/70 p-0.5 rounded text-slate-600 flex items-center flex-shrink-0">
                                                <Book size={9} />
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1 flex-shrink-0">
                                        {appt.tags && appt.tags.length > 0 && (
                                            <span className="bg-white/70 text-slate-600 px-1 rounded text-[9px] font-medium truncate max-w-[68px]">
                                                #{appt.tags[0]}
                                            </span>
                                        )}
                                        {isMismatch && !appt.isSubstitute && (
                                            <span className="font-semibold text-rose-700 text-[9px] bg-rose-50/90 px-1 rounded border border-rose-200/70 tabular-nums">
                                                {scheduledCount}/{appt.targetLessons}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
});