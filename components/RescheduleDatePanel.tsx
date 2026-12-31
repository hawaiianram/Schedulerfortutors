import React, { useMemo, useState } from 'react';
import { Appointment, DayTimeOverride, Language, PersonalHolidays } from '../types';
import { CONSTANTS } from '../constants';
import { Logic } from '../utils/helpers';
import { MiniCalendarDatePicker } from './MiniCalendarDatePicker';
import { AlertTriangle, ArrowRightLeft, CalendarPlus, CheckCircle2, Clock, RotateCcw } from 'lucide-react';

interface Props {
    appt: Appointment;
    fromDateStr?: string; // If omitted, operates as "add one-off date" mode
    allAppointments: Appointment[];
    personalHolidays: PersonalHolidays;
    academicYearStart: number;
    lang: Language;
    onConfirm: (targetDateStr: string, timeOverride?: DayTimeOverride | null) => void;
    onCancel?: () => void;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const toTimeInputValue = (h: number, m: number) => `${pad2(h)}:${pad2(m)}`;
const parseTimeInputValue = (val: string): { h: number; m: number } | null => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(val.trim());
    if (!match) return null;
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isInteger(m) || m < 0 || m > 59) return null;
    return { h, m };
};

export const RescheduleDatePanel: React.FC<Props> = ({
    appt,
    fromDateStr,
    allAppointments,
    personalHolidays,
    academicYearStart,
    lang,
    onConfirm,
    onCancel
}) => {
    const isMove = Boolean(fromDateStr);
    const yearMin = `${academicYearStart}-04-01`;
    const yearMax = `${academicYearStart + 1}-03-31`;

    // Default to the source date so users can change time in-place OR pick a different date
    const [targetDate, setTargetDate] = useState<string>(() => fromDateStr || '');

    const sourceEffectiveTime = useMemo(() => {
        if (fromDateStr) {
            return Logic.getEffectiveTime(appt, Logic.parseLocalDate(fromDateStr).getDay(), fromDateStr);
        }
        return Logic.getEffectiveTime(appt);
    }, [appt, fromDateStr]);

    const [timeStr, setTimeStr] = useState<string>(() =>
        toTimeInputValue(sourceEffectiveTime.startHour, sourceEffectiveTime.startMinute)
    );
    const [durationStr, setDurationStr] = useState<string>(() => String(sourceEffectiveTime.durationMinutes));
    const [hasEditedTime, setHasEditedTime] = useState<boolean>(false);

    const parsedTime = useMemo(() => parseTimeInputValue(timeStr), [timeStr]);
    const parsedDuration = useMemo(() => {
        const n = parseInt(durationStr, 10);
        if (!Number.isFinite(n)) return sourceEffectiveTime.durationMinutes;
        return Math.min(720, Math.max(5, n));
    }, [durationStr, sourceEffectiveTime.durationMinutes]);

    const customTime: DayTimeOverride | null = useMemo(() => {
        if (!parsedTime) return null;
        return {
            startHour: parsedTime.h,
            startMinute: parsedTime.m,
            durationMinutes: parsedDuration
        };
    }, [parsedTime, parsedDuration]);

    const targetNormalTime = useMemo(() => {
        if (!targetDate) return null;
        return Logic.getNormalTimeForDate(appt, targetDate);
    }, [appt, targetDate]);

    const isTimeDifferentFromTargetNormal = useMemo(() => {
        if (!customTime || !targetNormalTime) return false;
        return (
            customTime.startHour !== targetNormalTime.startHour ||
            customTime.startMinute !== targetNormalTime.startMinute ||
            (customTime.durationMinutes ?? targetNormalTime.durationMinutes) !== targetNormalTime.durationMinutes
        );
    }, [customTime, targetNormalTime]);

    const isTimeChangedFromSource = useMemo(() => {
        if (!customTime) return false;
        return (
            customTime.startHour !== sourceEffectiveTime.startHour ||
            customTime.startMinute !== sourceEffectiveTime.startMinute ||
            (customTime.durationMinutes ?? sourceEffectiveTime.durationMinutes) !== sourceEffectiveTime.durationMinutes
        );
    }, [customTime, sourceEffectiveTime]);

    const isSameDate = Boolean(fromDateStr && targetDate === fromDateStr);
    const isDateChanged = Boolean(targetDate && targetDate !== fromDateStr);
    const hasExistingSourceOverride = Boolean(fromDateStr && appt.dateTimes?.[fromDateStr]);

    const inspection = useMemo(() => {
        if (!targetDate) return null;
        return Logic.inspectRescheduleTarget(
            appt,
            targetDate,
            allAppointments,
            personalHolidays,
            academicYearStart,
            customTime
        );
    }, [appt, targetDate, allAppointments, personalHolidays, academicYearStart, customTime]);

    const handleDateChange = (nextDate: string) => {
        setTargetDate(nextDate);
        // When picking a date in "add one-off" mode, adopt that weekday's normal time until user edits it
        if (!isMove && !hasEditedTime && nextDate) {
            const norm = Logic.getNormalTimeForDate(appt, nextDate);
            setTimeStr(toTimeInputValue(norm.startHour, norm.startMinute));
            setDurationStr(String(norm.durationMinutes));
        }
    };

    const handleResetToNormalTime = () => {
        if (!targetNormalTime) return;
        setTimeStr(toTimeInputValue(targetNormalTime.startHour, targetNormalTime.startMinute));
        setDurationStr(String(targetNormalTime.durationMinutes));
        setHasEditedTime(true);
    };

    const dayLabel = (dStr: string) => {
        const dt = Logic.parseLocalDate(dStr);
        const name = (lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS)[dt.getDay()];
        return `${name}, ${dt.getMonth() + 1}/${dt.getDate()}`;
    };

    const canSubmit = Boolean(
        targetDate &&
        parsedTime &&
        (isMove
            ? (isDateChanged
                ? !inspection?.alreadyScheduled
                : isTimeChangedFromSource)
            : !inspection?.alreadyScheduled)
    );

    const handleSubmit = () => {
        if (!canSubmit || !customTime) return;
        // Pass null when explicitly matching target normal time so redundant overrides are cleared
        const overrideToSend: DayTimeOverride | null = isTimeDifferentFromTargetNormal ? customTime : null;
        onConfirm(targetDate, overrideToSend);
    };

    const submitLabel = (() => {
        if (!isMove) {
            return isTimeDifferentFromTargetNormal
                ? (lang === 'ja' ? 'この日時で単発追加' : 'Add date with custom time')
                : (lang === 'ja' ? 'この単発日を追加' : 'Add one-off date');
        }
        if (isSameDate) {
            return isTimeDifferentFromTargetNormal
                ? (lang === 'ja' ? 'この回だけ時間を変更' : 'Update time for this lesson')
                : (lang === 'ja' ? '通常時間に戻す' : 'Reset to normal time');
        }
        return isTimeDifferentFromTargetNormal
            ? (lang === 'ja' ? 'この日時に振替する' : 'Move & change time')
            : (lang === 'ja' ? 'この日付に振替する' : 'Move this lesson');
    })();

    const endTotalMin = parsedTime ? parsedTime.h * 60 + parsedTime.m + parsedDuration : 0;
    const endLabel = parsedTime
        ? Logic.formatTime(Math.floor(endTotalMin / 60) % 24, endTotalMin % 60)
        : '';

    return (
        <div className="p-3 rounded-xl bg-[#EBEFF3]/65 border border-[#ADB9C9] space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[#374355] flex items-center gap-1.5">
                    {isMove ? (
                        <ArrowRightLeft size={13} className="text-[#0081D5]" />
                    ) : (
                        <CalendarPlus size={13} className="text-[#03BD5B]" />
                    )}
                    <span>
                        {isMove
                            ? (lang === 'ja' ? 'この回の日付・時間を変更' : 'Change date or time (one-off)')
                            : (lang === 'ja' ? '単発の振替・追加日を追加' : 'Add one-off / make-up date')}
                    </span>
                </div>
                {onCancel && (
                    <button
                        type="button"
                        onClick={onCancel}
                        className="text-[11px] font-bold text-[#53657D] hover:text-[#374355]"
                    >
                        {CONSTANTS.TRANSLATIONS[lang].cancel_btn}
                    </button>
                )}
            </div>

            <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#53657D] block">
                    {isMove
                        ? (lang === 'ja' ? '日付（そのままなら時間のみ変更）' : 'Date (keep as-is to change time only)')
                        : (lang === 'ja' ? '日付を選択' : 'Date')}
                </label>
                <MiniCalendarDatePicker
                    mode="single"
                    value={targetDate}
                    onChange={handleDateChange}
                    minDate={yearMin}
                    maxDate={yearMax}
                    academicYearStart={academicYearStart}
                    lang={lang}
                    compact
                    className="w-full"
                    placeholder={lang === 'ja' ? '日付を選択...' : 'Pick any date...'}
                />
            </div>

            {/* One-off Time Override Controls */}
            <div className="p-2.5 rounded-lg bg-white border border-[#ADB9C9]/70 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-[#374355] flex items-center gap-1">
                        <Clock size={12} className="text-[#0081D5]" />
                        <span>{lang === 'ja' ? 'この回の時間' : 'Time for this lesson'}</span>
                    </label>
                    {targetNormalTime && isTimeDifferentFromTargetNormal && (
                        <button
                            type="button"
                            onClick={handleResetToNormalTime}
                            className="text-[10px] font-bold text-[#0081D5] hover:underline flex items-center gap-0.5 whitespace-nowrap"
                        >
                            <RotateCcw size={10} />
                            {lang === 'ja'
                                ? `通常 (${Logic.formatTime(targetNormalTime.startHour, targetNormalTime.startMinute)})`
                                : `Normal (${Logic.formatTime(targetNormalTime.startHour, targetNormalTime.startMinute)})`}
                        </button>
                    )}
                </div>
                <div className="grid grid-cols-[1fr_92px] gap-2">
                    <div>
                        <input
                            type="time"
                            value={timeStr}
                            onChange={(e) => {
                                setTimeStr(e.target.value);
                                setHasEditedTime(true);
                            }}
                            aria-label={lang === 'ja' ? '開始時間' : 'Start time'}
                            className="w-full px-2.5 py-1.5 rounded-md border border-[#ADB9C9] text-xs font-bold text-[#374355] tabular-nums focus:ring-2 focus:ring-[#0081D5] outline-none bg-white"
                        />
                    </div>
                    <div className="relative flex items-center">
                        <input
                            type="number"
                            min={5}
                            max={720}
                            step={5}
                            value={durationStr}
                            onChange={(e) => {
                                setDurationStr(e.target.value);
                                setHasEditedTime(true);
                            }}
                            aria-label={lang === 'ja' ? '時間（分）' : 'Duration (minutes)'}
                            className="w-full pl-2.5 pr-8 py-1.5 rounded-md border border-[#ADB9C9] text-xs font-bold text-[#374355] tabular-nums focus:ring-2 focus:ring-[#0081D5] outline-none bg-white"
                        />
                        <span className="absolute right-2 text-[10px] font-bold text-[#8393A7] pointer-events-none">
                            {lang === 'ja' ? '分' : 'min'}
                        </span>
                    </div>
                </div>
                {parsedTime && (
                    <div className="flex items-center justify-between text-[10px] text-[#8393A7] tabular-nums">
                        <span>
                            {Logic.formatTime(parsedTime.h, parsedTime.m)} – {endLabel} ({parsedDuration}m)
                        </span>
                        {isTimeDifferentFromTargetNormal && (
                            <span className="font-bold text-[#d97526]">
                                {lang === 'ja' ? '通常と異なる時間' : 'Custom one-off time'}
                            </span>
                        )}
                    </div>
                )}
            </div>

            {inspection && (
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#53657D]">
                        <span className="font-bold text-[#374355]">{dayLabel(targetDate)}</span>
                        <span className="tabular-nums">
                            {Logic.formatTime(inspection.effectiveTime.startHour, inspection.effectiveTime.startMinute)}
                            {' · '}
                            {inspection.effectiveTime.durationMinutes}m
                        </span>
                    </div>

                    {isDateChanged && inspection.alreadyScheduled ? (
                        <div className="p-2 rounded-lg bg-[#D1335B]/10 border border-[#D1335B]/25 text-[#D1335B] font-bold flex items-center gap-1.5">
                            <AlertTriangle size={13} className="flex-shrink-0" />
                            <span>
                                {lang === 'ja'
                                    ? 'この日は既にこのレッスンが登録されています。'
                                    : 'This class is already scheduled on that date.'}
                            </span>
                        </div>
                    ) : !isMove && inspection.alreadyScheduled ? (
                        <div className="p-2 rounded-lg bg-[#D1335B]/10 border border-[#D1335B]/25 text-[#D1335B] font-bold flex items-center gap-1.5">
                            <AlertTriangle size={13} className="flex-shrink-0" />
                            <span>
                                {lang === 'ja'
                                    ? 'この日は既にこのレッスンが登録されています。'
                                    : 'This class is already scheduled on that date.'}
                            </span>
                        </div>
                    ) : isSameDate && !isTimeChangedFromSource ? (
                        <div className="p-2 rounded-lg bg-white border border-[#ADB9C9]/70 text-[#53657D] font-medium flex items-center gap-1.5">
                            <Clock size={13} className="flex-shrink-0 text-[#8393A7]" />
                            <span>
                                {hasExistingSourceOverride
                                    ? (lang === 'ja'
                                        ? '別の日付を選ぶか、時間・長さを変更してください。'
                                        : 'Pick another date or adjust the time above.')
                                    : (lang === 'ja'
                                        ? '別の日付を選ぶか、時間を変更してください。'
                                        : 'Pick another date or adjust the time above.')}
                            </span>
                        </div>
                    ) : inspection.conflicts.length > 0 ? (
                        <div className="p-2 rounded-lg bg-[#D1335B]/10 border border-[#D1335B]/25 text-[#D1335B] space-y-0.5">
                            <div className="font-bold flex items-center gap-1.5">
                                <AlertTriangle size={13} className="flex-shrink-0" />
                                <span>
                                    {lang === 'ja' ? '時間が重複しています:' : 'Overlaps with:'}
                                </span>
                            </div>
                            <div className="pl-5 text-[11px]">
                                {inspection.conflicts.map(c => {
                                    const eff = Logic.getEffectiveTime(c, inspection.dayOfWeek, targetDate);
                                    return `${c.title || 'Lesson'} (${Logic.formatTime(eff.startHour, eff.startMinute)})`;
                                }).join(', ')}
                            </div>
                        </div>
                    ) : inspection.holidayLabel ? (
                        <div className="p-2 rounded-lg bg-[#FF9947]/15 border border-[#FF9947]/40 text-[#92400E] font-medium flex items-center gap-1.5">
                            <AlertTriangle size={13} className="flex-shrink-0" />
                            <span>
                                {lang === 'ja'
                                    ? `休日設定あり（${inspection.holidayLabel}）。手動で振替可能です。`
                                    : `${inspection.holidayLabel} — you can still place this one-off lesson here.`}
                            </span>
                        </div>
                    ) : (
                        <div className="p-2 rounded-lg bg-[#03BD5B]/10 border border-[#03BD5B]/30 text-[#028741] font-bold flex items-center gap-1.5">
                            <CheckCircle2 size={13} className="flex-shrink-0" />
                            <span>
                                {isSameDate
                                    ? (lang === 'ja' ? 'この時間は空いています — 重複なし' : 'This time is open — no conflicts')
                                    : inspection.isDifferentWeekday
                                        ? (lang === 'ja' ? '空きあり（通常と異なる曜日の単発）' : 'Open slot (one-off on a different weekday)')
                                        : (lang === 'ja' ? '空きあり — 重複なし' : 'Open slot — no conflicts')}
                            </span>
                        </div>
                    )}
                </div>
            )}

            <button
                type="button"
                disabled={!canSubmit}
                onClick={handleSubmit}
                className="w-full py-2 px-3 rounded-lg bg-[#0081D5] hover:bg-[#0071bb] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
            >
                {isSameDate ? <Clock size={13} /> : isMove ? <ArrowRightLeft size={13} /> : <CalendarPlus size={13} />}
                <span>{submitLabel}</span>
            </button>
        </div>
    );
};
