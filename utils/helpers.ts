import { CONSTANTS } from '../constants';
import {
    Appointment,
    DayTimeOverride,
    DayLayoutMap,
    PersonalHolidays,
    AnnualDate,
    ClientProfile,
    ClientType,
    RecurringBlackout,
    OneOffBlackout,
    ProgramQuota,
    Language,
    AutoScheduleParams,
    AutoScheduleCandidate,
    SeriesMemberScheduleResult,
    AutoScheduleResult,
    WeekInfo,
    CalendarEvent,
    CalendarEventCategory
} from '../types';

const pad2 = (n: number) => String(n).padStart(2, '0');

// Cache generated holidays per calendar year
const calendarYearHolidayCache = new Map<number, Record<string, string>>();
const academicYearHolidayCache = new Map<number, Record<string, string>>();

const nthWeekdayOfMonth = (year: number, monthIndex: number, weekday: number, nth: number): number => {
    const firstDay = new Date(year, monthIndex, 1).getDay();
    const firstOccurrence = 1 + ((weekday - firstDay + 7) % 7);
    return firstOccurrence + (nth - 1) * 7;
};

// Official National Astronomical Observatory approximation valid 1980–2099
const getVernalEquinoxDay = (year: number): number =>
    Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));

const getAutumnalEquinoxDay = (year: number): number =>
    Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4));

const getJapaneseHolidaysForCalendarYear = (year: number): Record<string, string> => {
    if (calendarYearHolidayCache.has(year)) {
        return calendarYearHolidayCache.get(year)!;
    }

    const holidays: Record<string, string> = {};
    const add = (m: number, d: number, name: string) => {
        holidays[`${year}-${pad2(m)}-${pad2(d)}`] = name;
    };

    // Fixed & Happy Monday holidays (current Japanese law)
    add(1, 1, "New Year's Day");
    add(1, nthWeekdayOfMonth(year, 0, 1, 2), "Coming of Age Day");
    add(2, 11, "Foundation Day");
    add(2, 23, "Emperor's Birthday");
    add(3, getVernalEquinoxDay(year), "Vernal Equinox");
    add(4, 29, "Showa Day");
    add(5, 3, "Constitution Memorial Day");
    add(5, 4, "Greenery Day");
    add(5, 5, "Children's Day");
    add(7, nthWeekdayOfMonth(year, 6, 1, 3), "Marine Day");
    add(8, 11, "Mountain Day");
    add(9, nthWeekdayOfMonth(year, 8, 1, 3), "Respect for the Aged Day");
    add(9, getAutumnalEquinoxDay(year), "Autumnal Equinox");
    add(10, nthWeekdayOfMonth(year, 9, 1, 2), "Sports Day");
    add(11, 3, "Culture Day");
    add(11, 23, "Labor Thanksgiving Day");

    const baseDates = new Set(Object.keys(holidays));

    // Citizen's Holiday (sandwich rule: non-Sunday weekday between two base holidays)
    for (let m = 0; m < 12; m++) {
        const daysInMonth = new Date(year, m + 1, 0).getDate();
        for (let d = 2; d < daysInMonth; d++) {
            const key = `${year}-${pad2(m + 1)}-${pad2(d)}`;
            if (baseDates.has(key)) continue;
            const date = new Date(year, m, d);
            if (date.getDay() === 0) continue;
            const prevKey = `${year}-${pad2(m + 1)}-${pad2(d - 1)}`;
            const nextKey = `${year}-${pad2(m + 1)}-${pad2(d + 1)}`;
            if (baseDates.has(prevKey) && baseDates.has(nextKey)) {
                holidays[key] = "Citizen's Holiday";
            }
        }
    }

    // Substitute / Observed Holiday (if a base holiday falls on Sunday, next non-holiday day is observed)
    const sortedBase = Array.from(baseDates).sort();
    sortedBase.forEach(dateStr => {
        const [y, m, d] = dateStr.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        if (dt.getDay() === 0) {
            const next = new Date(y, m - 1, d + 1);
            while (next.getFullYear() === year) {
                const nextKey = `${next.getFullYear()}-${pad2(next.getMonth() + 1)}-${pad2(next.getDate())}`;
                if (!holidays[nextKey]) {
                    holidays[nextKey] = "Observed Holiday";
                    break;
                }
                next.setDate(next.getDate() + 1);
            }
        }
    });

    calendarYearHolidayCache.set(year, holidays);
    return holidays;
};

// Module-level active client registry kept in sync by App.tsx so all date/export helpers
// automatically honor client-specific blackout rules without altering every call signature.
let activeClientsMap = new Map<string, ClientProfile>();

