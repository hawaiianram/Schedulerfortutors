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
        targetLessons: typeof raw.targetLessons === 'number' && !isNaN(raw.targetLessons) ? raw.targetLessons : 35,
        completedLessons: typeof raw.completedLessons === 'number' && !isNaN(raw.completedLessons) ? raw.completedLessons : 0,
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
        ...(Array.isArray(raw.weeksOfMonth)
            ? (() => {
                const nums: number[] = raw.weeksOfMonth
                    .map((n: unknown) => Math.floor(Number(n)))
                    .filter((n: number) => Number.isFinite(n) && n >= 1 && n <= 5);
                const cleaned = Array.from(new Set<number>(nums)).sort((a, b) => a - b);
                return cleaned.length > 0 ? { weeksOfMonth: cleaned } : {};
            })()
            : {}),
        startHour: typeof raw.startHour === 'number' ? raw.startHour : 9,
        startMinute: typeof raw.startMinute === 'number' ? raw.startMinute : 0,
        durationMinutes: typeof raw.durationMinutes === 'number' && raw.durationMinutes > 0 ? raw.durationMinutes : 45,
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

    getEffectiveTime: (
        appt: { startHour: number; startMinute: number; durationMinutes: number; dayTimes?: Record<number, DayTimeOverride> },
        dayOfWeek?: number
    ): { startHour: number; startMinute: number; durationMinutes: number } => {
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
                const eff = Logic.getEffectiveTime(appt, l.date.getDay());
                dateMap.get(dateKey)!.items.push({
                    appt,
                    lessonNum: l.lessonNum,
                    isSub: l.isSub,
                    timeStr: Logic.formatTime(eff.startHour, eff.startMinute)
                });
            });
        });

        dateMap.forEach(entry => {
            const dow = entry.date.getDay();
            entry.items.sort((a, b) => {
                const ta = Logic.getEffectiveTime(a.appt, dow);
                const tb = Logic.getEffectiveTime(b.appt, dow);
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

    calculateLayout: (dayAppts: Appointment[], dayIndex?: number): DayLayoutMap => {
        const getSlot = (a: Appointment) => Logic.getEffectiveTime(a, dayIndex);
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

                const actualDates = annualDates
                    .filter(({ date }) => date.getDay() === dayIdx)
                    .map(({ date }) => Logic.formatDateStr(date));

                if (actualDates.length === 0) return;

                // If DTSTART itself is excluded or no theoretical dates match, emit as standalone RDATE event
                const exDates = theoreticalDates.filter(td => !actualDates.includes(td));
                const rDates = actualDates.filter(ad => !theoreticalDates.includes(ad));

                let rrule = "";
                if (firstMatchingDate) {
                    if (effectiveWeeks.length >= 5) {
                        rrule = `FREQ=WEEKLY;BYDAY=${dayCode};UNTIL=${untilUtc}`;
                    } else {
                        const byDay = effectiveWeeks.map(w => `${w}${dayCode}`).join(',');
                        rrule = `FREQ=MONTHLY;BYDAY=${byDay};UNTIL=${untilUtc}`;
                    }
                }

                // Prefer emitting RRULE only when there are at least 2 matching dates
                const useRRule = Boolean(firstMatchingDate && theoreticalDates.length > 0 && actualDates.some(d => theoreticalDates.includes(d)));
                const eventStart = useRRule ? firstMatchingDate! : Logic.parseLocalDate(actualDates[0]);
                const effTime = Logic.getEffectiveTime(appt, dayIdx);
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
                } else if (actualDates.length > 1) {
                    const rDateStrings = actualDates.slice(1).map(dStr =>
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
            });

            // Handle manual additions on weekdays NOT in the recurring pattern
            const offDayDates = annualDates.filter(ad => !activeDays.includes(ad.date.getDay()));
            if (offDayDates.length > 0) {
                const firstOff = offDayDates[0].date;
                const duration = Math.max(5, appt.durationMinutes || 45);
                const dtStart = formatDateWithTime(firstOff, appt.startHour, appt.startMinute, 0);
                const dtEnd = formatDateWithTime(firstOff, appt.startHour, appt.startMinute, duration);

                lines.push("BEGIN:VEVENT");
                pushLine(lines, `UID:${appt.id}-${academicYearStart}-extras@yearlyscheduler`);
                pushLine(lines, `DTSTAMP:${dtStampUtc}`);
                pushLine(lines, `DTSTART;TZID=${tzid}:${dtStart}`);
                pushLine(lines, `DTEND;TZID=${tzid}:${dtEnd}`);
                if (offDayDates.length > 1) {
                    const rDateStrings = offDayDates.slice(1).map(ad =>
                        formatDateWithTime(ad.date, appt.startHour, appt.startMinute, 0)
                    );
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

        const groupedDates: Record<string, number[]> = {};
        const monthOrder: string[] = [];

        dates.forEach(({ date }) => {
            const monthName = date.toLocaleDateString('en-US', { month: 'short' });
            if (!groupedDates[monthName]) {
                groupedDates[monthName] = [];
                monthOrder.push(monthName);
            }
            groupedDates[monthName].push(date.getDate());
        });

        const datesString = monthOrder.map(month => `${month}: ${groupedDates[month].join(', ')}`).join('\n');

        const hasVaryingTimes = Logic.hasCustomDayTimes(appt);
        const startTimeLabel = hasVaryingTimes
            ? Logic.formatScheduleTimeSummary(appt, 'en')
            : Logic.formatTime(appt.startHour, appt.startMinute);
        const endTimeLabel = hasVaryingTimes
            ? (appt.daysOfWeek || []).map(d => {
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
            .replace(/.*\{{fee\}}.*\n?/g, '');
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
        const { jsPDF } = await import('jspdf');

        const yearLabel = Logic.formatAcademicYear(academicYearStart);
        const client = opts?.client || (appts.length === 1 && appts[0].clientId ? activeClientsMap.get(appts[0].clientId) : undefined);
        const schedule = Logic.getCombinedSchedule(appts, personalHolidays, academicYearStart);
        const safeBase = appts.length === 1
            ? Logic.sanitizeFilename(appts[0].title, 'class')
            : Logic.sanitizeFilename(client?.name || 'Combined_Schedule', 'Combined_Schedule');
        const filename = `${safeBase}_${yearLabel}.pdf`;

        const formatRange = (a: Appointment) => {
            if (Logic.hasCustomDayTimes(a) && a.daysOfWeek) {
                return [...a.daysOfWeek]
                    .sort((x, y) => x - y)
                    .map(d => {
                        const eff = Logic.getEffectiveTime(a, d);
                        const endMin = eff.startHour * 60 + eff.startMinute + eff.durationMinutes;
                        return `${CONSTANTS.DAYS[d]} ${Logic.formatTime(eff.startHour, eff.startMinute)}-${Logic.formatTime(Math.floor(endMin / 60), endMin % 60)}`;
                    })
                    .join(' / ');
            }
            const endMin = a.startHour * 60 + a.startMinute + a.durationMinutes;
            return `${Logic.formatTime(a.startHour, a.startMinute)} - ${Logic.formatTime(Math.floor(endMin / 60), endMin % 60)}`;
        };

        const mainTitle = appts.length === 1
            ? (appts[0].title || 'Untitled Class')
            : (client?.name ? `${client.name} — Schedule` : 'Combined Schedule');
        const locations = Array.from(new Set(
            [...(client?.defaultLocation ? [client.defaultLocation] : []), ...appts.map(a => a.location)].filter(Boolean)
        )).join(' / ') || 'TBD';
        const totalSlots = schedule.reduce((sum, day) => sum + day.items.length, 0);
        const totalTarget = appts.reduce((sum, a) => sum + (a.targetLessons || 0), 0);

        const accentHex = (client?.defaultColor && CONSTANTS.COLORS.find(c => c.name === client.defaultColor)?.hex) || '#0081D5';

        // Per-class annual dates & monthly counts (Apr=0 .. Mar=11)
        const monthOrder: Array<{ year: number; month0: number; labelEn: string; labelJa: string; key: string }> = [];
        for (let i = 0; i < 12; i++) {
            const m0 = (3 + i) % 12;
            const y = m0 >= 3 ? academicYearStart : academicYearStart + 1;
            const dt = new Date(y, m0, 1);
            monthOrder.push({
                year: y,
                month0: m0,
                labelEn: dt.toLocaleDateString('en-US', { month: 'short' }),
                labelJa: `${m0 + 1}月`,
                key: `${y}-${pad2(m0)}`
            });
        }

        const perApptDates = new Map<string, AnnualDate[]>();
        const monthlyCountsByAppt = new Map<string, number[]>();
        const itemsByDate = new Map<string, Array<{ appt: Appointment; hex: string; isSub: boolean; lessonNum: number }>>();

        appts.forEach(a => {
            const hex = Logic.getApptColor(a).hex;
            const dates = Logic.getAnnualLessonDates(a, personalHolidays, academicYearStart);
            perApptDates.set(a.id, dates);
            const counts = new Array(12).fill(0);
            dates.forEach(d => {
                const m0 = d.date.getMonth();
                const idx = m0 >= 3 ? m0 - 3 : m0 + 9;
                counts[idx]++;
                const dateStr = Logic.formatDateStr(d.date);
                const arr = itemsByDate.get(dateStr) || [];
                arr.push({ appt: a, hex, isSub: d.isSub, lessonNum: d.lessonNum });
                itemsByDate.set(dateStr, arr);
            });
            monthlyCountsByAppt.set(a.id, counts);
        });

        const nationalHolidays = Logic.getAcademicYearHolidays(academicYearStart);
        const clientBlackoutMap = client ? Logic.getClientBlackoutMap(client, academicYearStart) : {};

        const grouped: Record<string, typeof schedule> = {};
        schedule.forEach(day => {
            const key = `${day.date.getFullYear()}-${pad2(day.date.getMonth())}`;
            if (!grouped[key]) grouped[key] = [];
            grouped[key].push(day);
        });
        const sortedKeys = Object.keys(grouped).sort();

        if (typeof document !== 'undefined') {
            // High-DPI A4 canvas renderer (210mm x 297mm -> 1240 x 1754)
            const W = 1240;
            const H = 1754;
            const M = 64;
            const fontStack = '"Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", "Segoe UI", sans-serif';

            const canvases: HTMLCanvasElement[] = [];
            let canvas = document.createElement('canvas');
            let ctx = canvas.getContext('2d')!;

            const drawRoundRect = (x: number, y: number, w: number, h: number, r: number) => {
                ctx.beginPath();
                ctx.moveTo(x + r, y);
                ctx.lineTo(x + w - r, y);
                ctx.quadraticCurveTo(x + w, y, x + w, y + r);
                ctx.lineTo(x + w, y + h - r);
                ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
                ctx.lineTo(x + r, y + h);
                ctx.quadraticCurveTo(x, y + h, x, y + h - r);
                ctx.lineTo(x, y + r);
                ctx.quadraticCurveTo(x, y, x + r, y);
                ctx.closePath();
            };

            const initPage = (isFirst: boolean) => {
                canvas = document.createElement('canvas');
                canvas.width = W;
                canvas.height = H;
                ctx = canvas.getContext('2d')!;
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, W, H);
                canvases.push(canvas);

                // Top accent bar
                ctx.fillStyle = accentHex;
                ctx.fillRect(0, 0, W, isFirst ? 14 : 8);

                if (!isFirst) {
                    ctx.fillStyle = accentHex;
                    ctx.font = `700 20px ${fontStack}`;
                    ctx.fillText(mainTitle, M, 48);
                    ctx.fillStyle = '#8393A7';
                    ctx.font = `500 17px ${fontStack}`;
                    const rightLbl = `${yearLabel} 年度スケジュール / Academic Schedule`;
                    ctx.fillText(rightLbl, W - M - ctx.measureText(rightLbl).width, 48);
                    ctx.strokeStyle = '#DCE3EC';
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.moveTo(M, 62);
                    ctx.lineTo(W - M, 62);
                    ctx.stroke();
                }
            };

            const wrapText = (text: string, maxWidth: number): string[] => {
                if (!text) return [''];
                const out: string[] = [];
                text.split('\n').forEach(paragraph => {
                    let line = '';
                    for (const ch of paragraph) {
                        const test = line + ch;
                        if (ctx.measureText(test).width > maxWidth && line.length > 0) {
                            out.push(line);
                            line = ch;
                        } else {
                            line = test;
                        }
                    }
                    if (line || paragraph === '') out.push(line);
                });
                return out;
            };

            // =========================================================================
            // PAGE 1: BRANDED BILINGUAL HEADER + CLASS SUMMARY + 12-MONTH CALENDAR GRID
            // =========================================================================
            initPage(true);
            let y = 62;

            // Bilingual title line
            ctx.fillStyle = accentHex;
            ctx.font = `700 18px ${fontStack}`;
            ctx.fillText(`${yearLabel} ACADEMIC SCHEDULE  /  ${yearLabel}年度 年間スケジュール`, M, y);
            y += 38;

            // Main Title + Client Type Badge
            ctx.fillStyle = '#1E293B';
            ctx.font = `700 32px ${fontStack}`;
            const titleLines = wrapText(mainTitle, W - M * 2 - 190);
            titleLines.forEach(line => {
                ctx.fillText(line, M, y);
                y += 40;
            });

            if (client) {
                const badgeText = client.type === 'in_house' ? 'IN-HOUSE / 自校' : 'DISPATCH / 派遣';
                ctx.font = `700 15px ${fontStack}`;
                const bw = ctx.measureText(badgeText).width + 24;
                drawRoundRect(W - M - bw, 68, bw, 32, 8);
                ctx.fillStyle = client.type === 'in_house' ? '#E0F2FE' : '#EDE9FE';
                ctx.fill();
                ctx.fillStyle = client.type === 'in_house' ? '#0369A1' : '#5B21B6';
                ctx.fillText(badgeText, W - M - bw + 12, 89);
            }

            // Address & Totals meta line
            ctx.fillStyle = '#475569';
            ctx.font = `500 18px ${fontStack}`;
            wrapText(`Location / 場所: ${locations}`, W - M * 2).forEach(line => {
                ctx.fillText(line, M, y);
                y += 26;
            });

            ctx.fillStyle = '#334155';
            ctx.font = `700 18px ${fontStack}`;
            ctx.fillText(`Total / 合計: ${totalSlots} / ${totalTarget} lessons (回)   •   Classes / クラス数: ${appts.length}`, M, y);
            y += 28;

            // Optional Export Note right under header
            if (client?.exportNote) {
                ctx.font = `500 15px ${fontStack}`;
                const noteLines = wrapText(client.exportNote, W - M * 2 - 28).slice(0, 2);
                const nh = noteLines.length * 22 + 16;
                drawRoundRect(M, y - 4, W - M * 2, nh, 8);
                ctx.fillStyle = '#F1F5F9';
                ctx.fill();
                ctx.fillStyle = '#334155';
                noteLines.forEach((line, i) => ctx.fillText(line, M + 14, y + 18 + i * 22));
                y += nh + 10;
            }

            // Compact Class Legend Pills (max 8 shown cleanly)
            const legendMax = Math.min(appts.length, 8);
            const pillGap = 10;
            const pillsPerRow = appts.length === 1 ? 1 : 2;
            const pillW = (W - M * 2 - pillGap * (pillsPerRow - 1)) / pillsPerRow;
            for (let i = 0; i < legendMax; i++) {
                const a = appts[i];
                const colIdx = i % pillsPerRow;
                const rowIdx = Math.floor(i / pillsPerRow);
                const px = M + colIdx * (pillW + pillGap);
                const py = y + rowIdx * 34;
                const cnt = (perApptDates.get(a.id) || []).length;
                drawRoundRect(px, py, pillW, 28, 6);
                ctx.fillStyle = '#F8FAFC';
                ctx.fill();
                ctx.strokeStyle = '#DCE3EC';
                ctx.lineWidth = 1;
                ctx.stroke();

                ctx.fillStyle = Logic.getApptColor(a).hex;
                ctx.beginPath();
                ctx.arc(px + 14, py + 14, 6, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = '#1E293B';
                ctx.font = `700 14px ${fontStack}`;
                const dayStr = (a.daysOfWeek || []).map(d => `${CONSTANTS.DAYS[d]}/${CONSTANTS.DAYS_JP[d]}`).join('·');
                const pillTxt = `${a.title || 'Lesson'}  (${dayStr} ${formatRange(a)})`;
                const clipped = pillTxt.length > 42 && pillsPerRow === 2 ? `${pillTxt.slice(0, 41)}…` : pillTxt;
                ctx.fillText(clipped, px + 26, py + 19);

                ctx.fillStyle = '#0369A1';
                const cntTxt = `${cnt}/${a.targetLessons}`;
                ctx.fillText(cntTxt, px + pillW - ctx.measureText(cntTxt).width - 10, py + 19);
            }
            const legendRows = Math.ceil(legendMax / pillsPerRow);
            y += legendRows * 34 + (appts.length > legendMax ? 20 : 12);
            if (appts.length > legendMax) {
                ctx.fillStyle = '#64748B';
                ctx.font = `500 13px ${fontStack}`;
                ctx.fillText(`+ ${appts.length - legendMax} more class(es) — see Page 2 breakdown / 残りは2ページ目`, M, y - 6);
            }

            // Visual 12-Month Calendar Grid (4 rows x 3 columns)
            const gridTop = Math.max(y + 10, 320);
            const gridBottom = H - 122;
            const availH = gridBottom - gridTop;
            const gCols = 3;
            const gRows = 4;
            const mGapX = 22;
            const mGapY = 18;
            const cardW = (W - M * 2 - mGapX * (gCols - 1)) / gCols;
            const cardH = (availH - mGapY * (gRows - 1)) / gRows;

            monthOrder.forEach((mInfo, mIdx) => {
                const gc = mIdx % gCols;
                const gr = Math.floor(mIdx / gCols);
                const cx = M + gc * (cardW + mGapX);
                const cy = gridTop + gr * (cardH + mGapY);

                // Card box
                drawRoundRect(cx, cy, cardW, cardH, 10);
                ctx.fillStyle = '#FFFFFF';
                ctx.fill();
                ctx.strokeStyle = '#CBD5E1';
                ctx.lineWidth = 1.2;
                ctx.stroke();

                // Month header bar
                drawRoundRect(cx, cy, cardW, 30, 10);
                ctx.fillStyle = '#F1F5F9';
                ctx.fill();
                ctx.fillRect(cx, cy + 20, cardW, 10);
                ctx.fillStyle = accentHex;
                ctx.font = `700 15px ${fontStack}`;
                ctx.fillText(`${mInfo.labelEn} ${mInfo.year}  /  ${mInfo.labelJa}`, cx + 10, cy + 20);

                // Month lesson count badge on header right
                const mCount = appts.reduce((s, a) => s + ((monthlyCountsByAppt.get(a.id) || [])[mIdx] || 0), 0);
                if (mCount > 0) {
                    const btxt = `${mCount}`;
                    ctx.font = `700 12px ${fontStack}`;
                    ctx.fillStyle = '#475569';
                    ctx.fillText(`${btxt}回`, cx + cardW - ctx.measureText(`${btxt}回`).width - 10, cy + 20);
                }

                // Weekday labels
                const cellW = (cardW - 8) / 7;
                const wdY = cy + 46;
                for (let d = 0; d < 7; d++) {
                    ctx.font = `700 11px ${fontStack}`;
                    ctx.fillStyle = d === 0 ? '#E11D48' : d === 6 ? '#0284C7' : '#64748B';
                    const lbl = CONSTANTS.DAYS_JP[d];
                    const lx = cx + 4 + d * cellW + (cellW - ctx.measureText(lbl).width) / 2;
                    ctx.fillText(lbl, lx, wdY);
                }

                // Days
                const firstDow = new Date(mInfo.year, mInfo.month0, 1).getDay();
                const daysInMonth = new Date(mInfo.year, mInfo.month0 + 1, 0).getDate();
                const cellAreaTop = cy + 52;
                const cellH = (cardH - 58) / 6;

                for (let day = 1; day <= daysInMonth; day++) {
                    const slot = firstDow + day - 1;
                    const row = Math.floor(slot / 7);
                    const col = slot % 7;
                    const dx = cx + 4 + col * cellW;
                    const dy = cellAreaTop + row * cellH;
                    const dStr = `${mInfo.year}-${pad2(mInfo.month0 + 1)}-${pad2(day)}`;
                    const isNatHol = Boolean(nationalHolidays[dStr]);
                    const isBreak = Boolean(personalHolidays[dStr] || clientBlackoutMap[dStr]);
                    const dayItems = itemsByDate.get(dStr) || [];

                    if (isNatHol) {
                        ctx.fillStyle = '#FFE4E6';
                        drawRoundRect(dx + 1, dy + 1, cellW - 2, cellH - 2, 4);
                        ctx.fill();
                    } else if (isBreak) {
                        ctx.fillStyle = '#FEF3C7';
                        drawRoundRect(dx + 1, dy + 1, cellW - 2, cellH - 2, 4);
                        ctx.fill();
                    } else if (dayItems.length > 0) {
                        ctx.fillStyle = '#F0F9FF';
                        drawRoundRect(dx + 1, dy + 1, cellW - 2, cellH - 2, 4);
                        ctx.fill();
                    }

                    ctx.font = `${dayItems.length > 0 || isNatHol ? '700' : '500'} 12px ${fontStack}`;
                    ctx.fillStyle = isNatHol ? '#BE123C' : col === 0 ? '#E11D48' : col === 6 ? '#0284C7' : '#334155';
                    const numTxt = String(day);
                    ctx.fillText(numTxt, dx + (cellW - ctx.measureText(numTxt).width) / 2, dy + Math.min(15, cellH * 0.55));

                    // Color dots for scheduled lessons on this day
                    if (dayItems.length > 0) {
                        const dots = dayItems.slice(0, 4);
                        const dotR = dots.length >= 4 ? 2.6 : 3.2;
                        const dotGap = dots.length >= 4 ? 6.5 : 8;
                        const startX = dx + cellW / 2 - ((dots.length - 1) * dotGap) / 2;
                        const dotY = dy + cellH - 6.5;
                        dots.forEach((it, di) => {
                            ctx.fillStyle = it.isSub ? '#475569' : it.hex;
                            ctx.beginPath();
                            ctx.arc(startX + di * dotGap, dotY, dotR, 0, Math.PI * 2);
                            ctx.fill();
                        });
                    }
                }
            });

            // Legend strip at bottom of Page 1
            const legY = H - 96;
            drawRoundRect(M, legY, W - M * 2, 38, 8);
            ctx.fillStyle = '#F8FAFC';
            ctx.fill();
            ctx.strokeStyle = '#E2E8F0';
            ctx.lineWidth = 1;
            ctx.stroke();

            let lx = M + 18;
            const drawLegSwatch = (color: string, label: string, isDot: boolean) => {
                ctx.fillStyle = color;
                if (isDot) {
                    ctx.beginPath();
                    ctx.arc(lx + 6, legY + 19, 5, 0, Math.PI * 2);
                    ctx.fill();
                } else {
                    drawRoundRect(lx, legY + 11, 16, 16, 3);
                    ctx.fill();
                    ctx.strokeStyle = '#CBD5E1';
                    ctx.stroke();
                }
                ctx.fillStyle = '#334155';
                ctx.font = `600 13px ${fontStack}`;
                ctx.fillText(label, lx + 22, legY + 24);
                lx += ctx.measureText(label).width + 44;
            };
            drawLegSwatch('#F0F9FF', 'Lesson Day / レッスン日', false);
            drawLegSwatch('#FFE4E6', 'National Holiday / 祝日', false);
            drawLegSwatch('#FEF3C7', 'School or Personal Break / 休講日', false);
            drawLegSwatch('#475569', 'Substitute / 代講', true);

            // =========================================================================
            // PAGE 2: MONTHLY LESSON COUNT BREAKDOWN TABLE + HOLIDAY NOTES & POLICY FOOTER
            // =========================================================================
            initPage(false);
            let ty = 104;

            ctx.fillStyle = '#1E293B';
            ctx.font = `700 22px ${fontStack}`;
            ctx.fillText('Monthly Lesson Count Breakdown  /  月別レッスン回数一覧', M, ty);
            ty += 24;

            const tableW = W - M * 2;
            const nameColW = 280;
            const totalColW = 78;
            const targetColW = 78;
            const mColW = (tableW - nameColW - totalColW - targetColW) / 12;
            const hdrH = 44;
            const rowH = 38;

            const drawTableHeader = (startY: number) => {
                drawRoundRect(M, startY, tableW, hdrH, 6);
                ctx.fillStyle = '#374355';
                ctx.fill();
                ctx.fillStyle = '#FFFFFF';
                ctx.font = `700 13px ${fontStack}`;
                ctx.fillText('Class / クラス', M + 12, startY + 27);
                monthOrder.forEach((m, i) => {
                    const mx = M + nameColW + i * mColW;
                    const txt = m.labelJa;
                    ctx.fillText(txt, mx + (mColW - ctx.measureText(txt).width) / 2, startY + 20);
                    ctx.font = `500 11px ${fontStack}`;
                    ctx.fillStyle = '#CBD5E1';
                    ctx.fillText(m.labelEn, mx + (mColW - ctx.measureText(m.labelEn).width) / 2, startY + 35);
                    ctx.font = `700 13px ${fontStack}`;
                    ctx.fillStyle = '#FFFFFF';
                });
                const totX = M + nameColW + 12 * mColW;
                ctx.fillText('Total', totX + (totalColW - ctx.measureText('Total').width) / 2, startY + 20);
                ctx.font = `500 11px ${fontStack}`;
                ctx.fillStyle = '#CBD5E1';
                ctx.fillText('合計', totX + (totalColW - ctx.measureText('合計').width) / 2, startY + 35);
                ctx.font = `700 13px ${fontStack}`;
                ctx.fillStyle = '#FFFFFF';
                const tgtX = totX + totalColW;
                ctx.fillText('Target', tgtX + (targetColW - ctx.measureText('Target').width) / 2, startY + 20);
                ctx.font = `500 11px ${fontStack}`;
                ctx.fillStyle = '#CBD5E1';
                ctx.fillText('目標', tgtX + (targetColW - ctx.measureText('目標').width) / 2, startY + 35);
            };

            drawTableHeader(ty);
            ty += hdrH;

            const colTotals = new Array(12).fill(0);
            appts.forEach((a, idx) => {
                if (ty + rowH > H - 150) {
                    initPage(false);
                    ty = 96;
                    drawTableHeader(ty);
                    ty += hdrH;
                }
                const counts = monthlyCountsByAppt.get(a.id) || new Array(12).fill(0);
                const rowSum = counts.reduce((s, n) => s + n, 0);
                counts.forEach((n, i) => { colTotals[i] += n; });

                ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
                ctx.fillRect(M, ty, tableW, rowH);
                ctx.strokeStyle = '#E2E8F0';
                ctx.lineWidth = 1;
                ctx.strokeRect(M, ty, tableW, rowH);

                ctx.fillStyle = Logic.getApptColor(a).hex;
                ctx.beginPath();
                ctx.arc(M + 14, ty + rowH / 2, 5, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = '#1E293B';
                ctx.font = `700 14px ${fontStack}`;
                const titleTxt = (a.title || 'Untitled').slice(0, 22);
                ctx.fillText(titleTxt, M + 26, ty + 24);

                ctx.font = `500 14px ${fontStack}`;
                counts.forEach((n, i) => {
                    const mx = M + nameColW + i * mColW;
                    ctx.fillStyle = n > 0 ? '#334155' : '#CBD5E1';
                    const s = n > 0 ? String(n) : '–';
                    ctx.fillText(s, mx + (mColW - ctx.measureText(s).width) / 2, ty + 24);
                });

                const totX = M + nameColW + 12 * mColW;
                const met = rowSum === a.targetLessons;
                ctx.font = `700 14px ${fontStack}`;
                ctx.fillStyle = met ? '#028741' : (rowSum < a.targetLessons ? '#D1335B' : '#0369A1');
                const rs = String(rowSum);
                ctx.fillText(rs, totX + (totalColW - ctx.measureText(rs).width) / 2, ty + 24);

                const tgtX = totX + totalColW;
                ctx.fillStyle = '#64748B';
                const ts = String(a.targetLessons);
                ctx.fillText(ts, tgtX + (targetColW - ctx.measureText(ts).width) / 2, ty + 24);

                ty += rowH;
            });

            // Grand Total Row
            ctx.fillStyle = '#EFF6FF';
            ctx.fillRect(M, ty, tableW, rowH + 2);
            ctx.strokeStyle = '#93C5FD';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(M, ty, tableW, rowH + 2);
            ctx.fillStyle = '#1E3A8A';
            ctx.font = `700 14px ${fontStack}`;
            ctx.fillText('TOTAL / 合計', M + 14, ty + 25);
            colTotals.forEach((n, i) => {
                const mx = M + nameColW + i * mColW;
                const s = String(n);
                ctx.fillText(s, mx + (mColW - ctx.measureText(s).width) / 2, ty + 25);
            });
            const gTotX = M + nameColW + 12 * mColW;
            const gSumStr = String(totalSlots);
            ctx.fillText(gSumStr, gTotX + (totalColW - ctx.measureText(gSumStr).width) / 2, ty + 25);
            const gTgtStr = String(totalTarget);
            ctx.fillText(gTgtStr, gTotX + totalColW + (targetColW - ctx.measureText(gTgtStr).width) / 2, ty + 25);
            ty += rowH + 34;

            // Holidays & No-Lesson Rules Box
            const holidaySummaryLines: string[] = [];
            if (!client || client.skipNationalHolidays !== false) {
                holidaySummaryLines.push(`• Japanese National Holidays / 日本の祝日 (${Object.keys(nationalHolidays).length} days)`);
            }
            if (!client || client.observeObon !== false) {
                holidaySummaryLines.push('• Obon Break / お盆休み: 8/13 – 8/16');
            }
            if (client?.observeSummerVacation || appts.some(a => a.observeSummerVacation)) {
                holidaySummaryLines.push('• Summer Vacation / 夏休み: 7/20 – 8/31');
            }
            if (client?.skipFifthWeek) {
                holidaySummaryLines.push('• 5th Weeks / 第5週: No regular lessons (make-up / buffer days / 予備日)');
            }
            (client?.recurringBlackouts || []).forEach(r => {
                holidaySummaryLines.push(`• ${r.label}: ${Logic.formatRecurringBlackoutRange(r)}`);
            });
            (client?.oneOffBlackouts || []).forEach(b => {
                holidaySummaryLines.push(`• ${b.label}: ${b.startDate === b.endDate ? b.startDate : `${b.startDate} – ${b.endDate}`}`);
            });

            if (holidaySummaryLines.length > 0 && ty < H - 220) {
                const boxH = holidaySummaryLines.length * 24 + 46;
                drawRoundRect(M, ty, tableW, boxH, 10);
                ctx.fillStyle = '#FFFBEB';
                ctx.fill();
                ctx.strokeStyle = '#FCD34D';
                ctx.lineWidth = 1.2;
                ctx.stroke();

                ctx.fillStyle = '#92400E';
                ctx.font = `700 16px ${fontStack}`;
                ctx.fillText('Holiday & No-Lesson Rules  /  休講ルール・祝日メモ', M + 18, ty + 28);
                ctx.font = `500 14px ${fontStack}`;
                ctx.fillStyle = '#78350F';
                holidaySummaryLines.forEach((line, i) => ctx.fillText(line, M + 18, ty + 54 + i * 24));
                ty += boxH + 24;
            }

            // Policy / Export Footer Box
            if (client?.exportFooter && ty < H - 150) {
                ctx.font = `500 14px ${fontStack}`;
                const fLines = wrapText(client.exportFooter, tableW - 36);
                const fh = fLines.length * 22 + 44;
                drawRoundRect(M, ty, tableW, fh, 10);
                ctx.fillStyle = '#F8FAFC';
                ctx.fill();
                ctx.strokeStyle = '#CBD5E1';
                ctx.lineWidth = 1.2;
                ctx.stroke();
                ctx.fillStyle = '#334155';
                ctx.font = `700 15px ${fontStack}`;
                ctx.fillText('Policy & Notes  /  規約・備考', M + 18, ty + 26);
                ctx.font = `500 14px ${fontStack}`;
                ctx.fillStyle = '#475569';
                fLines.forEach((line, i) => ctx.fillText(line, M + 18, ty + 50 + i * 22));
                ty += fh + 24;
            }

            // =========================================================================
            // PAGE 3+: FULL BILINGUAL CHRONOLOGICAL SCHEDULE LIST (3 COLUMNS)
            // =========================================================================
            initPage(false);
            const colGap = 28;
            const colCount = 3;
            const colW = (W - M * 2 - colGap * (colCount - 1)) / colCount;
            let listY = 98;

            ctx.fillStyle = '#1E293B';
            ctx.font = `700 22px ${fontStack}`;
            ctx.fillText('Full Schedule Dates  /  年間レッスン日程一覧', M, listY);
            listY += 34;

            let col = 0;
            let colTopY = listY;
            let curY = listY;
            const bottomLimit = H - 76;

            const advanceColumn = () => {
                col++;
                if (col >= colCount) {
                    initPage(false);
                    col = 0;
                    colTopY = 96;
                }
                curY = colTopY;
            };

            sortedKeys.forEach(key => {
                const monthDays = grouped[key];
                const firstDate = monthDays[0].date;
                const monthHeader = `${firstDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}  /  ${firstDate.getMonth() + 1}月`;

                if (curY + 80 > bottomLimit) advanceColumn();

                const x = M + col * (colW + colGap);
                ctx.fillStyle = accentHex;
                ctx.font = `700 17px ${fontStack}`;
                ctx.fillText(monthHeader, x, curY);
                curY += 8;
                ctx.strokeStyle = '#CBD5E1';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(x, curY);
                ctx.lineTo(x + colW, curY);
                ctx.stroke();
                curY += 22;

                monthDays.forEach(day => {
                    const dow = day.date.getDay();
                    const dayStr = `${day.date.getMonth() + 1}/${day.date.getDate()} (${CONSTANTS.DAYS[dow]}/${CONSTANTS.DAYS_JP[dow]})`;
                    const detailStr = appts.length === 1
                        ? `#${day.items[0].lessonNum} ${day.items[0].timeStr}${day.items[0].isSub ? ' (Sub/代)' : ''}`
                        : day.items.map(it => `${it.appt.title || 'Lesson'}${it.isSub ? '(代)' : ''}`).join(', ');

                    ctx.font = `500 14px ${fontStack}`;
                    const dateW = 122;
                    const wrappedDetails = wrapText(detailStr, colW - dateW);
                    const rh = Math.max(22, wrappedDetails.length * 18 + 6);

                    if (curY + rh > bottomLimit) {
                        advanceColumn();
                        const newX = M + col * (colW + colGap);
                        ctx.fillStyle = '#8393A7';
                        ctx.font = `700 14px ${fontStack}`;
                        ctx.fillText(`${monthHeader} (cont.)`, newX, curY);
                        curY += 22;
                    }

                    const rx = M + col * (colW + colGap);
                    ctx.fillStyle = dow === 0 ? '#E11D48' : dow === 6 ? '#0284C7' : '#334155';
                    ctx.font = `600 14px ${fontStack}`;
                    ctx.fillText(dayStr, rx, curY);

                    ctx.font = `500 13px ${fontStack}`;
                    wrappedDetails.forEach((line, i) => {
                        ctx.fillStyle = appts.length === 1 ? '#475569' : '#334155';
                        ctx.fillText(line, rx + dateW, curY + i * 18);
                    });

                    curY += rh;
                });

                curY += 18;
            });

            // Stamp page numbers & generated date on every page
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
            const genDate = new Date().toLocaleDateString('en-CA');
            canvases.forEach((c, idx) => {
                const cctx = c.getContext('2d')!;
                cctx.fillStyle = '#94A3B8';
                cctx.font = `500 14px ${fontStack}`;
                cctx.fillText(`Generated ${genDate}${client?.name ? ` • ${client.name}` : ''}`, M, H - 30);
                const footer = `Page ${idx + 1} / ${canvases.length}`;
                cctx.fillText(footer, W - M - cctx.measureText(footer).width, H - 30);

                if (idx > 0) doc.addPage();
                doc.addImage(c.toDataURL('image/png'), 'PNG', 0, 0, 210, 297);
            });

            doc.save(filename);
            return { pageCount: canvases.length, filename };
        }

        // Fallback vector PDF if document is unavailable
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        doc.setFontSize(14);
        doc.text(mainTitle, 15, 20);
        doc.save(filename);
        return { pageCount: 1, filename };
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
            const eff = Logic.getEffectiveTime(appt, date.getDay());
            return [
                lessonNum,
                Logic.formatDateStr(date),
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
                const eff = Logic.getEffectiveTime(entry.appt, dow);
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
        dayIndex?: number
    ): Map<string, Appointment[]> => {
        const conflictMap = new Map<string, Appointment[]>();
        const active = dayEntries.filter(e => !e.appt.isSubstitute && !e.isSub);

        for (let i = 0; i < active.length; i++) {
            const a = active[i].appt;
            const ta = Logic.getEffectiveTime(a, dayIndex);
            const aStart = ta.startHour * 60 + ta.startMinute;
            const aEnd = aStart + ta.durationMinutes;

            for (let j = i + 1; j < active.length; j++) {
                const b = active[j].appt;
                const tb = Logic.getEffectiveTime(b, dayIndex);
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
    }
};
