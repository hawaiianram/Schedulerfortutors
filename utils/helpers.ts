import { CONSTANTS } from '../constants';
import {
    Appointment,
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

        const frequency = (appt.dayFrequencies && appt.dayFrequencies[dayOfWeek])
            ? appt.dayFrequencies[dayOfWeek]
            : appt.frequency;

        if (frequency !== 'Weekly') {
            const occ = Math.floor((dateNum - 1) / 7) + 1;
            if (frequency === '1st_3rd' && (occ !== 1 && occ !== 3)) return false;
            if (frequency === '2nd_4th' && (occ !== 2 && occ !== 4)) return false;
            if (frequency === 'Monthly' && occ !== 1) return false;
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
                dateMap.get(dateKey)!.items.push({
                    appt,
                    lessonNum: l.lessonNum,
                    isSub: l.isSub,
                    timeStr: Logic.formatTime(appt.startHour, appt.startMinute)
                });
            });
        });

        dateMap.forEach(entry => {
            entry.items.sort((a, b) => (a.appt.startHour * 60 + a.appt.startMinute) - (b.appt.startHour * 60 + b.appt.startMinute));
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

    calculateLayout: (dayAppts: Appointment[]): DayLayoutMap => {
        const sorted = [...dayAppts].sort((a, b) => (a.startHour * 60 + a.startMinute) - (b.startHour * 60 + b.startMinute) || (b.durationMinutes - a.durationMinutes));
        const layout = new Map();
        const clusters: Appointment[][] = [];

        sorted.forEach(appt => {
            const apptStart = appt.startHour * 60 + appt.startMinute;
            const apptEnd = apptStart + appt.durationMinutes;

            const overlappingClusters = clusters.filter(cluster =>
                cluster.some(cAppt => {
                    const cStart = cAppt.startHour * 60 + cAppt.startMinute;
                    const cEnd = cStart + cAppt.durationMinutes;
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
                const start = appt.startHour * 60 + appt.startMinute;
                const end = start + appt.durationMinutes;
                let placed = false;

                for (let i = 0; i < cols.length; i++) {
                    const hasOverlap = cols[i].some(e => {
                        const eStart = e.startHour * 60 + e.startMinute;
                        const eEnd = eStart + e.durationMinutes;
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

        const matchesFrequency = (dateNum: number, freqType: string): boolean => {
            if (freqType === 'Weekly') return true;
            const occ = Math.floor((dateNum - 1) / 7) + 1;
            if (freqType === 'Monthly') return occ === 1;
            if (freqType === '1st_3rd') return occ === 1 || occ === 3;
            if (freqType === '2nd_4th') return occ === 2 || occ === 4;
            return true;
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
                const freqType = (appt.dayFrequencies && appt.dayFrequencies[dayIdx]) || appt.frequency || 'Weekly';
                const dayCode = getDayCode(dayIdx);

                // Find the FIRST date in the academic year matching BOTH weekday and frequency rule
                // so RFC 5545 clients never generate a phantom instance on an unmatched DTSTART
                const startDate = new Date(academicYearStart, 3, 1);
                while (startDate.getDay() !== dayIdx) {
                    startDate.setDate(startDate.getDate() + 1);
                }

                const theoreticalDates: string[] = [];
                let firstMatchingDate: Date | null = null;
                for (let curr = new Date(startDate); curr <= yearEnd; curr.setDate(curr.getDate() + 7)) {
                    if (matchesFrequency(curr.getDate(), freqType)) {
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
                    if (freqType === 'Weekly') {
                        rrule = `FREQ=WEEKLY;BYDAY=${dayCode};UNTIL=${untilUtc}`;
                    } else if (freqType === 'Monthly') {
                        rrule = `FREQ=MONTHLY;BYDAY=1${dayCode};UNTIL=${untilUtc}`;
                    } else if (freqType === '1st_3rd') {
                        rrule = `FREQ=MONTHLY;BYDAY=1${dayCode},3${dayCode};UNTIL=${untilUtc}`;
                    } else if (freqType === '2nd_4th') {
                        rrule = `FREQ=MONTHLY;BYDAY=2${dayCode},4${dayCode};UNTIL=${untilUtc}`;
                    }
                }

                // Prefer emitting RRULE only when there are at least 2 matching dates
                const useRRule = Boolean(firstMatchingDate && theoreticalDates.length > 0 && actualDates.some(d => theoreticalDates.includes(d)));
                const eventStart = useRRule ? firstMatchingDate! : Logic.parseLocalDate(actualDates[0]);
                const duration = Math.max(5, appt.durationMinutes || 45);
                const dtStart = formatDateWithTime(eventStart, appt.startHour, appt.startMinute, 0);
                const dtEnd = formatDateWithTime(eventStart, appt.startHour, appt.startMinute, duration);

                lines.push("BEGIN:VEVENT");
                pushLine(lines, `UID:${appt.id}-${academicYearStart}-${dayIdx}@yearlyscheduler`);
                pushLine(lines, `DTSTAMP:${dtStampUtc}`);
                pushLine(lines, `DTSTART;TZID=${tzid}:${dtStart}`);
                pushLine(lines, `DTEND;TZID=${tzid}:${dtEnd}`);

                if (useRRule && rrule) {
                    pushLine(lines, `RRULE:${rrule}`);
                    if (exDates.length > 0) {
                        const exDateStrings = exDates.map(dStr =>
                            formatDateWithTime(Logic.parseLocalDate(dStr), appt.startHour, appt.startMinute, 0)
                        );
                        pushLine(lines, `EXDATE;TZID=${tzid}:${exDateStrings.join(',')}`);
                    }
                    if (rDates.length > 0) {
                        const rDateStrings = rDates.map(dStr =>
                            formatDateWithTime(Logic.parseLocalDate(dStr), appt.startHour, appt.startMinute, 0)
                        );
                        pushLine(lines, `RDATE;TZID=${tzid}:${rDateStrings.join(',')}`);
                    }
                } else if (actualDates.length > 1) {
                    const rDateStrings = actualDates.slice(1).map(dStr =>
                        formatDateWithTime(Logic.parseLocalDate(dStr), appt.startHour, appt.startMinute, 0)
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

        const endTimeMin = appt.startMinute + appt.durationMinutes;
        const endH = appt.startHour + Math.floor(endTimeMin / 60);
        const endM = endTimeMin % 60;

        const baseText = usedTemplate
            .replace(/{{year}}/g, yearLabel)
            .replace(/{{title}}/g, appt.title)
            .replace(/{{location}}/g, appt.location)
            .replace(/{{startTime}}/g, Logic.formatTime(appt.startHour, appt.startMinute))
            .replace(/{{endTime}}/g, Logic.formatTime(endH, endM))
            .replace(/{{dates}}/g, datesString)
            .replace(/{{count}}/g, dates.length.toString())
            .replace(/.*\{{fee\}}.*\n?/g, '');
        const client = appt.clientId ? activeClientsMap.get(appt.clientId) : undefined;
        return client?.exportFooter ? `${baseText.trim()}\n\n${client.exportFooter}` : baseText;
    },

    generatePDF: async (appt: Appointment, personalHolidays: PersonalHolidays, academicYearStart: number) => {
        return Logic.generateGroupPDF([appt], personalHolidays, academicYearStart);
    },

    generateGroupPDF: async (
        appts: Appointment[],
        personalHolidays: PersonalHolidays,
        academicYearStart: number
    ): Promise<{ pageCount: number; filename: string } | null> => {
        if (!appts || appts.length === 0) return null;
        const { jsPDF } = await import('jspdf');

        const yearLabel = Logic.formatAcademicYear(academicYearStart);
        const schedule = Logic.getCombinedSchedule(appts, personalHolidays, academicYearStart);
        const safeBase = appts.length === 1
            ? Logic.sanitizeFilename(appts[0].title, 'class')
            : 'Combined_Schedule';
        const filename = `${safeBase}_${yearLabel}.pdf`;

        const formatRange = (a: Appointment) => {
            const endMin = a.startHour * 60 + a.startMinute + a.durationMinutes;
            return `${Logic.formatTime(a.startHour, a.startMinute)} - ${Logic.formatTime(Math.floor(endMin / 60), endMin % 60)}`;
        };

        const mainTitle = appts.length === 1 ? (appts[0].title || 'Untitled Class') : "Combined Schedule";
        const locations = Array.from(new Set(appts.map(a => a.location || 'TBD'))).join(', ');
        const totalSlots = schedule.reduce((sum, day) => sum + day.items.length, 0);

        const grouped: Record<string, typeof schedule> = {};
        schedule.forEach(day => {
            const key = `${day.date.getFullYear()}-${pad2(day.date.getMonth())}`;
            if (!grouped[key]) grouped[key] = [];
            grouped[key].push(day);
        });
        const sortedKeys = Object.keys(grouped).sort();

        // Detect characters outside Latin-1 (e.g. Japanese kanji/kana) so we render with system fonts via Canvas instead of garbled Helvetica
        const textBlob = [
            mainTitle,
            locations,
            ...appts.flatMap(a => [a.title, a.location, ...(a.tags || [])])
        ].join(' ');
        const needsUnicodeCanvas = /[^\x00-\xFF]/.test(textBlob);

        if (needsUnicodeCanvas && typeof document !== 'undefined') {
            // High-DPI A4 canvas renderer (210mm x 297mm at ~150dpi -> 1240 x 1754)
            const W = 1240;
            const H = 1754;
            const M = 80;
            const colGap = 36;
            const colCount = 3;
            const colW = (W - M * 2 - colGap * (colCount - 1)) / colCount;
            const fontStack = '"Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", "Segoe UI", sans-serif';

            const canvases: HTMLCanvasElement[] = [];
            let canvas = document.createElement('canvas');
            canvas.width = W;
            canvas.height = H;
            let ctx = canvas.getContext('2d')!;

            const initPage = (isFirst: boolean) => {
                canvas = document.createElement('canvas');
                canvas.width = W;
                canvas.height = H;
                ctx = canvas.getContext('2d')!;
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, W, H);
                canvases.push(canvas);
                if (!isFirst) {
                    ctx.fillStyle = '#0081D5';
                    ctx.font = `700 22px ${fontStack}`;
                    ctx.fillText('Yearly Scheduler for Tutors', M, 56);
                    ctx.fillStyle = '#8393A7';
                    ctx.font = `500 18px ${fontStack}`;
                    ctx.fillText(`${mainTitle} (${yearLabel})`, W - M - ctx.measureText(`${mainTitle} (${yearLabel})`).width, 56);
                    ctx.strokeStyle = '#EBEFF3';
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(M, 72);
                    ctx.lineTo(W - M, 72);
                    ctx.stroke();
                }
            };

            const wrapText = (text: string, maxWidth: number): string[] => {
                if (!text) return [''];
                const out: string[] = [];
                let line = '';
                for (const ch of text) {
                    const test = line + ch;
                    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
                        out.push(line);
                        line = ch;
                    } else {
                        line = test;
                    }
                }
                if (line) out.push(line);
                return out;
            };

            initPage(true);
            let y = 90;

            ctx.fillStyle = '#0081D5';
            ctx.font = `700 36px ${fontStack}`;
            ctx.fillText('Yearly Scheduler for Tutors', M, y);
            y += 48;

            ctx.fillStyle = '#374355';
            ctx.font = `700 28px ${fontStack}`;
            wrapText(mainTitle, W - M * 2).forEach(line => {
                ctx.fillText(line, M, y);
                y += 36;
            });

            ctx.fillStyle = '#8393A7';
            ctx.font = `500 20px ${fontStack}`;
            ctx.fillText(`${yearLabel} Academic Schedule  •  ${totalSlots} Lessons`, M, y);
            y += 34;

            ctx.fillStyle = '#53657D';
            ctx.font = `600 19px ${fontStack}`;
            wrapText(`Location: ${locations}`, W - M * 2).forEach(line => {
                ctx.fillText(line, M, y);
                y += 28;
            });

            if (appts.length === 1) {
                ctx.fillText(`Time: ${formatRange(appts[0])}`, M, y);
                y += 28;
            } else {
                appts.forEach(a => {
                    if (y > H - 140) {
                        initPage(false);
                        y = 110;
                    }
                    ctx.fillStyle = Logic.getApptColor(a).hex;
                    const label = `• ${a.title || 'Lesson'}: ${formatRange(a)}`;
                    wrapText(label, W - M * 2).forEach(line => {
                        ctx.fillText(line, M, y);
                        y += 24;
                    });
                });
            }

            y += 18;
            ctx.strokeStyle = '#0081D5';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(M, y);
            ctx.lineTo(W - M, y);
            ctx.stroke();
            y += 40;

            let col = 0;
            let colTopY = y;
            let curY = y;
            const bottomLimit = H - 80;

            const advanceColumn = () => {
                col++;
                if (col >= colCount) {
                    initPage(false);
                    col = 0;
                    colTopY = 110;
                }
                curY = colTopY;
            };

            sortedKeys.forEach(key => {
                const monthDays = grouped[key];
                const monthHeader = monthDays[0].date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

                if (curY + 80 > bottomLimit) advanceColumn();

                const x = M + col * (colW + colGap);
                ctx.fillStyle = '#0081D5';
                ctx.font = `700 20px ${fontStack}`;
                ctx.fillText(monthHeader, x, curY);
                curY += 10;
                ctx.strokeStyle = '#C9D3DF';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(x, curY);
                ctx.lineTo(x + colW, curY);
                ctx.stroke();
                curY += 24;

                monthDays.forEach(day => {
                    const dayStr = `${day.date.getMonth() + 1}/${day.date.getDate()} (${CONSTANTS.DAYS[day.date.getDay()]})`;
                    const detailStr = appts.length === 1
                        ? `#${day.items[0].lessonNum} ${day.items[0].timeStr}${day.items[0].isSub ? ' (Sub)' : ''}`
                        : day.items.map(it => `${it.appt.title || 'Lesson'}${it.isSub ? '(S)' : ''}`).join(', ');

                    ctx.font = `500 16px ${fontStack}`;
                    const dateW = 104;
                    const wrappedDetails = wrapText(detailStr, colW - dateW);
                    const rowH = Math.max(24, wrappedDetails.length * 20 + 6);

                    if (curY + rowH > bottomLimit) {
                        advanceColumn();
                        const newX = M + col * (colW + colGap);
                        ctx.fillStyle = '#8393A7';
                        ctx.font = `700 16px ${fontStack}`;
                        ctx.fillText(`${monthHeader} (cont.)`, newX, curY);
                        curY += 24;
                    }

                    const rx = M + col * (colW + colGap);
                    ctx.fillStyle = '#374355';
                    ctx.font = `600 16px ${fontStack}`;
                    ctx.fillText(dayStr, rx, curY);

                    ctx.font = `500 15px ${fontStack}`;
                    wrappedDetails.forEach((line, i) => {
                        ctx.fillStyle = appts.length === 1 ? '#53657D' : '#374355';
                        ctx.fillText(line, rx + dateW, curY + i * 20);
                    });

                    curY += rowH;
                });

                curY += 20;
            });

            // Stamp page numbers
            const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
            canvases.forEach((c, idx) => {
                const cctx = c.getContext('2d')!;
                cctx.fillStyle = '#8393A7';
                cctx.font = `500 16px ${fontStack}`;
                const footer = `Page ${idx + 1} of ${canvases.length}`;
                cctx.fillText(footer, W - M - cctx.measureText(footer).width, H - 36);

                if (idx > 0) doc.addPage();
                doc.addImage(c.toDataURL('image/png'), 'PNG', 0, 0, 210, 297);
            });

            doc.save(filename);
            return { pageCount: canvases.length, filename };
        }

        // Crisp vector PDF path for Latin-1 / English schedules
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 15;
        const bottomLimit = pageHeight - 16;

        doc.setTextColor(0, 129, 213);
        doc.setFontSize(20);
        doc.setFont("helvetica", "bold");
        doc.text("Yearly Scheduler for Tutors", margin, 18);

        doc.setTextColor(55, 67, 85);
        doc.setFontSize(15);
        doc.setFont("helvetica", "bold");
        const titleLines = doc.splitTextToSize(mainTitle, pageWidth - margin * 2);
        doc.text(titleLines, margin, 28);
        let y = 28 + titleLines.length * 6.5;

        doc.setFontSize(10);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(110);
        doc.text(`${yearLabel} Academic Schedule  |  Total Classes: ${totalSlots}`, margin, y);
        y += 7;

        doc.setTextColor(55, 67, 85);
        doc.setFontSize(9.5);
        const locLines = doc.splitTextToSize(`Location: ${locations}`, pageWidth - margin * 2);
        doc.text(locLines, margin, y);
        y += locLines.length * 5 + 1;

        if (appts.length === 1) {
            doc.text(`Time: ${formatRange(appts[0])}`, margin, y);
            y += 6;
        } else {
            appts.forEach(a => {
                if (y > bottomLimit - 10) {
                    doc.addPage();
                    y = 18;
                }
                const color = Logic.getPDFColor(a);
                doc.setTextColor(color[0], color[1], color[2]);
                const summaryLines = doc.splitTextToSize(`• ${a.title || 'Lesson'}: ${formatRange(a)}`, pageWidth - margin * 2);
                doc.text(summaryLines, margin, y);
                y += summaryLines.length * 4.5;
            });
            y += 2;
        }

        doc.setDrawColor(0, 129, 213);
        doc.setLineWidth(0.6);
        doc.line(margin, y, pageWidth - margin, y);
        y += 8;

        doc.setFontSize(11);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(0, 129, 213);
        doc.text("Schedule Dates", margin, y);
        y += 7;

        const colCount = 3;
        const colGap = 6;
        const colWidth = (pageWidth - margin * 2 - colGap * (colCount - 1)) / colCount;
        let col = 0;
        let colStartY = y;

        const advanceColumn = () => {
            col++;
            if (col >= colCount) {
                doc.addPage();
                col = 0;
                colStartY = 18;
            }
            y = colStartY;
        };

        sortedKeys.forEach((key) => {
            const monthDays = grouped[key];
            const firstDate = monthDays[0].date;
            const monthHeader = firstDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

            if (y + 18 > bottomLimit) advanceColumn();

            const x = margin + col * (colWidth + colGap);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(9.5);
            doc.setTextColor(0, 129, 213);
            doc.text(monthHeader, x, y);
            y += 1.5;
            doc.setDrawColor(201, 211, 223);
            doc.setLineWidth(0.25);
            doc.line(x, y, x + colWidth, y);
            y += 4.5;

            monthDays.forEach(day => {
                const dayStr = `${day.date.getMonth() + 1}/${day.date.getDate()} (${CONSTANTS.DAYS[day.date.getDay()]})`;
                const detailStr = appts.length === 1
                    ? `#${day.items[0].lessonNum} ${day.items[0].timeStr}${day.items[0].isSub ? ' (S)' : ''}`
                    : day.items.map(item => `${item.appt.title || 'Lesson'}${item.isSub ? '(S)' : ''}`).join(', ');

                doc.setFontSize(8);
                const dateColW = 19;
                const detailLines = doc.splitTextToSize(detailStr, colWidth - dateColW);
                const rowH = Math.max(4.5, detailLines.length * 3.8 + 0.8);

                if (y + rowH > bottomLimit) {
                    advanceColumn();
                    const nx = margin + col * (colWidth + colGap);
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(8);
                    doc.setTextColor(131, 147, 167);
                    doc.text(`${monthHeader} (cont.)`, nx, y);
                    y += 4.5;
                }

                const rx = margin + col * (colWidth + colGap);
                doc.setFont("helvetica", "bold");
                doc.setTextColor(55, 67, 85);
                doc.text(dayStr, rx, y);

                doc.setFont("helvetica", "normal");
                doc.setTextColor(appts.length === 1 ? 83 : 55, appts.length === 1 ? 101 : 67, appts.length === 1 ? 125 : 85);
                doc.text(detailLines, rx + dateColW, y);
                y += rowH;
            });

            y += 4;
        });

        const totalPages = doc.getNumberOfPages();
        for (let p = 1; p <= totalPages; p++) {
            doc.setPage(p);
            doc.setFontSize(8);
            doc.setFont("helvetica", "normal");
            doc.setTextColor(150);
            doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
        }

        doc.save(filename);
        return { pageCount: totalPages, filename };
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

            const conflicts = Logic.findConflictsOnDate(
                dateStr,
                appt.startHour,
                appt.startMinute,
                appt.durationMinutes,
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
        const rows = dates.map(({ date, lessonNum, isSub }) => [
            lessonNum,
            Logic.formatDateStr(date),
            CONSTANTS.DAYS[date.getDay()],
            Logic.formatTime(appt.startHour, appt.startMinute),
            appt.durationMinutes,
            appt.title,
            appt.location,
            (appt.tags || []).join('; '),
            isSub ? 'Yes' : 'No'
        ]);
        Logic.downloadCSV(`${Logic.sanitizeFilename(appt.title, 'class')}_${yearLabel}_schedule.csv`, [headers, ...rows]);
    },

    generateLineSummary: (appointments: Appointment[], academicYearStart: number) => {
        const yearLabel = Logic.formatAcademicYear(academicYearStart);
        let text = `📅 ${yearLabel} Class Schedule Summary\n\n`;
        appointments.forEach(appt => {
            text += `📌 ${appt.title}\n`;
            const days = appt.daysOfWeek.map(d => CONSTANTS.DAYS[d]).join(', ');
            text += `   ${days} ${Logic.formatTime(appt.startHour, appt.startMinute)} - ${Logic.formatTime(appt.startHour + Math.floor((appt.startMinute + appt.durationMinutes) / 60), (appt.startMinute + appt.durationMinutes) % 60)}\n`;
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

        return dayEntries
            .filter(entry => {
                if (excludeApptId && entry.appt.id === excludeApptId) return false;
                if (entry.appt.isSubstitute || entry.isSub) return false;
                const otherStart = entry.appt.startHour * 60 + entry.appt.startMinute;
                const otherEnd = otherStart + entry.appt.durationMinutes;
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
        dayEntries: { appt: Appointment; isSub: boolean }[]
    ): Map<string, Appointment[]> => {
        const conflictMap = new Map<string, Appointment[]>();
        const active = dayEntries.filter(e => !e.appt.isSubstitute && !e.isSub);

        for (let i = 0; i < active.length; i++) {
            const a = active[i].appt;
            const aStart = a.startHour * 60 + a.startMinute;
            const aEnd = aStart + a.durationMinutes;

            for (let j = i + 1; j < active.length; j++) {
                const b = active[j].appt;
                const bStart = b.startHour * 60 + b.startMinute;
                const bEnd = bStart + b.durationMinutes;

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

        const nationalHolidays = Logic.getAcademicYearHolidays(academicYearStart);
        const scheduleMap = Logic.buildScheduleMapByDate(
            existingAppointments,
            personalHolidays,
            academicYearStart,
            params.existingId
        );

        const preferredFree: AutoScheduleCandidate[] = [];
        const preferredConflict: AutoScheduleCandidate[] = [];
        const extraFree: AutoScheduleCandidate[] = [];
        const extraConflict: AutoScheduleCandidate[] = [];

        let blockedByHoliday = 0;
        let blockedByObon = 0;
        let blockedBySummer = 0;

        const startObj = Logic.parseLocalDate(startKey);
        const endObj = Logic.parseLocalDate(endKey);

        for (let d = new Date(startObj); d <= endObj; d.setDate(d.getDate() + 1)) {
            const dow = d.getDay();
            if (!params.daysOfWeek.includes(dow)) continue;

            const dateStr = Logic.formatDateStr(d);
            const month = d.getMonth();
            const dayNum = d.getDate();

            const freq = (params.dayFrequencies && params.dayFrequencies[dow]) || params.frequency;
            let matchesFreq = true;
            if (freq !== 'Weekly') {
                const occ = Math.floor((dayNum - 1) / 7) + 1;
                if (freq === '1st_3rd' && occ !== 1 && occ !== 3) matchesFreq = false;
                if (freq === '2nd_4th' && occ !== 2 && occ !== 4) matchesFreq = false;
                if (freq === 'Monthly' && occ !== 1) matchesFreq = false;
            }

            if (params.skipHolidays && (nationalHolidays[dateStr] || personalHolidays[dateStr])) {
                if (matchesFreq) blockedByHoliday++;
                continue;
            }
            if (params.skipObon && Logic.isObon(month, dayNum)) {
                if (matchesFreq) blockedByObon++;
                continue;
            }
            if (params.observeSummerVacation && Logic.isSummerVacation(month, dayNum)) {
                if (matchesFreq) blockedBySummer++;
                continue;
            }

            const conflicts = Logic.findConflictsOnDate(
                dateStr,
                params.startHour,
                params.startMinute,
                params.durationMinutes,
                scheduleMap,
                params.existingId
            );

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