export const Logic = {
    setActiveClients: (clients: ClientProfile[]) => {
        const next = new Map<string, ClientProfile>();
        (clients || []).forEach(c => {
            if (c && c.id) next.set(c.id, c);
        });
        activeClientsMap = next;
    },

    getActiveClientById: (clientId?: string): ClientProfile | undefined => {
        return clientId ? activeClientsMap.get(clientId) : undefined;
    },
    formatAcademicYear: (startYear: number) => `${startYear}-${startYear + 1}`,

    formatAcademicYearHeader: (startYear: number, lang: Language) => {
        const range = `${startYear}-${startYear + 1}`;
        return lang === 'ja' ? `${range}年度` : `Academic Year ${range}`;
    },

    parseLocalDate: (dateStr: string): Date => {
        const [y, m, d] = dateStr.split('-').map(Number);
        return new Date(y, (m || 1) - 1, d || 1);
    },

    formatDateStr: (d: Date): string =>
        `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,

    formatTime: (h: number, m: number) => {
        const normalizedH = ((h % 24) + 24) % 24;
        const ampm = normalizedH >= 12 ? 'PM' : 'AM';
        const h12 = normalizedH % 12 || 12;
        return `${h12}:${pad2(m)} ${ampm}`;
    },

    getJapaneseHolidaysForYear: getJapaneseHolidaysForCalendarYear,

    getAcademicYearHolidays: (startYear: number): Record<string, string> => {
        if (academicYearHolidayCache.has(startYear)) {
            return academicYearHolidayCache.get(startYear)!;
        }
        const y1 = getJapaneseHolidaysForCalendarYear(startYear);
        const y2 = getJapaneseHolidaysForCalendarYear(startYear + 1);
        const startKey = `${startYear}-04-01`;
        const endKey = `${startYear + 1}-03-31`;
        const combined: Record<string, string> = {};

        Object.entries({ ...y1, ...y2 }).forEach(([dateStr, name]) => {
            if (dateStr >= startKey && dateStr <= endKey) {
                combined[dateStr] = name;
            }
        });

        academicYearHolidayCache.set(startYear, combined);
        return combined;
    },

    getDefaultPersonalHolidays: (
        startYear: number,
        options: { includeObon: boolean; includeWinter: boolean; sourceHolidays?: PersonalHolidays; copyFixedDates?: boolean }
    ): PersonalHolidays => {
        const result: PersonalHolidays = {};
        const startKey = `${startYear}-04-01`;
        const endKey = `${startYear + 1}-03-31`;

        if (options.copyFixedDates && options.sourceHolidays) {
            Object.entries(options.sourceHolidays).forEach(([dateStr, label]) => {
                const [, mStr, dStr] = dateStr.split('-');
                const m = Number(mStr);
                const d = Number(dStr);
                if (!m || !d) return;
                // Skip Obon & Winter if we're adding them fresh, or let them overwrite cleanly
                const targetYear = m >= 4 ? startYear : startYear + 1;
                const candidate = new Date(targetYear, m - 1, d);
                // Guard against Feb 29 on non-leap years
                if (candidate.getMonth() !== m - 1) return;
                const newKey = Logic.formatDateStr(candidate);
                if (newKey >= startKey && newKey <= endKey) {
                    result[newKey] = label;
                }
            });
        }

        if (options.includeObon) {
            for (let d = 13; d <= 16; d++) {
                result[`${startYear}-08-${pad2(d)}`] = "Obon";
            }
        }

        if (options.includeWinter) {
            result[`${startYear}-12-29`] = "Winter Vacation";
            result[`${startYear}-12-30`] = "Winter Vacation";
            result[`${startYear}-12-31`] = "Winter Vacation";
            result[`${startYear + 1}-01-02`] = "Winter Vacation";
        }

        return result;
    },

    sanitizeAppointment: (raw: any): Appointment => ({
        id: raw.id || Math.random().toString(36).slice(2, 11),
        title: raw.title || '',
        location: raw.location || '',
        frequency: raw.frequency || 'Weekly',
        targetLessons: typeof raw.targetLessons === 'number' && Number.isFinite(raw.targetLessons)
            ? Math.max(0, Math.floor(raw.targetLessons))
            : 35,
        completedLessons: typeof raw.completedLessons === 'number' && Number.isFinite(raw.completedLessons)
            ? Math.max(0, Math.floor(raw.completedLessons))
            : 0,
        daysOfWeek: Array.isArray(raw.daysOfWeek) && raw.daysOfWeek.length > 0
            ? raw.daysOfWeek
            : [typeof raw.dayOfWeek === 'number' ? raw.dayOfWeek : 0],
        ...(raw.dayFrequencies ? { dayFrequencies: raw.dayFrequencies } : {}),
        ...(raw.dayTimes && typeof raw.dayTimes === 'object'
            ? (() => {
                const cleaned = Logic.sanitizeDayTimes(raw.dayTimes);
                return cleaned ? { dayTimes: cleaned } : {};
            })()
            : {}),
        ...(raw.dateTimes && typeof raw.dateTimes === 'object'
            ? (() => {
                const cleaned = Logic.sanitizeDateTimes(raw.dateTimes);
                return cleaned ? { dateTimes: cleaned } : {};
            })()
            : {}),
        ...(Array.isArray(raw.weeksOfMonth)
            ? (() => {
                const nums: number[] = raw.weeksOfMonth
                    .map((n: unknown) => Math.floor(Number(n)))
                    .filter((n: number) => Number.isFinite(n) && n >= 1 && n <= 5);
                const cleaned = Array.from(new Set<number>(nums)).sort((a, b) => a - b);
                return cleaned.length > 0 ? { weeksOfMonth: cleaned } : {};
            })()
            : {}),
        startHour: typeof raw.startHour === 'number' && Number.isFinite(raw.startHour)
            ? Math.min(23, Math.max(0, Math.floor(raw.startHour)))
            : 9,
        startMinute: typeof raw.startMinute === 'number' && Number.isFinite(raw.startMinute)
            ? Math.min(59, Math.max(0, Math.floor(raw.startMinute)))
            : 0,
        durationMinutes: typeof raw.durationMinutes === 'number' && Number.isFinite(raw.durationMinutes) && raw.durationMinutes >= 5
            ? Math.min(720, Math.floor(raw.durationMinutes))
            : 45,
        roster: Array.isArray(raw.roster) ? raw.roster.filter((s: unknown) => typeof s === 'string' && s.trim() !== '') : [],
        textbooks: Array.isArray(raw.textbooks) ? raw.textbooks.filter((b: unknown) => typeof b === 'string' && b.trim() !== '') : [],
        tags: Array.isArray(raw.tags)
            ? Array.from(new Set(raw.tags.filter((tg: unknown) => typeof tg === 'string').map((tg: string) => tg.trim()).filter(Boolean)))
            : [],
        ...(typeof raw.color === 'string' && CONSTANTS.COLORS.some(c => c.name === raw.color) ? { color: raw.color } : {}),
        observeSummerVacation: Boolean(raw.observeSummerVacation),
        excludedDates: Array.isArray(raw.excludedDates) ? raw.excludedDates : [],
        additionalDates: Array.isArray(raw.additionalDates) ? raw.additionalDates : [],
        substituteDates: Array.isArray(raw.substituteDates) ? raw.substituteDates : [],
        ...(raw.substituteTeachers && typeof raw.substituteTeachers === 'object'
            ? {
                substituteTeachers: Object.fromEntries(
                    Object.entries(raw.substituteTeachers)
                        .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'string' && v.trim() !== '')
                        .map(([k, v]) => [k, (v as string).trim()])
                )
            }
            : {}),
        isSubstitute: Boolean(raw.isSubstitute),
        ...(typeof raw.clientId === 'string' && raw.clientId.trim() !== '' ? { clientId: raw.clientId.trim() } : {}),
        ...(typeof raw.programId === 'string' && raw.programId.trim() !== '' ? { programId: raw.programId.trim() } : {}),
    }),

    rolloverAppointment: (
        appt: Appointment,
        options: { keepRosters: boolean; keepTextbooks: boolean }
    ): Appointment => ({
        id: Math.random().toString(36).slice(2, 11),
        title: appt.title,
        location: appt.location,
        frequency: appt.frequency,
        ...(appt.dayFrequencies ? { dayFrequencies: { ...appt.dayFrequencies } } : {}),
        ...(appt.dayTimes ? { dayTimes: Logic.sanitizeDayTimes(appt.dayTimes) } : {}),
        ...(appt.weeksOfMonth && appt.weeksOfMonth.length > 0 ? { weeksOfMonth: [...appt.weeksOfMonth] } : {}),
        targetLessons: appt.targetLessons,
        completedLessons: 0,
        daysOfWeek: [...(appt.daysOfWeek || [])],
        startHour: appt.startHour,
        startMinute: appt.startMinute,
        durationMinutes: appt.durationMinutes,
        roster: options.keepRosters ? [...(appt.roster || [])] : [],
        textbooks: options.keepTextbooks ? [...(appt.textbooks || [])] : [],
        tags: [...(appt.tags || [])],
        ...(appt.color ? { color: appt.color } : {}),
        observeSummerVacation: Boolean(appt.observeSummerVacation),
        excludedDates: [],
        additionalDates: [],
        substituteDates: [],
        isSubstitute: Boolean(appt.isSubstitute),
        ...(appt.clientId ? { clientId: appt.clientId } : {}),
        ...(appt.programId ? { programId: appt.programId } : {}),
    }),

    sanitizeClientProfile: (raw: any): ClientProfile => {
        const type: ClientType = raw?.type === 'in_house' ? 'in_house' : 'dispatch';
        const clamp = (n: unknown, min: number, max: number, fallback: number) => {
            const parsed = Number(n);
            return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.floor(parsed))) : fallback;
        };
        const recurringBlackouts: RecurringBlackout[] = Array.isArray(raw?.recurringBlackouts)
            ? raw.recurringBlackouts
                .filter((b: any) => b && typeof b === 'object')
                .map((b: any) => ({
                    id: typeof b.id === 'string' && b.id.trim() ? b.id.trim() : Math.random().toString(36).slice(2, 10),
                    label: typeof b.label === 'string' && b.label.trim() ? b.label.trim() : 'No Lessons',
                    startMonth: clamp(b.startMonth, 1, 12, 8),
                    startDay: clamp(b.startDay, 1, 31, 1),
                    endMonth: clamp(b.endMonth, 1, 12, 8),
                    endDay: clamp(b.endDay, 1, 31, 31)
                }))
            : [];
        const oneOffBlackouts: OneOffBlackout[] = Array.isArray(raw?.oneOffBlackouts)
            ? raw.oneOffBlackouts
                .filter((b: any) => b && typeof b.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.startDate.trim()))
                .map((b: any) => {
                    const startDate = b.startDate.trim();
                    const rawEnd = typeof b.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.endDate.trim())
                        ? b.endDate.trim()
                        : startDate;
                    return {
                        id: typeof b.id === 'string' && b.id.trim() ? b.id.trim() : Math.random().toString(36).slice(2, 10),
                        label: typeof b.label === 'string' && b.label.trim() ? b.label.trim() : 'No Lessons',
                        startDate,
                        endDate: rawEnd < startDate ? startDate : rawEnd
                    };
                })
            : [];

        const programQuotas: ProgramQuota[] = Array.isArray(raw?.programQuotas)
            ? raw.programQuotas
                .filter((q: any) => q && typeof q === 'object' && typeof q.name === 'string' && q.name.trim())
                .map((q: any) => ({
                    id: typeof q.id === 'string' && q.id.trim() ? q.id.trim() : Math.random().toString(36).slice(2, 10),
                    name: q.name.trim(),
                    annualLessons: clamp(q.annualLessons, 1, 365, 42)
                }))
            : [];

        return {
            id: typeof raw?.id === 'string' && raw.id.trim() ? raw.id.trim() : Math.random().toString(36).slice(2, 10),
            name: typeof raw?.name === 'string' ? raw.name.trim() : '',
            type,
            ...(typeof raw?.defaultLocation === 'string' && raw.defaultLocation.trim() ? { defaultLocation: raw.defaultLocation.trim() } : {}),
            ...(typeof raw?.defaultColor === 'string' && CONSTANTS.COLORS.some(c => c.name === raw.defaultColor) ? { defaultColor: raw.defaultColor } : {}),
            ...(raw?.language === 'en' || raw?.language === 'ja' ? { language: raw.language } : {}),
            ...(typeof raw?.exportNote === 'string' && raw.exportNote.trim() ? { exportNote: raw.exportNote.trim() } : {}),
            ...(typeof raw?.exportFooter === 'string' && raw.exportFooter.trim() ? { exportFooter: raw.exportFooter.trim() } : {}),
            ...(typeof raw?.calendarPrefix === 'string' && raw.calendarPrefix.trim() ? { calendarPrefix: raw.calendarPrefix.trim() } : {}),
            skipNationalHolidays: raw?.skipNationalHolidays !== false,
            observeObon: raw?.observeObon !== false,
            observeSummerVacation: Boolean(raw?.observeSummerVacation),
            skipFifthWeek: Boolean(raw?.skipFifthWeek),
            ...(programQuotas.length > 0 ? { programQuotas } : {}),
            ...(typeof raw?.googleCalendarId === 'string' && raw.googleCalendarId.trim() ? { googleCalendarId: raw.googleCalendarId.trim() } : {}),
            ...(typeof raw?.googleCalendarName === 'string' && raw.googleCalendarName.trim() ? { googleCalendarName: raw.googleCalendarName.trim() } : {}),
            recurringBlackouts,
            ...(oneOffBlackouts.length > 0 ? { oneOffBlackouts } : {})
        };
    },

    // Resolves a month/day recurring rule inside Japanese Academic Year (Apr startYear .. Mar startYear+1)
    isDateInRecurringBlackout: (rule: RecurringBlackout, month1: number, day: number): boolean => {
        const md = month1 * 100 + day;
        const startMD = rule.startMonth * 100 + rule.startDay;
        const endMD = rule.endMonth * 100 + rule.endDay;
        if (startMD <= endMD) {
            return md >= startMD && md <= endMD;
        }
        // Wraps across New Year (e.g., Dec 20 .. Jan 10)
        return md >= startMD || md <= endMD;
    },

    isDateInClientBlackouts: (client: ClientProfile, dateStr: string): boolean => {
        const month1 = Number(dateStr.slice(5, 7));
        const day = Number(dateStr.slice(8, 10));
        if ((client.recurringBlackouts || []).some(r => Logic.isDateInRecurringBlackout(r, month1, day))) {
            return true;
        }
        if ((client.oneOffBlackouts || []).some(b => dateStr >= b.startDate && dateStr <= b.endDate)) {
            return true;
        }
        return false;
    },

    formatRecurringBlackoutRange: (rule: RecurringBlackout): string => {
        if (rule.startMonth === rule.endMonth && rule.startDay === rule.endDay) {
            return `${rule.startMonth}/${rule.startDay}`;
        }
        return `${rule.startMonth}/${rule.startDay}–${rule.endMonth}/${rule.endDay}`;
    },

    sanitizeWeeksOfMonth: (weeks: number[] | undefined | null): number[] | undefined => {
        if (!Array.isArray(weeks)) return undefined;
        const cleaned = Array.from(new Set(
            weeks
                .map(n => Math.floor(Number(n)))
                .filter(n => Number.isFinite(n) && n >= 1 && n <= 5)
        )).sort((a, b) => a - b);
        return cleaned.length > 0 ? cleaned : undefined;
    },

    weeksFromFrequency: (freq: string): number[] => {
        if (freq === '1st_3rd') return [1, 3];
        if (freq === '2nd_4th') return [2, 4];
        if (freq === 'Monthly') return [1];
        return [1, 2, 3, 4, 5];
    },

    frequencyFromWeeks: (weeks: number[]): 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly' => {
        const key = [...weeks].sort((a, b) => a - b).join(',');
        if (key === '1,3') return '1st_3rd';
        if (key === '2,4') return '2nd_4th';
        if (key === '1') return 'Monthly';
        return 'Weekly';
    },

    getEffectiveWeeksOfMonth: (
        source: {
            frequency?: string;
            dayFrequencies?: Record<number, string>;
            weeksOfMonth?: number[];
        },
        dayOfWeek?: number
    ): number[] => {
        if (dayOfWeek !== undefined && source.dayFrequencies && source.dayFrequencies[dayOfWeek]) {
            return Logic.weeksFromFrequency(source.dayFrequencies[dayOfWeek]);
        }
        const cleaned = Logic.sanitizeWeeksOfMonth(source.weeksOfMonth);
        if (cleaned) return cleaned;
        return Logic.weeksFromFrequency(source.frequency || 'Weekly');
    },

    sanitizeDayTimes: (raw: any): Record<number, DayTimeOverride> | undefined => {
        if (!raw || typeof raw !== 'object') return undefined;
        const result: Record<number, DayTimeOverride> = {};
        Object.entries(raw).forEach(([k, v]: [string, any]) => {
            const d = Number(k);
            if (!Number.isInteger(d) || d < 0 || d > 6 || !v || typeof v !== 'object') return;
            const h = Number(v.startHour);
            const m = Number(v.startMinute);
            if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isInteger(m) || m < 0 || m > 59) return;
            const dur = v.durationMinutes !== undefined ? Number(v.durationMinutes) : undefined;
            result[d] = {
                startHour: h,
                startMinute: m,
                ...(dur !== undefined && Number.isFinite(dur) && dur >= 5 ? { durationMinutes: Math.floor(dur) } : {})
            };
        });
        return Object.keys(result).length > 0 ? result : undefined;
    },

    sanitizeDateTimes: (raw: any): Record<string, DayTimeOverride> | undefined => {
        if (!raw || typeof raw !== 'object') return undefined;
        const result: Record<string, DayTimeOverride> = {};
        Object.entries(raw).forEach(([k, v]: [string, any]) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') return;
            const h = Number(v.startHour);
            const m = Number(v.startMinute);
            if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isInteger(m) || m < 0 || m > 59) return;
            const dur = v.durationMinutes !== undefined ? Number(v.durationMinutes) : undefined;
            result[k] = {
                startHour: h,
                startMinute: m,
                ...(dur !== undefined && Number.isFinite(dur) && dur >= 5 ? { durationMinutes: Math.min(720, Math.floor(dur)) } : {})
            };
        });
        return Object.keys(result).length > 0 ? result : undefined;
    },

    getEffectiveTime: (
        appt: {
            startHour: number;
            startMinute: number;
            durationMinutes: number;
            dayTimes?: Record<number, DayTimeOverride>;
            dateTimes?: Record<string, DayTimeOverride>;
        },
        dayOfWeek?: number,
        dateStr?: string
    ): { startHour: number; startMinute: number; durationMinutes: number } => {
        if (dateStr && appt.dateTimes && appt.dateTimes[dateStr]) {
            const ov = appt.dateTimes[dateStr];
            return {
                startHour: ov.startHour,
                startMinute: ov.startMinute,
                durationMinutes: ov.durationMinutes && ov.durationMinutes >= 5 ? ov.durationMinutes : appt.durationMinutes
            };
        }
        if (dayOfWeek !== undefined && appt.dayTimes && appt.dayTimes[dayOfWeek]) {
            const ov = appt.dayTimes[dayOfWeek];
            return {
                startHour: ov.startHour,
                startMinute: ov.startMinute,
                durationMinutes: ov.durationMinutes && ov.durationMinutes >= 5 ? ov.durationMinutes : appt.durationMinutes
            };
        }
        return {
            startHour: appt.startHour,
            startMinute: appt.startMinute,
            durationMinutes: appt.durationMinutes
        };
    },

    getNormalTimeForDate: (
        appt: {
            startHour: number;
            startMinute: number;
            durationMinutes: number;
            dayTimes?: Record<number, DayTimeOverride>;
        },
        dateStr: string
    ): { startHour: number; startMinute: number; durationMinutes: number } => {
        const dow = Logic.parseLocalDate(dateStr).getDay();
        return Logic.getEffectiveTime(appt, dow);
    },

    hasCustomDateTime: (
        appt: { dateTimes?: Record<string, DayTimeOverride> },
        dateStr: string
    ): boolean => Boolean(dateStr && appt.dateTimes && appt.dateTimes[dateStr]),

    setLessonDateTimeOverride: (
        appt: Appointment,
        dateStr: string,
        timeOverride?: DayTimeOverride | null
    ): Appointment => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return appt;
        const nextDateTimes = appt.dateTimes ? { ...appt.dateTimes } : {};

        if (!timeOverride) {
            delete nextDateTimes[dateStr];
        } else {
            const normal = Logic.getNormalTimeForDate(appt, dateStr);
            const dur = timeOverride.durationMinutes && timeOverride.durationMinutes >= 5
                ? Math.min(720, Math.floor(timeOverride.durationMinutes))
                : normal.durationMinutes;
            const sameAsNormal =
                timeOverride.startHour === normal.startHour &&
                timeOverride.startMinute === normal.startMinute &&
                dur === normal.durationMinutes;

            if (sameAsNormal) {
                delete nextDateTimes[dateStr];
            } else {
                nextDateTimes[dateStr] = {
                    startHour: Math.min(23, Math.max(0, Math.floor(timeOverride.startHour))),
                    startMinute: Math.min(59, Math.max(0, Math.floor(timeOverride.startMinute))),
                    durationMinutes: dur
                };
            }
        }

        const cleaned = Logic.sanitizeDateTimes(nextDateTimes);
        return {
            ...appt,
            ...(cleaned ? { dateTimes: cleaned } : { dateTimes: undefined })
        };
    },

    hasCustomDayTimes: (
        appt: { daysOfWeek?: number[]; startHour: number; startMinute: number; durationMinutes: number; dayTimes?: Record<number, DayTimeOverride> }
    ): boolean => {
        if (!appt.dayTimes || !appt.daysOfWeek || appt.daysOfWeek.length < 2) return false;
        const base = `${appt.startHour}:${appt.startMinute}:${appt.durationMinutes}`;
        const sigs = new Set(appt.daysOfWeek.map(d => {
            const t = Logic.getEffectiveTime(appt, d);
            return `${t.startHour}:${t.startMinute}:${t.durationMinutes}`;
        }));
        return sigs.size > 1 || (sigs.size === 1 && !sigs.has(base));
    },

    formatScheduleTimeSummary: (
        appt: { daysOfWeek?: number[]; startHour: number; startMinute: number; durationMinutes: number; dayTimes?: Record<number, DayTimeOverride> },
        lang: Language
    ): string => {
        const dayNames = lang === 'ja' ? CONSTANTS.DAYS_JP : CONSTANTS.DAYS;
        if (Logic.hasCustomDayTimes(appt) && appt.daysOfWeek) {
            return [...appt.daysOfWeek]
                .sort((a, b) => a - b)
                .map(d => {
                    const eff = Logic.getEffectiveTime(appt, d);
                    return `${dayNames[d]} ${Logic.formatTime(eff.startHour, eff.startMinute)}`;
                })
                .join(' / ');
        }
        return Logic.formatTime(appt.startHour, appt.startMinute);
    },

    formatWeeksBadge: (weeks: number[], lang: Language): { label: string; cls: string } | null => {
        const key = [...weeks].sort((a, b) => a - b).join(',');
        if (key === '1,2,3,4,5' || key === '') return null;
        const t = CONSTANTS.TRANSLATIONS[lang];
        if (key === '1,3') return { label: t.week_pattern_a_badge, cls: 'bg-indigo-600 text-white' };
        if (key === '2,4') return { label: t.week_pattern_b_badge, cls: 'bg-amber-600 text-white' };
        if (key === '1') return { label: t.week_pattern_m_badge, cls: 'bg-slate-600 text-white' };
        if (key === '1,2,3,4') {
            return { label: lang === 'ja' ? '第1–4週' : 'Wks 1–4', cls: 'bg-teal-600 text-white' };
        }
        const joined = weeks.join('·');
        return {
            label: lang === 'ja' ? `第${joined}週` : (weeks.length === 1 ? `Wk ${joined}` : `Wks ${joined}`),
            cls: 'bg-purple-600 text-white'
        };
    },

    getClientBlackoutMap: (client: ClientProfile, academicYearStart: number): PersonalHolidays => {
        const map: PersonalHolidays = {};
        const start = new Date(academicYearStart, 3, 1);
        const end = new Date(academicYearStart + 1, 2, 31);
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            const dateStr = Logic.formatDateStr(d);
            const m1 = d.getMonth() + 1;
            const day = d.getDate();
            const matchedRecurring = (client.recurringBlackouts || []).find(r =>
                Logic.isDateInRecurringBlackout(r, m1, day)
            );
            if (matchedRecurring) {
                map[dateStr] = matchedRecurring.label;
                continue;
            }
            const matchedOneOff = (client.oneOffBlackouts || []).find(b =>
                dateStr >= b.startDate && dateStr <= b.endDate
            );
            if (matchedOneOff) {
                map[dateStr] = matchedOneOff.label;
            }
        }
        return map;
    },

    sanitizeCalendarEvent: (raw: any): CalendarEvent => {
        const startDate = typeof raw?.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate.trim())
            ? raw.startDate.trim()
            : '';
        const rawEnd = typeof raw?.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.endDate.trim())
            ? raw.endDate.trim()
            : startDate;
        const endDate = startDate && rawEnd < startDate ? startDate : rawEnd;
        const category: CalendarEventCategory =
            raw?.category === 'travel' || raw?.category === 'event' || raw?.category === 'no_lesson'
                ? raw.category
                : (raw?.blocksLessons === false ? 'event' : 'no_lesson');
        return {
            id: typeof raw?.id === 'string' && raw.id.trim()
                ? raw.id.trim()
                : Math.random().toString(36).slice(2, 11),
            title: typeof raw?.title === 'string' ? raw.title.trim() : '',
            startDate,
            endDate,
            blocksLessons: typeof raw?.blocksLessons === 'boolean' ? raw.blocksLessons : category !== 'event',
            category,
            ...(typeof raw?.notes === 'string' && raw.notes.trim() ? { notes: raw.notes.trim() } : {})
        };
    },

    expandEventDates: (event: CalendarEvent): string[] => {
        if (!event.startDate || !event.endDate) return [];
        const start = Logic.parseLocalDate(event.startDate);
        const end = Logic.parseLocalDate(event.endDate);
        if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return [];
        const out: string[] = [];
        const cursor = new Date(start);
        // Safety cap: 400 days prevents runaway loops on malformed dates
        let guard = 0;
        while (cursor <= end && guard < 400) {
            out.push(Logic.formatDateStr(cursor));
            cursor.setDate(cursor.getDate() + 1);
            guard++;
        }
        return out;
    },

    getEventDayCount: (event: CalendarEvent): number => {
        return Logic.expandEventDates(event).length;
    },

    getEffectiveHolidays: (
        personalHolidays: PersonalHolidays,
        events?: CalendarEvent[]
    ): PersonalHolidays => {
        if (!events || events.length === 0) return personalHolidays;
        const blockingEvents = events.filter(e => e.blocksLessons && e.startDate && e.endDate);
        if (blockingEvents.length === 0) return personalHolidays;
        const merged: PersonalHolidays = { ...personalHolidays };
        blockingEvents.forEach(ev => {
            const label = ev.title || 'Event';
            Logic.expandEventDates(ev).forEach(dateStr => {
                // Keep explicit personal holiday label if both exist; otherwise use event title
                if (!merged[dateStr]) {
                    merged[dateStr] = label;
                }
            });
        });
        return merged;
    },

    getEventsByDateMap: (events?: CalendarEvent[]): Map<string, CalendarEvent[]> => {
        const map = new Map<string, CalendarEvent[]>();
        if (!events || events.length === 0) return map;
        events.forEach(ev => {
            if (!ev.startDate || !ev.endDate) return;
            Logic.expandEventDates(ev).forEach(dateStr => {
                const list = map.get(dateStr) || [];
                list.push(ev);
                map.set(dateStr, list);
            });
        });
        return map;
    },

    getEventCategoryStyle: (category: CalendarEventCategory) => {
        switch (category) {
            case 'travel':
                return {
                    bg: 'bg-[#00897B]',
                    softBg: 'bg-[#00897B]/12',
                    border: 'border-[#00897B]/35',
                    text: 'text-[#00695C]',
                    hex: '#00897B',
                    dot: 'bg-[#00897B]'
                };
            case 'event':
                return {
                    bg: 'bg-[#F59E0B]',
                    softBg: 'bg-[#F59E0B]/15',
                    border: 'border-[#F59E0B]/40',
                    text: 'text-[#B45309]',
                    hex: '#F59E0B',
                    dot: 'bg-[#F59E0B]'
                };
            case 'no_lesson':
            default:
                return {
                    bg: 'bg-[#5E35B1]',
                    softBg: 'bg-[#5E35B1]/12',
                    border: 'border-[#5E35B1]/35',
                    text: 'text-[#4527A0]',
                    hex: '#5E35B1',
                    dot: 'bg-[#5E35B1]'
                };
        }
    },

    // Uses explicit user-selected color when set, else stable color hash based on ID
    getApptColor: (appt: Appointment) => {
        if (appt.color) {
            const match = CONSTANTS.COLORS.find(c => c.name === appt.color);
            if (match) return match;
        }
        let hash = 0;
        const idStr = appt.id || appt.title || '';
        for (let i = 0; i < idStr.length; i++) {
            hash = idStr.charCodeAt(i) + ((hash << 5) - hash);
        }
        const index = Math.abs(hash) % CONSTANTS.COLORS.length;
        return CONSTANTS.COLORS[index];
    },

    getPDFColor: (appt: Appointment): [number, number, number] => {
        const colorObj = Logic.getApptColor(appt);
        const hex = colorObj.hex;
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? [
            parseInt(result[1], 16),
            parseInt(result[2], 16),
            parseInt(result[3], 16)
        ] : [0, 0, 0];
    },

    isObon: (m: number, d: number) => m === 7 && d >= 13 && d <= 16,
    isSummerVacation: (m: number, d: number) => (m === 6 && d >= 20) || (m === 7),

    isStandardLessonDay: (
        appt: Appointment,
        dateStr: string,
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        ignoreExclusions: boolean = false
    ) => {
        const d = Logic.parseLocalDate(dateStr);
        const month = d.getMonth();
        const dateNum = d.getDate();
        const dayOfWeek = d.getDay();

        if (!appt.daysOfWeek || !appt.daysOfWeek.includes(dayOfWeek)) return false;

        const nationalHolidays = Logic.getAcademicYearHolidays(academicYearStart);
        const client = appt.clientId ? activeClientsMap.get(appt.clientId) : undefined;
        if (client) {
            if (client.skipNationalHolidays !== false && nationalHolidays[dateStr]) return false;
            if (personalHolidays[dateStr]) return false;
            if (client.observeObon !== false && Logic.isObon(month, dateNum)) return false;
            if ((appt.observeSummerVacation || client.observeSummerVacation) && Logic.isSummerVacation(month, dateNum)) return false;
            if (Logic.isDateInClientBlackouts(client, dateStr)) return false;
            if (client.skipFifthWeek && Math.floor((dateNum - 1) / 7) + 1 === 5) return false;
        } else {
            if (nationalHolidays[dateStr] || personalHolidays[dateStr]) return false;
            if (Logic.isObon(month, dateNum)) return false;
            if (appt.observeSummerVacation && Logic.isSummerVacation(month, dateNum)) return false;
        }

        const effectiveWeeks = Logic.getEffectiveWeeksOfMonth(appt, dayOfWeek);
        if (effectiveWeeks.length < 5) {
            const occ = Math.floor((dateNum - 1) / 7) + 1;
            if (!effectiveWeeks.includes(occ)) return false;
        }

        if (!ignoreExclusions) {
            if (appt.excludedDates && appt.excludedDates.includes(dateStr)) return false;
        }

        return true;
    },

    getAnnualLessonDates: (
        appt: Appointment,
        personalHolidays: PersonalHolidays,
        academicYearStart: number
    ): AnnualDate[] => {
        const dates: AnnualDate[] = [];
        const standardDateStrings = new Set<string>();
        let count = 0;
        const start = new Date(academicYearStart, 3, 1);
        const end = new Date(academicYearStart + 1, 2, 31);

        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            const dateStr = Logic.formatDateStr(d);
            if (Logic.isStandardLessonDay(appt, dateStr, personalHolidays, academicYearStart)) {
                standardDateStrings.add(dateStr);
            }
        }

        if (appt.additionalDates) appt.additionalDates.forEach(d => standardDateStrings.add(d));
        if (appt.excludedDates) appt.excludedDates.forEach(d => standardDateStrings.delete(d));

        const startKey = `${academicYearStart}-04-01`;
        const endKey = `${academicYearStart + 1}-03-31`;

        Array.from(standardDateStrings)
            .filter(dateStr => dateStr >= startKey && dateStr <= endKey)
            .sort()
            .forEach(dateStr => {
                count++;
                const isSub = Boolean(appt.substituteDates && appt.substituteDates.includes(dateStr));
                dates.push({ date: Logic.parseLocalDate(dateStr), lessonNum: count, isSub });
            });

        return dates;
    },

    getCombinedSchedule: (
        appts: Appointment[],
        personalHolidays: PersonalHolidays,
        academicYearStart: number
    ) => {
        const dateMap = new Map<string, { date: Date, items: any[] }>();

        appts.forEach(appt => {
            const lessons = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);
            lessons.forEach(l => {
                const dateKey = Logic.formatDateStr(l.date);
                if (!dateMap.has(dateKey)) {
                    dateMap.set(dateKey, { date: l.date, items: [] });
                }
                const eff = Logic.getEffectiveTime(appt, l.date.getDay(), dateKey);
                dateMap.get(dateKey)!.items.push({
                    appt,
                    lessonNum: l.lessonNum,
                    isSub: l.isSub,
                    timeStr: Logic.formatTime(eff.startHour, eff.startMinute)
                });
            });
        });

        dateMap.forEach((entry, dateKey) => {
            const dow = entry.date.getDay();
            entry.items.sort((a, b) => {
                const ta = Logic.getEffectiveTime(a.appt, dow, dateKey);
                const tb = Logic.getEffectiveTime(b.appt, dow, dateKey);
                return (ta.startHour * 60 + ta.startMinute) - (tb.startHour * 60 + tb.startMinute);
            });
        });

        return Array.from(dateMap.values()).sort((a, b) => a.date.getTime() - b.date.getTime());
    },

    getAcademicYearDays: (academicYearStart: number) => {
        const days: Date[] = [];
        const start = new Date(academicYearStart, 3, 1);
        const end = new Date(academicYearStart + 1, 2, 31);
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            days.push(new Date(d));
        }
        return days;
    },

    calculateLayout: (dayAppts: Appointment[], dayIndex?: number, dateStr?: string): DayLayoutMap => {
        const getSlot = (a: Appointment) => Logic.getEffectiveTime(a, dayIndex, dateStr);
        const sorted = [...dayAppts].sort((a, b) => {
            const ta = getSlot(a);
            const tb = getSlot(b);
            return (ta.startHour * 60 + ta.startMinute) - (tb.startHour * 60 + tb.startMinute) || (tb.durationMinutes - ta.durationMinutes);
        });
        const layout = new Map();
        const clusters: Appointment[][] = [];

        sorted.forEach(appt => {
            const tAppt = getSlot(appt);
            const apptStart = tAppt.startHour * 60 + tAppt.startMinute;
            const apptEnd = apptStart + tAppt.durationMinutes;

            const overlappingClusters = clusters.filter(cluster =>
                cluster.some(cAppt => {
                    const tc = getSlot(cAppt);
                    const cStart = tc.startHour * 60 + tc.startMinute;
                    const cEnd = cStart + tc.durationMinutes;
                    return apptStart < cEnd && apptEnd > cStart;
                })
            );

            if (overlappingClusters.length > 0) {
                const merged = overlappingClusters.flat();
                merged.push(appt);
                for (let i = clusters.length - 1; i >= 0; i--) {
                    if (overlappingClusters.includes(clusters[i])) clusters.splice(i, 1);
                }
                clusters.push(merged);
            } else {
                clusters.push([appt]);
            }
        });

        clusters.forEach(cluster => {
            const cols: Appointment[][] = [];
            cluster.forEach(appt => {
                const tAppt = getSlot(appt);
                const start = tAppt.startHour * 60 + tAppt.startMinute;
                const end = start + tAppt.durationMinutes;
                let placed = false;

                for (let i = 0; i < cols.length; i++) {
                    const hasOverlap = cols[i].some(e => {
                        const te = getSlot(e);
                        const eStart = te.startHour * 60 + te.startMinute;
                        const eEnd = eStart + te.durationMinutes;
                        return start < eEnd && end > eStart;
                    });
                    if (!hasOverlap) {
                        cols[i].push(appt);
                        layout.set(appt.id, { col: i, total: 0 });
                        placed = true;
                        break;
                    }
                }
                if (!placed) {
                    cols.push([appt]);
                    layout.set(appt.id, { col: cols.length - 1, total: 0 });
                }
            });
            cluster.forEach(appt => layout.set(appt.id, { ...layout.get(appt.id), total: cols.length }));
        });
        return layout;
    },

    sanitizeFilename: (raw: string, fallback: string = 'schedule'): string => {
        const cleaned = (raw || '')
            .replace(/[\\/:*?"<>|\x00-\x1f]+/g, '')
            .replace(/\s+/g, '_')
            .replace(/_+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 80);
        return cleaned || fallback;
    },

    downloadCSV: (filename: string, rows: any[][]) => {
        // Prepend UTF-8 BOM so Excel preserves Japanese characters
        const csvContent = '\uFEFF' + rows.map(e => e.map(cell => `"${(String(cell ?? '')).replace(/"/g, '""')}"`).join(",")).join("\r\n");
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    },

    generateICal: (
        appointments: Appointment[],
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        privacyMode: boolean = false
    ): { eventCount: number; filename: string } | null => {
        const yearLabel = Logic.formatAcademicYear(academicYearStart);

        const formatLocalICal = (d: Date) =>
            `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;

        const formatUtcICal = (d: Date) =>
            `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;

        const formatDateWithTime = (baseDate: Date, h: number, m: number, addMinutes: number = 0) => {
            const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), h, m + addMinutes, 0);
            return formatLocalICal(dt);
        };

        const escapeText = (str: string) =>
            (str || '')
                .replace(/\\/g, '\\\\')
                .replace(/\r\n|\r|\n/g, '\\n')
                .replace(/;/g, '\\;')
                .replace(/,/g, '\\,');

        // RFC 5545 line folding: max 75 UTF-8 octets per line
        const encoder = new TextEncoder();
        const foldLine = (line: string): string => {
            if (encoder.encode(line).length <= 75) return line;
            const parts: string[] = [];
            let current = '';
            let currentBytes = 0;
            for (const ch of line) {
                const chBytes = encoder.encode(ch).length;
                const limit = parts.length === 0 ? 75 : 74; // Continuation lines start with 1 space
                if (currentBytes + chBytes > limit && current.length > 0) {
                    parts.push(current);
                    current = ch;
                    currentBytes = chBytes;
                } else {
                    current += ch;
                    currentBytes += chBytes;
                }
            }
            if (current.length > 0) parts.push(current);
            return parts.join('\r\n ');
        };

        const pushLine = (lines: string[], line: string) => {
            lines.push(foldLine(line));
        };

        const matchesWeeks = (dateNum: number, weeks: number[]): boolean => {
            if (weeks.length >= 5) return true;
            const occ = Math.floor((dateNum - 1) / 7) + 1;
            return weeks.includes(occ);
        };

        const getDayCode = (dayIndex: number) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][dayIndex];
        const buildDescription = (appt: Appointment) => {
            const descLines: string[] = [];
            if (privacyMode) {
                descLines.push(`STUDENTS: ${appt.roster ? appt.roster.length : 0}`);
            } else if (appt.roster?.length) {
                descLines.push("STUDENTS:");
                appt.roster.forEach(s => descLines.push(`• ${s}`));
            }
            if (appt.textbooks?.length) {
                if (descLines.length > 0) descLines.push("");
                descLines.push("MATERIALS:");
                appt.textbooks.forEach(b => descLines.push(`• ${b}`));
            }
            return escapeText(descLines.join("\n"));
        };

        const tzid = 'Asia/Tokyo';
        const lines: string[] = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//YearlySchedulerForTutors//EN",
            "CALSCALE:GREGORIAN",
            "METHOD:PUBLISH",
            `X-WR-TIMEZONE:${tzid}`,
            "BEGIN:VTIMEZONE",
            `TZID:${tzid}`,
            "BEGIN:STANDARD",
            "DTSTART:19700101T000000",
            "TZOFFSETFROM:+0900",
            "TZOFFSETTO:+0900",
            "TZNAME:JST",
            "END:STANDARD",
            "END:VTIMEZONE"
        ];

        const dtStampUtc = formatUtcICal(new Date());
        // End of academic year in JST (23:59:59 JST = 14:59:59 UTC same day)
        const untilUtc = `${academicYearStart + 1}0331T145959Z`;
        const yearEnd = new Date(academicYearStart + 1, 2, 31);
        let eventCount = 0;

        appointments.forEach(appt => {
            const activeDays = Array.from(new Set(appt.daysOfWeek || [])).filter(d => d >= 0 && d <= 6);
            const annualDates = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);
            if (annualDates.length === 0) return;

            const client = appt.clientId ? activeClientsMap.get(appt.clientId) : undefined;
            const rawTitle = appt.title?.trim() || 'Lesson';
            const prefix = client?.calendarPrefix?.trim();
            const safeTitle = prefix && !rawTitle.startsWith(prefix) ? `${prefix} ${rawTitle}` : rawTitle;
            const description = buildDescription(appt);
            const categoriesLine = appt.tags && appt.tags.length > 0
                ? appt.tags.map(tg => escapeText(tg)).join(',')
                : '';

            activeDays.forEach(dayIdx => {
                const effectiveWeeks = Logic.getEffectiveWeeksOfMonth(appt, dayIdx);
                const dayCode = getDayCode(dayIdx);

                // Find the FIRST date in the academic year matching BOTH weekday and week-of-month rule
                // so RFC 5545 clients never generate a phantom instance on an unmatched DTSTART
                const startDate = new Date(academicYearStart, 3, 1);
                while (startDate.getDay() !== dayIdx) {
                    startDate.setDate(startDate.getDate() + 1);
                }

                const theoreticalDates: string[] = [];
                let firstMatchingDate: Date | null = null;
                for (let curr = new Date(startDate); curr <= yearEnd; curr.setDate(curr.getDate() + 7)) {
                    if (matchesWeeks(curr.getDate(), effectiveWeeks)) {
                        if (!firstMatchingDate) firstMatchingDate = new Date(curr);
                        theoreticalDates.push(Logic.formatDateStr(curr));
                    }
                }

                const allActualDates = annualDates
                    .filter(({ date }) => date.getDay() === dayIdx)
                    .map(({ date }) => Logic.formatDateStr(date));

                if (allActualDates.length === 0) return;

                // Split out dates that have a one-off custom time override so they emit as standalone VEVENTs
                const customTimeDates = allActualDates.filter(dStr => Boolean(appt.dateTimes?.[dStr]));
                const regularActualDates = allActualDates.filter(dStr => !appt.dateTimes?.[dStr]);
                const effTime = Logic.getEffectiveTime(appt, dayIdx);

                if (regularActualDates.length > 0) {
                    const exDates = theoreticalDates.filter(td => !regularActualDates.includes(td));
                    const rDates = regularActualDates.filter(ad => !theoreticalDates.includes(ad));

                    let rrule = "";
                    if (firstMatchingDate) {
                        if (effectiveWeeks.length >= 5) {
                            rrule = `FREQ=WEEKLY;BYDAY=${dayCode};UNTIL=${untilUtc}`;
                        } else {
                            const byDay = effectiveWeeks.map(w => `${w}${dayCode}`).join(',');
                            rrule = `FREQ=MONTHLY;BYDAY=${byDay};UNTIL=${untilUtc}`;
                        }
                    }

                    const useRRule = Boolean(firstMatchingDate && theoreticalDates.length > 0 && regularActualDates.some(d => theoreticalDates.includes(d)));
                    const eventStart = useRRule ? firstMatchingDate! : Logic.parseLocalDate(regularActualDates[0]);
                    const duration = Math.max(5, effTime.durationMinutes || 45);
                    const dtStart = formatDateWithTime(eventStart, effTime.startHour, effTime.startMinute, 0);
                    const dtEnd = formatDateWithTime(eventStart, effTime.startHour, effTime.startMinute, duration);

                    lines.push("BEGIN:VEVENT");
                    pushLine(lines, `UID:${appt.id}-${academicYearStart}-${dayIdx}@yearlyscheduler`);
                    pushLine(lines, `DTSTAMP:${dtStampUtc}`);
                    pushLine(lines, `DTSTART;TZID=${tzid}:${dtStart}`);
                    pushLine(lines, `DTEND;TZID=${tzid}:${dtEnd}`);

                    if (useRRule && rrule) {
                        pushLine(lines, `RRULE:${rrule}`);
                        if (exDates.length > 0) {
                            const exDateStrings = exDates.map(dStr =>
                                formatDateWithTime(Logic.parseLocalDate(dStr), effTime.startHour, effTime.startMinute, 0)
                            );
                            pushLine(lines, `EXDATE;TZID=${tzid}:${exDateStrings.join(',')}`);
                        }
                        if (rDates.length > 0) {
                            const rDateStrings = rDates.map(dStr =>
                                formatDateWithTime(Logic.parseLocalDate(dStr), effTime.startHour, effTime.startMinute, 0)
                            );
                            pushLine(lines, `RDATE;TZID=${tzid}:${rDateStrings.join(',')}`);
                        }
                    } else if (regularActualDates.length > 1) {
                        const rDateStrings = regularActualDates.slice(1).map(dStr =>
                            formatDateWithTime(Logic.parseLocalDate(dStr), effTime.startHour, effTime.startMinute, 0)
                        );
                        pushLine(lines, `RDATE;TZID=${tzid}:${rDateStrings.join(',')}`);
                    }

                    pushLine(lines, `SUMMARY:${escapeText(safeTitle)}`);
                    if (appt.location) pushLine(lines, `LOCATION:${escapeText(appt.location)}`);
                    if (description) pushLine(lines, `DESCRIPTION:${description}`);
                    if (categoriesLine) pushLine(lines, `CATEGORIES:${categoriesLine}`);
                    pushLine(lines, "STATUS:CONFIRMED");
                    lines.push("END:VEVENT");
                    eventCount++;
                }

                // Emit standalone VEVENTs for dates with custom one-off times
                customTimeDates.forEach(dStr => {
                    const dtObj = Logic.parseLocalDate(dStr);
                    const ovEff = Logic.getEffectiveTime(appt, dayIdx, dStr);
                    const duration = Math.max(5, ovEff.durationMinutes || 45);
                    const dtStart = formatDateWithTime(dtObj, ovEff.startHour, ovEff.startMinute, 0);
                    const dtEnd = formatDateWithTime(dtObj, ovEff.startHour, ovEff.startMinute, duration);

                    lines.push("BEGIN:VEVENT");
                    pushLine(lines, `UID:${appt.id}-${academicYearStart}-${dStr}-time@yearlyscheduler`);
                    pushLine(lines, `DTSTAMP:${dtStampUtc}`);
                    pushLine(lines, `DTSTART;TZID=${tzid}:${dtStart}`);
                    pushLine(lines, `DTEND;TZID=${tzid}:${dtEnd}`);
                    pushLine(lines, `SUMMARY:${escapeText(safeTitle)}`);
                    if (appt.location) pushLine(lines, `LOCATION:${escapeText(appt.location)}`);
                    if (description) pushLine(lines, `DESCRIPTION:${description}`);
                    if (categoriesLine) pushLine(lines, `CATEGORIES:${categoriesLine}`);
                    pushLine(lines, "STATUS:CONFIRMED");
                    lines.push("END:VEVENT");
                    eventCount++;
                });
            });

            // Handle manual additions on weekdays NOT in the recurring pattern
            const offDayDates = annualDates.filter(ad => !activeDays.includes(ad.date.getDay()));
            if (offDayDates.length > 0) {
                const offDayCustom = offDayDates.filter(ad => Boolean(appt.dateTimes?.[Logic.formatDateStr(ad.date)]));
                const offDayRegular = offDayDates.filter(ad => !appt.dateTimes?.[Logic.formatDateStr(ad.date)]);

                if (offDayRegular.length > 0) {
                    const firstOff = offDayRegular[0].date;
                    const firstEff = Logic.getEffectiveTime(appt, firstOff.getDay());
                    const duration = Math.max(5, firstEff.durationMinutes || 45);
                    const dtStart = formatDateWithTime(firstOff, firstEff.startHour, firstEff.startMinute, 0);
                    const dtEnd = formatDateWithTime(firstOff, firstEff.startHour, firstEff.startMinute, duration);

                    lines.push("BEGIN:VEVENT");
                    pushLine(lines, `UID:${appt.id}-${academicYearStart}-extras@yearlyscheduler`);
                    pushLine(lines, `DTSTAMP:${dtStampUtc}`);
                    pushLine(lines, `DTSTART;TZID=${tzid}:${dtStart}`);
                    pushLine(lines, `DTEND;TZID=${tzid}:${dtEnd}`);
                    if (offDayRegular.length > 1) {
                        const rDateStrings = offDayRegular.slice(1).map(ad => {
                            const adEff = Logic.getEffectiveTime(appt, ad.date.getDay());
                            return formatDateWithTime(ad.date, adEff.startHour, adEff.startMinute, 0);
                        });
                        pushLine(lines, `RDATE;TZID=${tzid}:${rDateStrings.join(',')}`);
                    }
                    pushLine(lines, `SUMMARY:${escapeText(safeTitle)} (Extra)`);
                    if (appt.location) pushLine(lines, `LOCATION:${escapeText(appt.location)}`);
                    if (description) pushLine(lines, `DESCRIPTION:${description}`);
                    if (categoriesLine) pushLine(lines, `CATEGORIES:${categoriesLine}`);
                    pushLine(lines, "STATUS:CONFIRMED");
                    lines.push("END:VEVENT");
                    eventCount++;
                }

                offDayCustom.forEach(ad => {
                    const dStr = Logic.formatDateStr(ad.date);
                    const adEff = Logic.getEffectiveTime(appt, ad.date.getDay(), dStr);
                    const duration = Math.max(5, adEff.durationMinutes || 45);
                    const dtStart = formatDateWithTime(ad.date, adEff.startHour, adEff.startMinute, 0);
                    const dtEnd = formatDateWithTime(ad.date, adEff.startHour, adEff.startMinute, duration);

                    lines.push("BEGIN:VEVENT");
                    pushLine(lines, `UID:${appt.id}-${academicYearStart}-${dStr}-extra@yearlyscheduler`);
                    pushLine(lines, `DTSTAMP:${dtStampUtc}`);
                    pushLine(lines, `DTSTART;TZID=${tzid}:${dtStart}`);
                    pushLine(lines, `DTEND;TZID=${tzid}:${dtEnd}`);
                    pushLine(lines, `SUMMARY:${escapeText(safeTitle)} (Extra)`);
                    if (appt.location) pushLine(lines, `LOCATION:${escapeText(appt.location)}`);
                    if (description) pushLine(lines, `DESCRIPTION:${description}`);
                    if (categoriesLine) pushLine(lines, `CATEGORIES:${categoriesLine}`);
                    pushLine(lines, "STATUS:CONFIRMED");
                    lines.push("END:VEVENT");
                    eventCount++;
                });
            }
        });

        if (eventCount === 0) return null;

        lines.push("END:VCALENDAR");
        const icalContent = lines.join("\r\n") + "\r\n";

        const baseName = appointments.length === 1
            ? Logic.sanitizeFilename(appointments[0].title, 'class')
            : 'full_schedule';
        const filename = `${baseName}_${yearLabel}.ics`;

        const blob = new Blob([icalContent], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);

        return { eventCount, filename };
    },

    // Bilingual (JP/EN) Text Generator
    generateBilingualLineText: (
        appt: Appointment,
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        template?: string
    ) => {
        const dates = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);
        const yearLabel = Logic.formatAcademicYear(academicYearStart);
        const usedTemplate = template || CONSTANTS.DEFAULT_MESSAGE_TEMPLATE;

        const groupedDates: Record<string, string[]> = {};
        const monthOrder: string[] = [];

        dates.forEach(({ date }) => {
            const monthName = date.toLocaleDateString('en-US', { month: 'short' });
            if (!groupedDates[monthName]) {
                groupedDates[monthName] = [];
                monthOrder.push(monthName);
            }
            const dateStr = Logic.formatDateStr(date);
            if (appt.dateTimes?.[dateStr]) {
                const eff = Logic.getEffectiveTime(appt, date.getDay(), dateStr);
                groupedDates[monthName].push(`${date.getDate()} (${Logic.formatTime(eff.startHour, eff.startMinute)})`);
            } else {
                groupedDates[monthName].push(String(date.getDate()));
            }
        });

        const datesString = monthOrder.map(month => `${month}: ${groupedDates[month].join(', ')}`).join('\n');

        const hasVaryingTimes = Logic.hasCustomDayTimes(appt);
        const startTimeLabel = hasVaryingTimes
            ? Logic.formatScheduleTimeSummary(appt, 'en')
            : Logic.formatTime(appt.startHour, appt.startMinute);
        const endTimeLabel = hasVaryingTimes
            ? [...(appt.daysOfWeek || [])].sort((a, b) => a - b).map(d => {
                const eff = Logic.getEffectiveTime(appt, d);
                const endMin = eff.startMinute + eff.durationMinutes;
                return `${CONSTANTS.DAYS[d]} ${Logic.formatTime(eff.startHour + Math.floor(endMin / 60), endMin % 60)}`;
            }).join(' / ')
            : (() => {
                const endTimeMin = appt.startMinute + appt.durationMinutes;
                const endH = appt.startHour + Math.floor(endTimeMin / 60);
                const endM = endTimeMin % 60;
                return Logic.formatTime(endH, endM);
            })();

        const baseText = usedTemplate
            .replace(/{{year}}/g, yearLabel)
            .replace(/{{title}}/g, appt.title)
            .replace(/{{location}}/g, appt.location)
            .replace(/{{startTime}}/g, startTimeLabel)
            .replace(/{{endTime}}/g, endTimeLabel)
            .replace(/{{dates}}/g, datesString)
            .replace(/{{count}}/g, dates.length.toString())
            .replace(/.*\{\{fee\}\}.*\n?/g, '');
        const client = appt.clientId ? activeClientsMap.get(appt.clientId) : undefined;
        return client?.exportFooter ? `${baseText.trim()}\n\n${client.exportFooter}` : baseText;
    },

    generatePDF: async (
        appt: Appointment,
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        opts?: { client?: ClientProfile; lang?: Language }
    ) => {
        return Logic.generateGroupPDF([appt], personalHolidays, academicYearStart, opts);
    },

    generateGroupPDF: async (
        appts: Appointment[],
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        opts?: { client?: ClientProfile; lang?: Language }
    ): Promise<{ pageCount: number; filename: string } | null> => {
        if (!appts || appts.length === 0) return null;
        const { downloadA4Pdf, suggestPdfDefaults } = await import('./pdfExport');
        const allClients = Array.from(activeClientsMap.values());
        const defaults = suggestPdfDefaults(appts, allClients, opts?.lang || 'en', opts?.client);
        return downloadA4Pdf(appts, personalHolidays, academicYearStart, defaults);
    },

    getFifthWeekFillCandidates: (
        appt: Appointment,
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        allAppointments: Appointment[]
    ): {
        currentCount: number;
        shortfall: number;
        candidates: Array<{ dateStr: string; conflicts: string[] }>;
    } => {
        const currentDates = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);
        const currentCount = currentDates.length;
        const shortfall = Math.max(0, (appt.targetLessons || 0) - currentCount);
        const existingSet = new Set(currentDates.map(d => Logic.formatDateStr(d.date)));

        const client = appt.clientId ? activeClientsMap.get(appt.clientId) : undefined;
        const nationalHolidays = Logic.getAcademicYearHolidays(academicYearStart);
        const scheduleMap = Logic.buildScheduleMapByDate(allAppointments, personalHolidays, academicYearStart, appt.id);

        const start = new Date(academicYearStart, 3, 1);
        const end = new Date(academicYearStart + 1, 2, 31);
        const free: Array<{ dateStr: string; conflicts: string[] }> = [];
        const busy: Array<{ dateStr: string; conflicts: string[] }> = [];

        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            const dow = d.getDay();
            if (!(appt.daysOfWeek || []).includes(dow)) continue;
            const dateNum = d.getDate();
            if (Math.floor((dateNum - 1) / 7) + 1 !== 5) continue;

            const dateStr = Logic.formatDateStr(d);
            if (existingSet.has(dateStr)) continue;

            const month = d.getMonth();
            if (personalHolidays[dateStr]) continue;
            if (client) {
                if (client.skipNationalHolidays !== false && nationalHolidays[dateStr]) continue;
                if (client.observeObon !== false && Logic.isObon(month, dateNum)) continue;
                if ((appt.observeSummerVacation || client.observeSummerVacation) && Logic.isSummerVacation(month, dateNum)) continue;
                if (Logic.isDateInClientBlackouts(client, dateStr)) continue;
            } else {
                if (nationalHolidays[dateStr]) continue;
                if (Logic.isObon(month, dateNum)) continue;
                if (appt.observeSummerVacation && Logic.isSummerVacation(month, dateNum)) continue;
            }

            const eff = Logic.getEffectiveTime(appt, dow);
            const conflicts = Logic.findConflictsOnDate(
                dateStr,
                eff.startHour,
                eff.startMinute,
                eff.durationMinutes,
                scheduleMap,
                appt.id
            ).map(c => c.title || 'Lesson');

            if (conflicts.length === 0) free.push({ dateStr, conflicts: [] });
            else busy.push({ dateStr, conflicts });
        }

        return { currentCount, shortfall, candidates: [...free, ...busy] };
    },

    applyFifthWeekAutoFill: (
        appt: Appointment,
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        allAppointments: Appointment[]
    ): { updated: Appointment; addedDates: string[] } => {
        const info = Logic.getFifthWeekFillCandidates(appt, personalHolidays, academicYearStart, allAppointments);
        if (info.shortfall <= 0) return { updated: appt, addedDates: [] };
        const freeOnly = info.candidates.filter(c => c.conflicts.length === 0).slice(0, info.shortfall);
        if (freeOnly.length === 0) return { updated: appt, addedDates: [] };

        const addedDates = freeOnly.map(c => c.dateStr);
        const addedSet = new Set(addedDates);
        const nextAdditional = Array.from(new Set([...(appt.additionalDates || []), ...addedDates])).sort();
        const nextExcluded = (appt.excludedDates || []).filter(d => !addedSet.has(d));

        return {
            updated: {
                ...appt,
                additionalDates: nextAdditional,
                excludedDates: nextExcluded
            },
            addedDates
        };
    },

    findNearestOpenDates: (
        appt: Appointment,
        fromDateStr: string,
        allAppointments: Appointment[],
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        limit: number = 3
    ): string[] => {
        const yearMin = `${academicYearStart}-04-01`;
        const yearMax = `${academicYearStart + 1}-03-31`;
        const fromDate = Logic.parseLocalDate(fromDateStr);
        const nationalHolidays = Logic.getAcademicYearHolidays(academicYearStart);
        const scheduleMap = Logic.buildScheduleMapByDate(allAppointments, personalHolidays, academicYearStart, appt.id);
        const ownDates = new Set(
            Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart).map(d => Logic.formatDateStr(d.date))
        );
        const preferredDays = new Set(appt.daysOfWeek || []);

        const candidates: { dateStr: string; dist: number; preferredDay: boolean }[] = [];
        const start = new Date(academicYearStart, 3, 1);
        const end = new Date(academicYearStart + 1, 2, 31);

        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            const dateStr = Logic.formatDateStr(d);
            if (dateStr === fromDateStr || dateStr < yearMin || dateStr > yearMax) continue;
            if (ownDates.has(dateStr)) continue;
            if (nationalHolidays[dateStr] || personalHolidays[dateStr]) continue;
            if (Logic.isObon(d.getMonth(), d.getDate())) continue;
            if (appt.observeSummerVacation && Logic.isSummerVacation(d.getMonth(), d.getDate())) continue;

            const eff = Logic.getEffectiveTime(appt, d.getDay());
            const conflicts = Logic.findConflictsOnDate(
                dateStr,
                eff.startHour,
                eff.startMinute,
                eff.durationMinutes,
                scheduleMap,
                appt.id
            );
            if (conflicts.length > 0) continue;

            const dist = Math.abs(d.getTime() - fromDate.getTime());
            const isPreferredDay = preferredDays.has(d.getDay());
            candidates.push({ dateStr, dist, preferredDay: isPreferredDay });
        }

        candidates.sort((a, b) => {
            if (a.preferredDay !== b.preferredDay) return a.preferredDay ? -1 : 1;
            return a.dist - b.dist;
        });

        return candidates.slice(0, limit).map(c => c.dateStr);
    },

    generateAppointmentCSV: (appt: Appointment, personalHolidays: PersonalHolidays, academicYearStart: number) => {
        const yearLabel = Logic.formatAcademicYear(academicYearStart);
        const dates = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);
        const headers = ['Lesson #', 'Date', 'Day', 'Start Time', 'Duration', 'Class', 'Location', 'Tags', 'Substitute?'];
        const rows = dates.map(({ date, lessonNum, isSub }) => {
            const dStr = Logic.formatDateStr(date);
            const eff = Logic.getEffectiveTime(appt, date.getDay(), dStr);
            return [
                lessonNum,
                dStr,
                CONSTANTS.DAYS[date.getDay()],
                Logic.formatTime(eff.startHour, eff.startMinute),
                eff.durationMinutes,
                appt.title,
                appt.location,
                (appt.tags || []).join('; '),
                isSub ? 'Yes' : 'No'
            ];
        });
        Logic.downloadCSV(`${Logic.sanitizeFilename(appt.title, 'class')}_${yearLabel}_schedule.csv`, [headers, ...rows]);
    },

    generateLineSummary: (appointments: Appointment[], academicYearStart: number) => {
        const yearLabel = Logic.formatAcademicYear(academicYearStart);
        let text = `📅 ${yearLabel} Class Schedule Summary\n\n`;
        appointments.forEach(appt => {
            text += `📌 ${appt.title}\n`;
            if (Logic.hasCustomDayTimes(appt) && appt.daysOfWeek) {
                const slots = [...appt.daysOfWeek].sort((a, b) => a - b).map(d => {
                    const eff = Logic.getEffectiveTime(appt, d);
                    const endM = eff.startMinute + eff.durationMinutes;
                    return `${CONSTANTS.DAYS[d]} ${Logic.formatTime(eff.startHour, eff.startMinute)} - ${Logic.formatTime(eff.startHour + Math.floor(endM / 60), endM % 60)}`;
                }).join(' / ');
                text += `   ${slots}\n`;
            } else {
                const days = appt.daysOfWeek.map(d => CONSTANTS.DAYS[d]).join(', ');
                text += `   ${days} ${Logic.formatTime(appt.startHour, appt.startMinute)} - ${Logic.formatTime(appt.startHour + Math.floor((appt.startMinute + appt.durationMinutes) / 60), (appt.startMinute + appt.durationMinutes) % 60)}\n`;
            }
            text += `   ${appt.location}\n\n`;
        });
        return text;
    },

    migrateTemplate: (saved: string | null): string => {
        if (!saved) return CONSTANTS.DEFAULT_MESSAGE_TEMPLATE;
        return saved
            .replace(/2026-2027/g, '{{year}}')
            .replace(/.*\{\{fee\}\}.*\n?/g, '')
            .replace(/\n{3,}/g, '\n\n');
    },

    buildScheduleMapByDate: (
        appointments: Appointment[],
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        excludeApptId?: string
    ): Map<string, { appt: Appointment; lessonNum: number; isSub: boolean }[]> => {
        const map = new Map<string, { appt: Appointment; lessonNum: number; isSub: boolean }[]>();
        appointments.forEach(appt => {
            if (excludeApptId && appt.id === excludeApptId) return;
            const dates = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);
            dates.forEach(entry => {
                const key = Logic.formatDateStr(entry.date);
                const list = map.get(key) || [];
                list.push({ appt, lessonNum: entry.lessonNum, isSub: entry.isSub });
                map.set(key, list);
            });
        });
        return map;
    },

    findConflictsOnDate: (
        dateStr: string,
        startHour: number,
        startMinute: number,
        durationMinutes: number,
        scheduleMap: Map<string, { appt: Appointment; lessonNum: number; isSub: boolean }[]>,
        excludeApptId?: string
    ): Appointment[] => {
        const dayEntries = scheduleMap.get(dateStr) || [];
        const myStart = startHour * 60 + startMinute;
        const myEnd = myStart + durationMinutes;

        const dow = Logic.parseLocalDate(dateStr).getDay();
        return dayEntries
            .filter(entry => {
                if (excludeApptId && entry.appt.id === excludeApptId) return false;
                if (entry.appt.isSubstitute || entry.isSub) return false;
                const eff = Logic.getEffectiveTime(entry.appt, dow, dateStr);
                const otherStart = eff.startHour * 60 + eff.startMinute;
                const otherEnd = otherStart + eff.durationMinutes;
                return myStart < otherEnd && myEnd > otherStart;
            })
            .map(entry => entry.appt);
    },

    getAcademicYearWeeks: (academicYearStart: number): WeekInfo[] => {
        const yearStart = new Date(academicYearStart, 3, 1);
        const yearEnd = new Date(academicYearStart + 1, 2, 31);

        // Start on the Sunday on or before April 1
        const cursor = new Date(yearStart);
        cursor.setDate(cursor.getDate() - cursor.getDay());

        const weeks: WeekInfo[] = [];
        let weekNumber = 1;

        while (cursor <= yearEnd) {
            const weekStart = new Date(cursor);
            const days: Date[] = [];
            for (let i = 0; i < 7; i++) {
                const d = new Date(weekStart);
                d.setDate(weekStart.getDate() + i);
                days.push(d);
            }
            weeks.push({ weekNumber, startDate: weekStart, days });
            weekNumber++;
            cursor.setDate(cursor.getDate() + 7);
        }

        return weeks;
    },

    getWeekIndexForDate: (dateStr: string, weeks: WeekInfo[]): number => {
        const idx = weeks.findIndex(w => {
            const first = Logic.formatDateStr(w.days[0]);
            const last = Logic.formatDateStr(w.days[6]);
            return dateStr >= first && dateStr <= last;
        });
        return idx >= 0 ? idx : 0;
    },

    getDateConflictPairs: (
        dayEntries: { appt: Appointment; isSub: boolean }[],
        dayIndex?: number,
        dateStr?: string
    ): Map<string, Appointment[]> => {
        const conflictMap = new Map<string, Appointment[]>();
        const active = dayEntries.filter(e => !e.appt.isSubstitute && !e.isSub);

        for (let i = 0; i < active.length; i++) {
            const a = active[i].appt;
            const ta = Logic.getEffectiveTime(a, dayIndex, dateStr);
            const aStart = ta.startHour * 60 + ta.startMinute;
            const aEnd = aStart + ta.durationMinutes;

            for (let j = i + 1; j < active.length; j++) {
                const b = active[j].appt;
                const tb = Logic.getEffectiveTime(b, dayIndex, dateStr);
                const bStart = tb.startHour * 60 + tb.startMinute;
                const bEnd = bStart + tb.durationMinutes;

                if (aStart < bEnd && aEnd > bStart) {
                    const listA = conflictMap.get(a.id) || [];
                    listA.push(b);
                    conflictMap.set(a.id, listA);

                    const listB = conflictMap.get(b.id) || [];
                    listB.push(a);
                    conflictMap.set(b.id, listB);
                }
            }
        }

        return conflictMap;
    },

    pickDistributed: <T,>(items: T[], count: number, mode: 'even' | 'earliest'): T[] => {
        if (count <= 0) return [];
        if (items.length <= count) return [...items];
        if (mode === 'earliest') return items.slice(0, count);

        // Even distribution across the full range (includes endpoints nicely when count > 1)
        if (count === 1) return [items[0]];
        const chosen: T[] = [];
        const step = (items.length - 1) / (count - 1);
        for (let i = 0; i < count; i++) {
            chosen.push(items[Math.round(i * step)]);
        }
        return chosen;
    },

    findSameLocationSeries: (anchor: Appointment, allAppointments: Appointment[]): Appointment[] => {
        const normLoc = (anchor.location || '').trim().toLowerCase();
        if (!normLoc) return [anchor];
        const anchorDays = new Set(anchor.daysOfWeek || []);
        if (anchorDays.size === 0) return [anchor];

        return allAppointments
            .filter(a => {
                if ((a.location || '').trim().toLowerCase() !== normLoc) return false;
                return (a.daysOfWeek || []).some(d => anchorDays.has(d));
            })
            .sort((a, b) => {
                const tA = a.startHour * 60 + a.startMinute;
                const tB = b.startHour * 60 + b.startMinute;
                if (tA !== tB) return tA - tB;
                return (a.title || '').localeCompare(b.title || '');
            });
    },

    autoScheduleLessons: (
        params: AutoScheduleParams,
        existingAppointments: Appointment[],
        personalHolidays: PersonalHolidays,
        academicYearStart: number
    ): AutoScheduleResult => {
        const yearMin = `${academicYearStart}-04-01`;
        const yearMax = `${academicYearStart + 1}-03-31`;
        const startKey = params.startDate >= yearMin && params.startDate <= yearMax ? params.startDate : yearMin;
        const endKey = params.endDate >= startKey && params.endDate <= yearMax ? params.endDate : yearMax;

        const slotsToCheck = params.seriesSlots && params.seriesSlots.length > 0
            ? params.seriesSlots
            : [{
                id: params.existingId || '__new__',
                startHour: params.startHour,
                startMinute: params.startMinute,
                durationMinutes: params.durationMinutes,
                dayTimes: params.dayTimes,
                clientId: params.clientId
            }];

        const excludedIds = new Set<string>();
        if (params.existingId) excludedIds.add(params.existingId);
        slotsToCheck.forEach(s => {
            if (s.id && s.id !== '__new__') excludedIds.add(s.id);
        });

        const uniqueClients: ClientProfile[] = [];
        const seenClientIds = new Set<string>();
        slotsToCheck.forEach(s => {
            const cId = s.clientId ?? params.clientId;
            if (!cId || seenClientIds.has(cId)) return;
            const c = activeClientsMap.get(cId);
            if (c) {
                seenClientIds.add(cId);
                uniqueClients.push(c);
            }
        });
        const anySkipNational = uniqueClients.length === 0 || uniqueClients.some(c => c.skipNationalHolidays !== false);
        const anyObserveObon = uniqueClients.length === 0 || uniqueClients.some(c => c.observeObon !== false);
        const anyObserveSummer = uniqueClients.some(c => Boolean(c.observeSummerVacation));
        const anySkipFifthWeek = uniqueClients.some(c => Boolean(c.skipFifthWeek));

        const nationalHolidays = Logic.getAcademicYearHolidays(academicYearStart);
        const filteredExisting = existingAppointments.filter(a => !excludedIds.has(a.id));
        const scheduleMap = Logic.buildScheduleMapByDate(
            filteredExisting,
            personalHolidays,
            academicYearStart
        );

        const preferredFree: AutoScheduleCandidate[] = [];
        const preferredConflict: AutoScheduleCandidate[] = [];
        const extraFree: AutoScheduleCandidate[] = [];
        const extraConflict: AutoScheduleCandidate[] = [];

        let blockedByHoliday = 0;
        let blockedByObon = 0;
        let blockedBySummer = 0;
        let blockedByClient = 0;

        const startObj = Logic.parseLocalDate(startKey);
        const endObj = Logic.parseLocalDate(endKey);

        for (let d = new Date(startObj); d <= endObj; d.setDate(d.getDate() + 1)) {
            const dow = d.getDay();
            if (!params.daysOfWeek.includes(dow)) continue;

            const dateStr = Logic.formatDateStr(d);
            const month = d.getMonth();
            const dayNum = d.getDate();

            const effectiveWeeks = Logic.getEffectiveWeeksOfMonth(params, dow);
            const occ = Math.floor((dayNum - 1) / 7) + 1;
            const matchesBaseWeeks = effectiveWeeks.length >= 5 || effectiveWeeks.includes(occ);
            const matchesFreq = matchesBaseWeeks && !(anySkipFifthWeek && occ === 5);

            if (params.skipHolidays && personalHolidays[dateStr]) {
                if (matchesFreq) blockedByHoliday++;
                continue;
            }
            if (params.skipHolidays && anySkipNational && nationalHolidays[dateStr]) {
                if (matchesFreq) blockedByHoliday++;
                continue;
            }
            if (params.skipObon && anyObserveObon && Logic.isObon(month, dayNum)) {
                if (matchesFreq) blockedByObon++;
                continue;
            }
            if ((params.observeSummerVacation || anyObserveSummer) && Logic.isSummerVacation(month, dayNum)) {
                if (matchesFreq) blockedBySummer++;
                continue;
            }
            if (uniqueClients.some(c => Logic.isDateInClientBlackouts(c, dateStr))) {
                if (matchesFreq) blockedByClient++;
                continue;
            }

            const conflictMap = new Map<string, Appointment>();
            slotsToCheck.forEach(slot => {
                const eff = Logic.getEffectiveTime(slot, dow);
                Logic.findConflictsOnDate(
                    dateStr,
                    eff.startHour,
                    eff.startMinute,
                    eff.durationMinutes,
                    scheduleMap
                ).forEach(c => conflictMap.set(c.id, c));
            });
            const conflicts = Array.from(conflictMap.values());

            const candidate: AutoScheduleCandidate = {
                dateStr,
                tier: matchesFreq ? 'preferred' : 'extra',
                conflicts,
                isFallbackConflict: false
            };

            if (matchesFreq) {
                if (conflicts.length === 0) preferredFree.push(candidate);
                else preferredConflict.push(candidate);
            } else {
                if (conflicts.length === 0) extraFree.push(candidate);
                else extraConflict.push(candidate);
            }
        }

        const target = Math.max(0, params.targetLessons);
        const selectedMap = new Map<string, AutoScheduleCandidate>();

        if (params.avoidConflicts) {
            // 1. Preferred frequency, conflict-free
            const pick1 = Logic.pickDistributed(preferredFree, target, params.distribution);
            pick1.forEach(c => selectedMap.set(c.dateStr, c));

            // 2. Extra weeks on preferred days, conflict-free
            if (params.allowExtraWeeks && selectedMap.size < target) {
                const need = target - selectedMap.size;
                const pick2 = Logic.pickDistributed(extraFree, need, params.distribution);
                pick2.forEach(c => selectedMap.set(c.dateStr, c));
            }

            // 3. Preferred frequency fallback (double-booked, flagged clearly)
            if (params.allowConflictFallback && selectedMap.size < target) {
                const need = target - selectedMap.size;
                const pick3 = Logic.pickDistributed(preferredConflict, need, params.distribution);
                pick3.forEach(c => {
                    c.isFallbackConflict = true;
                    selectedMap.set(c.dateStr, c);
                });
            }

            // 4. Extra weeks fallback (double-booked, flagged clearly)
            if (params.allowExtraWeeks && params.allowConflictFallback && selectedMap.size < target) {
                const need = target - selectedMap.size;
                const pick4 = Logic.pickDistributed(extraConflict, need, params.distribution);
                pick4.forEach(c => {
                    c.isFallbackConflict = true;
                    selectedMap.set(c.dateStr, c);
                });
            }
        } else {
            // Don't skip conflicting dates in preferred cadence
            const allPreferred = [...preferredFree, ...preferredConflict].sort((a, b) => a.dateStr.localeCompare(b.dateStr));
            const pick1 = Logic.pickDistributed(allPreferred, target, params.distribution);
            pick1.forEach(c => {
                if (c.conflicts.length > 0) c.isFallbackConflict = true;
                selectedMap.set(c.dateStr, c);
            });

            if (params.allowExtraWeeks && selectedMap.size < target) {
                const allExtra = [...extraFree, ...extraConflict].sort((a, b) => a.dateStr.localeCompare(b.dateStr));
                const need = target - selectedMap.size;
                const pick2 = Logic.pickDistributed(allExtra, need, params.distribution);
                pick2.forEach(c => {
                    if (c.conflicts.length > 0) c.isFallbackConflict = true;
                    selectedMap.set(c.dateStr, c);
                });
            }
        }

        const allCandidates = [...preferredFree, ...preferredConflict, ...extraFree, ...extraConflict]
            .sort((a, b) => a.dateStr.localeCompare(b.dateStr));

        const defaultSelectedDates = Array.from(selectedMap.keys()).sort();

        return {
            allCandidates,
            defaultSelectedDates,
            shortfall: Math.max(0, target - defaultSelectedDates.length),
            stats: {
                blockedByHoliday,
                blockedByObon,
                blockedBySummer,
                blockedByClient,
                blockedByConflict: preferredConflict.length,
                availablePreferredFree: preferredFree.length,
                availablePreferredTotal: preferredFree.length + preferredConflict.length,
                availableExtraFree: extraFree.length
            }
        };
    },

    computeSeriesSharedPoolTarget: (
        members: Appointment[],
        targetsByMemberId: Record<string, number>,
        sharedDaysOfWeek: number[]
    ): number => {
        if (members.length === 0) return 0;
        const sharedSet = new Set(sharedDaysOfWeek);
        let maxNeeded = 0;

        members.forEach(m => {
            const target = Math.max(0, targetsByMemberId[m.id] ?? m.targetLessons ?? 0);
            const memberDays = Array.from(new Set(m.daysOfWeek || []));
            if (memberDays.length === 0) return;
            const sharedMemberDays = memberDays.filter(d => sharedSet.has(d));
            if (sharedMemberDays.length === 0) return;

            const neededOnShared = sharedMemberDays.length >= memberDays.length
                ? target
                : Math.ceil(target * (sharedMemberDays.length / memberDays.length));
            if (neededOnShared > maxNeeded) maxNeeded = neededOnShared;
        });

        return maxNeeded;
    },

    buildSeriesMemberSchedule: (
        member: Appointment,
        targetLessons: number,
        sharedSelectedDates: string[],
        sharedDaysOfWeek: number[],
        params: AutoScheduleParams,
        existingAppointments: Appointment[],
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        excludedSeriesIds?: Set<string>
    ): SeriesMemberScheduleResult => {
        const target = Math.max(0, targetLessons);
        if (target === 0) {
            return {
                memberId: member.id,
                targetLessons: 0,
                selectedDates: [],
                sharedDates: [],
                otherDayDates: [],
                otherDayConflicts: [],
                shortfall: 0,
                overage: 0
            };
        }

        const sharedSet = new Set(sharedDaysOfWeek);
        const memberDays = Array.from(new Set(member.daysOfWeek || [])).sort((a, b) => a - b);
        const memberDaySet = new Set(memberDays);
        const sharedMemberDays = memberDays.filter(d => sharedSet.has(d));
        const otherMemberDays = memberDays.filter(d => !sharedSet.has(d));

        const client = member.clientId ? activeClientsMap.get(member.clientId) : undefined;
        const skipFifthWeek = Boolean(client?.skipFifthWeek);

        // 1. Collect matching dates strictly from the shared selected pool
        const matchingShared = Array.from(new Set(sharedSelectedDates))
            .filter(dateStr => memberDaySet.has(Logic.parseLocalDate(dateStr).getDay()))
            .sort();

        // Compute balanced target share on shared days when a class also meets on other days
        const sharedTarget = otherMemberDays.length === 0
            ? target
            : sharedMemberDays.length === 0
                ? 0
                : Math.min(
                    matchingShared.length,
                    Math.ceil(target * (sharedMemberDays.length / memberDays.length))
                );

        // Prefer dates matching the member's own weeks-of-month cadence within the shared pool
        const preferredShared: string[] = [];
        const extraShared: string[] = [];
        matchingShared.forEach(dateStr => {
            const d = Logic.parseLocalDate(dateStr);
            const dow = d.getDay();
            const occ = Math.floor((d.getDate() - 1) / 7) + 1;
            const effWeeks = Logic.getEffectiveWeeksOfMonth(member, dow);
            const matchesBase = effWeeks.length >= 5 || effWeeks.includes(occ);
            if (matchesBase && !(skipFifthWeek && occ === 5)) {
                preferredShared.push(dateStr);
            } else {
                extraShared.push(dateStr);
            }
        });

        let pickedShared: string[] = [];
        if (sharedTarget > 0 && matchingShared.length > 0) {
            const firstPick = Logic.pickDistributed(preferredShared, sharedTarget, params.distribution);
            const firstSet = new Set(firstPick);
            if (firstPick.length < sharedTarget && extraShared.length > 0) {
                const need = sharedTarget - firstPick.length;
                const secondPick = Logic.pickDistributed(extraShared, need, params.distribution);
                secondPick.forEach(dt => firstSet.add(dt));
            }
            pickedShared = Array.from(firstSet).sort();
        }

        const pickedSharedSet = new Set(pickedShared);
        let pickedOther: string[] = [];
        let otherDayConflicts: AutoScheduleCandidate[] = [];

        // 2. Auto-schedule non-shared days (e.g., Monday for a Mon+Thu class) to satisfy the rest of the quota
        const remainingForOther = Math.max(0, target - pickedShared.length);
        if (otherMemberDays.length > 0 && remainingForOther > 0) {
            const otherParams: AutoScheduleParams = {
                existingId: member.id,
                title: member.title,
                location: member.location,
                clientId: member.clientId,
                daysOfWeek: otherMemberDays,
                frequency: member.frequency,
                ...(member.dayFrequencies ? { dayFrequencies: { ...member.dayFrequencies } } : {}),
                ...(member.dayTimes ? { dayTimes: Logic.sanitizeDayTimes(member.dayTimes) } : {}),
                ...(member.weeksOfMonth && member.weeksOfMonth.length > 0 ? { weeksOfMonth: [...member.weeksOfMonth] } : {}),
                startHour: member.startHour,
                startMinute: member.startMinute,
                durationMinutes: member.durationMinutes,
                targetLessons: remainingForOther,
                startDate: params.startDate,
                endDate: params.endDate,
                skipHolidays: params.skipHolidays,
                skipObon: params.skipObon,
                observeSummerVacation: Boolean(params.observeSummerVacation || client?.observeSummerVacation),
                avoidConflicts: params.avoidConflicts,
                allowExtraWeeks: params.allowExtraWeeks,
                allowConflictFallback: params.allowConflictFallback,
                distribution: params.distribution
            };

            const filteredExisting = excludedSeriesIds
                ? existingAppointments.filter(a => !excludedSeriesIds.has(a.id))
                : existingAppointments;

            const otherResult = Logic.autoScheduleLessons(
                otherParams,
                filteredExisting,
                personalHolidays,
                academicYearStart
            );

            pickedOther = otherResult.defaultSelectedDates;
            const pickedOtherSet = new Set(pickedOther);
            otherDayConflicts = otherResult.allCandidates
                .filter(c => pickedOtherSet.has(c.dateStr) && c.conflicts.length > 0)
                .sort((a, b) => a.dateStr.localeCompare(b.dateStr));
        }

        // 3. If other days ran short and there are unused shared dates left, top up from shared pool
        if (pickedShared.length + pickedOther.length < target && matchingShared.length > pickedShared.length) {
            const stillNeeded = target - (pickedShared.length + pickedOther.length);
            const unusedShared = matchingShared.filter(d => !pickedSharedSet.has(d));
            const extraFromShared = Logic.pickDistributed(unusedShared, stillNeeded, params.distribution);
            extraFromShared.forEach(d => pickedSharedSet.add(d));
            pickedShared = Array.from(pickedSharedSet).sort();
        }

        const combined = Array.from(new Set([...pickedShared, ...pickedOther])).sort();

        return {
            memberId: member.id,
            targetLessons: target,
            selectedDates: combined,
            sharedDates: pickedShared,
            otherDayDates: pickedOther,
            otherDayConflicts,
            shortfall: Math.max(0, target - combined.length),
            overage: Math.max(0, combined.length - target)
        };
    },

    buildAppointmentOverrides: (
        baseAppt: Appointment,
        selectedDates: string[],
        personalHolidays: PersonalHolidays,
        academicYearStart: number
    ): { excludedDates: string[]; additionalDates: string[] } => {
        const selectedSet = new Set(selectedDates);
        const standardSet = new Set<string>();
        const start = new Date(academicYearStart, 3, 1);
        const end = new Date(academicYearStart + 1, 2, 31);

        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            const dateStr = Logic.formatDateStr(d);
            if (Logic.isStandardLessonDay(baseAppt, dateStr, personalHolidays, academicYearStart, true)) {
                standardSet.add(dateStr);
            }
        }

        const excludedDates: string[] = [];
        standardSet.forEach(d => {
            if (!selectedSet.has(d)) excludedDates.push(d);
        });

        const additionalDates: string[] = [];
        selectedSet.forEach(d => {
            if (!standardSet.has(d)) additionalDates.push(d);
        });

        return {
            excludedDates: excludedDates.sort(),
            additionalDates: additionalDates.sort()
        };
    },

    // Move a single occurrence from fromDateStr to any targetDateStr (including a different weekday)
    // and/or apply a one-off time override (pass null to reset time back to normal schedule).
    moveLessonDate: (
        appt: Appointment,
        fromDateStr: string,
        toDateStr: string,
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        timeOverride?: DayTimeOverride | null
    ): Appointment => {
        if (!toDateStr) return appt;

        // Same-date one-off time reschedule
        if (fromDateStr === toDateStr) {
            if (timeOverride === undefined) return appt;
            return Logic.setLessonDateTimeOverride(appt, toDateStr, timeOverride);
        }

        let nextExcluded = [...(appt.excludedDates || [])];
        let nextAdditional = [...(appt.additionalDates || [])];
        let nextSubs = [...(appt.substituteDates || [])];
        const nextSubTeachers = appt.substituteTeachers ? { ...appt.substituteTeachers } : undefined;
        const previousTimeOverride = appt.dateTimes?.[fromDateStr];

        const fromStandard = Logic.isStandardLessonDay(appt, fromDateStr, personalHolidays, academicYearStart, true);
        if (fromStandard) {
            if (!nextExcluded.includes(fromDateStr)) nextExcluded.push(fromDateStr);
        } else {
            nextAdditional = nextAdditional.filter(d => d !== fromDateStr);
        }

        const toStandard = Logic.isStandardLessonDay(appt, toDateStr, personalHolidays, academicYearStart, true);
        if (toStandard) {
            nextExcluded = nextExcluded.filter(d => d !== toDateStr);
        } else if (!nextAdditional.includes(toDateStr)) {
            nextAdditional.push(toDateStr);
        }

        // Preserve substitute assignment if moving a substituted lesson
        if (nextSubs.includes(fromDateStr)) {
            nextSubs = nextSubs.filter(d => d !== fromDateStr);
            if (!nextSubs.includes(toDateStr)) nextSubs.push(toDateStr);
        }
        if (nextSubTeachers && nextSubTeachers[fromDateStr]) {
            nextSubTeachers[toDateStr] = nextSubTeachers[fromDateStr];
            delete nextSubTeachers[fromDateStr];
        }

        let updated: Appointment = {
            ...appt,
            excludedDates: Array.from(new Set(nextExcluded)).sort(),
            additionalDates: Array.from(new Set(nextAdditional)).sort(),
            substituteDates: Array.from(new Set(nextSubs)).sort(),
            ...(nextSubTeachers && Object.keys(nextSubTeachers).length > 0
                ? { substituteTeachers: nextSubTeachers }
                : { substituteTeachers: undefined })
        };

        // Clear any old per-date time override from the source date
        updated = Logic.setLessonDateTimeOverride(updated, fromDateStr, null);

        // Apply new time override on target date (explicit override, null reset, or carry over old one)
        if (timeOverride !== undefined) {
            updated = Logic.setLessonDateTimeOverride(updated, toDateStr, timeOverride);
        } else if (previousTimeOverride) {
            updated = Logic.setLessonDateTimeOverride(updated, toDateStr, previousTimeOverride);
        }

        return updated;
    },

    // Inspect any target date (any weekday) and optional custom time before moving or editing a one-off lesson
    inspectRescheduleTarget: (
        appt: Appointment,
        targetDateStr: string,
        allAppointments: Appointment[],
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        customTime?: DayTimeOverride | null
    ): {
        alreadyScheduled: boolean;
        holidayLabel: string | null;
        conflicts: Appointment[];
        dayOfWeek: number;
        effectiveTime: { startHour: number; startMinute: number; durationMinutes: number };
        normalTime: { startHour: number; startMinute: number; durationMinutes: number };
        isDifferentWeekday: boolean;
    } => {
        const dt = Logic.parseLocalDate(targetDateStr);
        const dayOfWeek = dt.getDay();
        const normalTime = Logic.getEffectiveTime({
            startHour: appt.startHour,
            startMinute: appt.startMinute,
            durationMinutes: appt.durationMinutes,
            dayTimes: appt.dayTimes
        }, dayOfWeek);
        const effectiveTime = customTime
            ? {
                startHour: customTime.startHour,
                startMinute: customTime.startMinute,
                durationMinutes: customTime.durationMinutes && customTime.durationMinutes >= 5
                    ? customTime.durationMinutes
                    : normalTime.durationMinutes
            }
            : Logic.getEffectiveTime(appt, dayOfWeek, targetDateStr);
        const myStart = effectiveTime.startHour * 60 + effectiveTime.startMinute;
        const myEnd = myStart + effectiveTime.durationMinutes;

        const natStd = Logic.isStandardLessonDay(appt, targetDateStr, personalHolidays, academicYearStart, true);
        const isExcluded = Boolean(appt.excludedDates?.includes(targetDateStr));
        const isAdded = Boolean(appt.additionalDates?.includes(targetDateStr));
        const alreadyScheduled = (natStd && !isExcluded) || isAdded;

        const natHolidays = Logic.getAcademicYearHolidays(academicYearStart);
        const holidayLabel = personalHolidays[targetDateStr] || natHolidays[targetDateStr] || null;

        const conflicts: Appointment[] = [];
        allAppointments.forEach(other => {
            if (other.id === appt.id || other.isSubstitute) return;
            const otherNat = Logic.isStandardLessonDay(other, targetDateStr, personalHolidays, academicYearStart, true);
            const otherExc = Boolean(other.excludedDates?.includes(targetDateStr));
            const otherAdd = Boolean(other.additionalDates?.includes(targetDateStr));
            const otherSub = Boolean(other.substituteDates?.includes(targetDateStr));
            if (!((otherNat && !otherExc) || otherAdd) || otherSub) return;

            const oEff = Logic.getEffectiveTime(other, dayOfWeek, targetDateStr);
            const oStart = oEff.startHour * 60 + oEff.startMinute;
            const oEnd = oStart + oEff.durationMinutes;
            if (myStart < oEnd && myEnd > oStart) {
                conflicts.push(other);
            }
        });

        const isDifferentWeekday = !(appt.daysOfWeek || []).includes(dayOfWeek);

        return {
            alreadyScheduled,
            holidayLabel,
            conflicts,
            dayOfWeek,
            effectiveTime,
            normalTime,
            isDifferentWeekday
        };
    }
};
