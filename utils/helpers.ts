import { CONSTANTS } from '../constants';
import {
    Appointment,
    DayLayoutMap,
    PersonalHolidays,
    AnnualDate,
    Language,
    AutoScheduleParams,
    AutoScheduleCandidate,
    AutoScheduleResult,
    WeekInfo
} from '../types';
import { jsPDF } from "jspdf";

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

export const Logic = {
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
        observeSummerVacation: Boolean(raw.observeSummerVacation),
        excludedDates: Array.isArray(raw.excludedDates) ? raw.excludedDates : [],
        additionalDates: Array.isArray(raw.additionalDates) ? raw.additionalDates : [],
        substituteDates: Array.isArray(raw.substituteDates) ? raw.substituteDates : [],
        isSubstitute: Boolean(raw.isSubstitute),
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
        observeSummerVacation: Boolean(appt.observeSummerVacation),
        excludedDates: [],
        additionalDates: [],
        substituteDates: [],
        isSubstitute: Boolean(appt.isSubstitute),
    }),

    // Generates a stable color index based on ID
    getApptColor: (appt: Appointment) => {
        let hash = 0;
        for (let i = 0; i < appt.id.length; i++) {
            hash = appt.id.charCodeAt(i) + ((hash << 5) - hash);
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
        if (nationalHolidays[dateStr] || personalHolidays[dateStr]) return false;
        if (Logic.isObon(month, dateNum)) return false;
        if (appt.observeSummerVacation && Logic.isSummerVacation(month, dateNum)) return false;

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

    downloadCSV: (filename: string, rows: any[][]) => {
        const csvContent = rows.map(e => e.map(cell => `"${(cell + '').replace(/"/g, '""')}"`).join(",")).join("\n");
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url; link.download = filename; link.click(); URL.revokeObjectURL(url);
    },

    generateICal: (
        appointments: Appointment[],
        personalHolidays: PersonalHolidays,
        academicYearStart: number,
        privacyMode: boolean = false
    ) => {
        const yearLabel = Logic.formatAcademicYear(academicYearStart);
        const formatICalDate = (d: Date, timeStr?: { h: number, m: number }) => {
            const year = d.getFullYear();
            const month = pad2(d.getMonth() + 1);
            const day = pad2(d.getDate());
            if (timeStr) {
                return `${year}${month}${day}T${pad2(timeStr.h)}${pad2(timeStr.m)}00`;
            }
            return `${year}${month}${day}`;
        };

        const escapeText = (str: string) => {
            return str.replace(/\\/g, '\\\\')
                .replace(/;/g, '\\;')
                .replace(/,/g, '\\,')
                .replace(/\n/g, '\\n');
        };

        const getDayCode = (dayIndex: number) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][dayIndex];

        let icalContent = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//YearlySchedulerForTutors//EN",
            "CALSCALE:GREGORIAN",
            "METHOD:PUBLISH"
        ].join("\r\n") + "\r\n";

        appointments.forEach(appt => {
            const activeDays = appt.daysOfWeek || [];
            const annualDates = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);

            activeDays.forEach(dayIdx => {
                const freqType = (appt.dayFrequencies && appt.dayFrequencies[dayIdx]) || appt.frequency;
                const dayCode = getDayCode(dayIdx);

                const startDate = new Date(academicYearStart, 3, 1);
                while (startDate.getDay() !== dayIdx) {
                    startDate.setDate(startDate.getDate() + 1);
                }

                const endDate = new Date(academicYearStart + 1, 2, 31);
                const untilStr = formatICalDate(endDate) + "T235959";

                let rrule = "";
                if (freqType === 'Weekly') {
                    rrule = `FREQ=WEEKLY;BYDAY=${dayCode};UNTIL=${untilStr}`;
                } else if (freqType === 'Monthly') {
                    rrule = `FREQ=MONTHLY;BYDAY=1${dayCode};UNTIL=${untilStr}`;
                } else if (freqType === '1st_3rd') {
                    rrule = `FREQ=MONTHLY;BYDAY=1${dayCode},3${dayCode};UNTIL=${untilStr}`;
                } else if (freqType === '2nd_4th') {
                    rrule = `FREQ=MONTHLY;BYDAY=2${dayCode},4${dayCode};UNTIL=${untilStr}`;
                }

                const theoreticalDates: string[] = [];
                for (let curr = new Date(startDate); curr <= endDate; curr.setDate(curr.getDate() + 7)) {
                    const dateNum = curr.getDate();
                    let matchesRule = false;
                    if (freqType === 'Weekly') matchesRule = true;
                    else {
                        const occ = Math.floor((dateNum - 1) / 7) + 1;
                        if (freqType === 'Monthly' && occ === 1) matchesRule = true;
                        if (freqType === '1st_3rd' && (occ === 1 || occ === 3)) matchesRule = true;
                        if (freqType === '2nd_4th' && (occ === 2 || occ === 4)) matchesRule = true;
                    }
                    if (matchesRule) {
                        theoreticalDates.push(Logic.formatDateStr(curr));
                    }
                }

                const actualDates: string[] = [];
                annualDates.forEach(({ date }) => {
                    if (date.getDay() === dayIdx) {
                        actualDates.push(Logic.formatDateStr(date));
                    }
                });

                const exDates = theoreticalDates.filter(t => !actualDates.includes(t));
                const rDates = actualDates.filter(a => !theoreticalDates.includes(a));

                const now = new Date();
                const dtStamp = formatICalDate(now, { h: now.getHours(), m: now.getMinutes() });
                const dtStart = formatICalDate(startDate, { h: appt.startHour, m: appt.startMinute });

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
                const description = escapeText(descLines.join("\n"));

                const startTotalM = appt.startHour * 60 + appt.startMinute;
                const endTotalM = startTotalM + appt.durationMinutes;
                const dtEnd = formatICalDate(startDate, { h: Math.floor(endTotalM / 60), m: endTotalM % 60 });

                icalContent += "BEGIN:VEVENT\r\n";
                icalContent += `UID:${appt.id}-${academicYearStart}-${dayIdx}@yearlyscheduler\r\n`;
                icalContent += `DTSTAMP:${dtStamp}\r\n`;
                icalContent += `DTSTART:${dtStart}\r\n`;
                icalContent += `DTEND:${dtEnd}\r\n`;
                icalContent += `RRULE:${rrule}\r\n`;

                if (exDates.length > 0) {
                    const exDateStrings = exDates.map(dStr =>
                        formatICalDate(Logic.parseLocalDate(dStr), { h: appt.startHour, m: appt.startMinute })
                    );
                    icalContent += `EXDATE;VALUE=DATE-TIME:${exDateStrings.join(',')}\r\n`;
                }

                if (rDates.length > 0) {
                    const rDateStrings = rDates.map(dStr =>
                        formatICalDate(Logic.parseLocalDate(dStr), { h: appt.startHour, m: appt.startMinute })
                    );
                    icalContent += `RDATE;VALUE=DATE-TIME:${rDateStrings.join(',')}\r\n`;
                }

                icalContent += `SUMMARY:${escapeText(appt.title)}\r\n`;
                icalContent += `LOCATION:${escapeText(appt.location)}\r\n`;
                icalContent += `DESCRIPTION:${description}\r\n`;
                icalContent += "END:VEVENT\r\n";
            });

            // Handle Manual Additions on days NOT in the weekly pattern
            const offDayDates = annualDates.filter(ad => !activeDays.includes(ad.date.getDay()));

            if (offDayDates.length > 0) {
                const firstOff = offDayDates[0].date;
                const now = new Date();
                const dtStamp = formatICalDate(now, { h: now.getHours(), m: now.getMinutes() });
                const dtStart = formatICalDate(firstOff, { h: appt.startHour, m: appt.startMinute });

                const startTotalM = appt.startHour * 60 + appt.startMinute;
                const endTotalM = startTotalM + appt.durationMinutes;
                const dtEnd = formatICalDate(firstOff, { h: Math.floor(endTotalM / 60), m: endTotalM % 60 });

                const descLines: string[] = [];
                if (privacyMode) descLines.push(`STUDENTS: ${appt.roster ? appt.roster.length : 0}`);
                else if (appt.roster?.length) { descLines.push("STUDENTS:"); appt.roster.forEach(s => descLines.push(`• ${s}`)); }
                const description = escapeText(descLines.join("\n"));

                icalContent += "BEGIN:VEVENT\r\n";
                icalContent += `UID:${appt.id}-${academicYearStart}-extras@yearlyscheduler\r\n`;
                icalContent += `DTSTAMP:${dtStamp}\r\n`;
                icalContent += `DTSTART:${dtStart}\r\n`;
                icalContent += `DTEND:${dtEnd}\r\n`;
                icalContent += `SUMMARY:${escapeText(appt.title)} (Extra)\r\n`;
                icalContent += `LOCATION:${escapeText(appt.location)}\r\n`;
                icalContent += `DESCRIPTION:${description}\r\n`;

                if (offDayDates.length > 1) {
                    const rDateStrings = offDayDates.slice(1).map(ad => formatICalDate(ad.date, { h: appt.startHour, m: appt.startMinute }));
                    icalContent += `RDATE;VALUE=DATE-TIME:${rDateStrings.join(',')}\r\n`;
                }
                icalContent += "END:VEVENT\r\n";
            }
        });

        icalContent += "END:VCALENDAR";

        const blob = new Blob([icalContent], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = appointments.length === 1
            ? `${appointments[0].title.replace(/\s+/g, '_')}_${yearLabel}.ics`
            : `full_schedule_${yearLabel}.ics`;
        link.click();
        URL.revokeObjectURL(url);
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

        return usedTemplate
            .replace(/{{year}}/g, yearLabel)
            .replace(/{{title}}/g, appt.title)
            .replace(/{{location}}/g, appt.location)
            .replace(/{{startTime}}/g, Logic.formatTime(appt.startHour, appt.startMinute))
            .replace(/{{endTime}}/g, Logic.formatTime(endH, endM))
            .replace(/{{dates}}/g, datesString)
            .replace(/{{count}}/g, dates.length.toString())
            .replace(/.*\{{fee\}}.*\n?/g, '');
    },

    generatePDF: (appt: Appointment, personalHolidays: PersonalHolidays, academicYearStart: number) => {
        Logic.generateGroupPDF([appt], personalHolidays, academicYearStart);
    },

    generateGroupPDF: (appts: Appointment[], personalHolidays: PersonalHolidays, academicYearStart: number) => {
        const yearLabel = Logic.formatAcademicYear(academicYearStart);
        const schedule = Logic.getCombinedSchedule(appts, personalHolidays, academicYearStart);
        const doc = new jsPDF();

        doc.setTextColor(0, 129, 213);
        doc.setFontSize(24);
        doc.setFont("helvetica", "bold");
        doc.text("Yearly Scheduler for Tutors", 20, 20);

        doc.setTextColor(55, 67, 85);

        const mainTitle = appts.length === 1 ? appts[0].title : "Combined Schedule";
        doc.setFontSize(18);
        doc.setFont("helvetica", "normal");
        doc.text(mainTitle, 20, 32);

        doc.setFontSize(11);
        doc.setTextColor(100);
        doc.text(`${yearLabel} Academic Schedule`, 20, 38);

        let y = 48;
        doc.setTextColor(55, 67, 85);
        doc.setFontSize(10);

        const locations = Array.from(new Set(appts.map(a => a.location || 'TBD'))).join(', ');
        doc.text(`Location: ${locations}`, 20, y);
        y += 6;

        if (appts.length > 1) {
            appts.forEach(a => {
                const timeRange = `${Logic.formatTime(a.startHour, a.startMinute)} - ${Logic.formatTime(a.startHour + Math.floor((a.startMinute + a.durationMinutes) / 60), (a.startMinute + a.durationMinutes) % 60)}`;
                const color = Logic.getPDFColor(a);
                doc.setTextColor(color[0], color[1], color[2]);
                doc.text(`• ${a.title}: ${timeRange}`, 20, y);
                y += 5;
            });
            y += 4;
        } else {
            const appt = appts[0];
            const timeRange = `${Logic.formatTime(appt.startHour, appt.startMinute)} - ${Logic.formatTime(appt.startHour + Math.floor((appt.startMinute + appt.durationMinutes) / 60), (appt.startMinute + appt.durationMinutes) % 60)}`;
            doc.text(`Time: ${timeRange}`, 20, y);
            y += 6;
        }

        doc.setTextColor(55, 67, 85);
        const totalSlots = schedule.reduce((sum, day) => sum + day.items.length, 0);
        doc.text(`Total Classes: ${totalSlots}`, 20, y);

        y += 15;
        doc.setFontSize(14);
        doc.setTextColor(0, 129, 213);
        doc.text("Schedule Dates", 20, y);
        y += 10;

        const grouped: Record<string, typeof schedule> = {};
        schedule.forEach(day => {
            const key = `${day.date.getFullYear()}-${pad2(day.date.getMonth())}`;
            if (!grouped[key]) grouped[key] = [];
            grouped[key].push(day);
        });

        doc.setFontSize(10);
        doc.setTextColor(0);

        let col = 0;
        const colWidth = 60;
        const startY = y;

        const sortedKeys = Object.keys(grouped).sort();

        sortedKeys.forEach((key) => {
            const monthDays = grouped[key];
            const firstDate = monthDays[0].date;
            const monthHeader = firstDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

            if (y > 250) {
                y = startY;
                col++;
                if (col > 2) {
                    doc.addPage();
                    y = 20;
                    col = 0;
                }
            }

            doc.setFont("helvetica", "bold");
            doc.setTextColor(173, 185, 201);
            doc.text(monthHeader, 20 + (col * colWidth), y);
            y += 6;

            doc.setFont("helvetica", "normal");
            doc.setTextColor(55, 67, 85);

            monthDays.forEach(day => {
                const dayStr = `${day.date.getMonth() + 1}/${day.date.getDate()} (${CONSTANTS.DAYS[day.date.getDay()]})`;

                doc.setTextColor(55, 67, 85);
                doc.text(dayStr, 20 + (col * colWidth), y);

                const timeX = 20 + (col * colWidth) + 30;
                let currentX = timeX;

                if (appts.length === 1) {
                    doc.text(`#${day.items[0].lessonNum} ${day.items[0].timeStr}`, timeX, y);
                } else {
                    day.items.forEach((item, idx) => {
                        const title = item.appt.title;
                        const color = Logic.getPDFColor(item.appt);
                        doc.setTextColor(color[0], color[1], color[2]);
                        doc.text(title + (item.isSub ? '(S)' : ''), currentX, y);
                        currentX += doc.getTextWidth(title + (item.isSub ? '(S)' : '')) + 2;

                        if (idx < day.items.length - 1) {
                            doc.setTextColor(0, 0, 0);
                            doc.text(",", currentX, y);
                            currentX += 3;
                        }
                    });
                }

                y += 5;
            });
            y += 6;
        });

        const filename = appts.length === 1 ? appts[0].title : "Combined_Schedule";
        doc.save(`${filename.replace(/\s+/g, '_')}_${yearLabel}.pdf`);
    },

    generateAppointmentCSV: (appt: Appointment, personalHolidays: PersonalHolidays, academicYearStart: number) => {
        const yearLabel = Logic.formatAcademicYear(academicYearStart);
        const dates = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);
        const headers = ['Lesson #', 'Date', 'Day', 'Start Time', 'Duration', 'Class', 'Location', 'Substitute?'];
        const rows = dates.map(({ date, lessonNum, isSub }) => [
            lessonNum,
            date.toLocaleDateString('ja-JP'),
            CONSTANTS.DAYS[date.getDay()],
            Logic.formatTime(appt.startHour, appt.startMinute),
            appt.durationMinutes,
            appt.title,
            appt.location,
            isSub ? 'Yes' : 'No'
        ]);
        Logic.downloadCSV(`${appt.title.replace(/\s+/g, '_')}_${yearLabel}_schedule.csv`, [headers, ...rows]);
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
