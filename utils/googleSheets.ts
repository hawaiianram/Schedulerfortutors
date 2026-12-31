import { AcademicYearData, Appointment, CalendarEvent, ClientProfile, SchedulerStore } from '../types';
import { CONSTANTS } from '../constants';
import { Logic } from './helpers';

export const SHEET_TABS = {
    CLASSES: 'Classes',
    CLIENTS: 'Clients',
    HOLIDAYS: 'Holidays',
    EVENTS: 'Events',
    GENERATED: 'GeneratedLessons',
    SETTINGS: 'Settings'
} as const;

const CLASSES_HEADERS = [
    'year',
    'id',
    'title',
    'location',
    'daysOfWeek',
    'frequency',
    'dayFrequencies',
    'startTime',
    'durationMinutes',
    'targetLessons',
    'completedLessons',
    'observeSummerVacation',
    'roster',
    'textbooks',
    'excludedDates',
    'additionalDates',
    'substituteDates',
    'isSubstitute',
    'tags',
    'color',
    'substituteTeachers',
    'clientId',
    'programId',
    'weeksOfMonth',
    'dayTimes',
    'dateTimes'
];

const CLIENTS_HEADERS = [
    'id',
    'name',
    'type',
    'defaultLocation',
    'defaultColor',
    'language',
    'exportNote',
    'skipNationalHolidays',
    'observeObon',
    'observeSummerVacation',
    'recurringBlackouts',
    'oneOffBlackouts',
    'skipFifthWeek',
    'calendarPrefix',
    'exportFooter',
    'programQuotas',
    'googleCalendarId',
    'googleCalendarName'
];

const HOLIDAYS_HEADERS = ['year', 'date', 'label', 'type'];

const EVENTS_HEADERS = [
    'year',
    'id',
    'title',
    'startDate',
    'endDate',
    'blocksLessons',
    'category',
    'notes'
];

const GENERATED_HEADERS = [
    'year',
    'date',
    'day',
    'startTime',
    'endTime',
    'durationMinutes',
    'classId',
    'classTitle',
    'location',
    'lessonNum',
    'targetLessons',
    'isSubstitute',
    'rosterCount',
    'students',
    'textbooks'
];

const SETTINGS_HEADERS = ['key', 'value'];

const colIndexToLetter = (colCount: number): string => {
    let n = colCount;
    let out = '';
    while (n > 0) {
        const rem = (n - 1) % 26;
        out = String.fromCharCode(65 + rem) + out;
        n = Math.floor((n - 1) / 26);
    }
    return out || 'A';
};

// Simple deterministic hash (FNV-1a 32-bit) for comparing local vs. sheet snapshots
const hashString = (str: string): string => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
};

export const computeSyncFingerprint = (
    years: Record<string, AcademicYearData>,
    messageTemplate?: string,
    clients?: ClientProfile[]
): string => {
    const normalizedYears = Object.keys(years)
        .sort()
        .map(yearKey => {
            const yd = years[yearKey];
            const appts = [...(yd?.appointments || [])]
                .map(a => ({
                    id: a.id,
                    title: a.title || '',
                    location: a.location || '',
                    daysOfWeek: [...(a.daysOfWeek || [])].sort((x, y) => x - y),
                    frequency: a.frequency || 'Weekly',
                    dayFrequencies: a.dayFrequencies
                        ? Object.keys(a.dayFrequencies).sort().map(k => [k, a.dayFrequencies![Number(k)]])
                        : [],
                    dayTimes: a.dayTimes
                        ? Object.keys(a.dayTimes)
                            .sort()
                            .map(k => {
                                const dt = a.dayTimes![Number(k)];
                                return [k, dt.startHour, dt.startMinute, dt.durationMinutes ?? null];
                            })
                        : [],
                    dateTimes: a.dateTimes
                        ? Object.keys(a.dateTimes)
                            .sort()
                            .map(k => {
                                const dt = a.dateTimes![k];
                                return [k, dt.startHour, dt.startMinute, dt.durationMinutes ?? null];
                            })
                        : [],
                    startHour: a.startHour,
                    startMinute: a.startMinute,
                    durationMinutes: a.durationMinutes,
                    targetLessons: a.targetLessons,
                    completedLessons: a.completedLessons,
                    observeSummerVacation: Boolean(a.observeSummerVacation),
                    roster: a.roster || [],
                    textbooks: a.textbooks || [],
                    tags: [...(a.tags || [])].sort(),
                    color: a.color || '',
                    excludedDates: [...(a.excludedDates || [])].sort(),
                    additionalDates: [...(a.additionalDates || [])].sort(),
                    substituteDates: [...(a.substituteDates || [])].sort(),
                    substituteTeachers: a.substituteTeachers
                        ? Object.keys(a.substituteTeachers).sort().map(k => [k, a.substituteTeachers![k]])
                        : [],
                    isSubstitute: Boolean(a.isSubstitute),
                    clientId: a.clientId || '',
                    programId: a.programId || '',
                    weeksOfMonth: a.weeksOfMonth ? [...a.weeksOfMonth].sort((x, y) => x - y) : []
                }))
                .sort((a, b) => a.id.localeCompare(b.id));

            const holidays = Object.entries(yd?.personalHolidays || {})
                .sort(([a], [b]) => a.localeCompare(b));

            const events = [...(yd?.events || [])]
                .map(ev => ({
                    id: ev.id,
                    title: ev.title || '',
                    startDate: ev.startDate || '',
                    endDate: ev.endDate || '',
                    blocksLessons: Boolean(ev.blocksLessons),
                    category: ev.category || 'no_lesson',
                    notes: ev.notes || ''
                }))
                .sort((a, b) => a.id.localeCompare(b.id));

            return { yearKey, appts, holidays, events };
        });

    const normalizedClients = [...(clients || [])]
        .map(c => ({
            id: c.id,
            name: c.name || '',
            type: c.type,
            defaultLocation: c.defaultLocation || '',
            defaultColor: c.defaultColor || '',
            language: c.language || '',
            exportNote: c.exportNote || '',
            skipNationalHolidays: c.skipNationalHolidays !== false,
            observeObon: c.observeObon !== false,
            observeSummerVacation: Boolean(c.observeSummerVacation),
            recurringBlackouts: [...(c.recurringBlackouts || [])]
                .map(b => [b.id, b.label, b.startMonth, b.startDay, b.endMonth, b.endDay])
                .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
            oneOffBlackouts: [...(c.oneOffBlackouts || [])]
                .map(b => [b.id, b.label, b.startDate, b.endDate])
                .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
            skipFifthWeek: Boolean(c.skipFifthWeek),
            calendarPrefix: c.calendarPrefix || '',
            exportFooter: c.exportFooter || '',
            programQuotas: [...(c.programQuotas || [])]
                .map(q => [q.id, q.name, q.annualLessons])
                .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
            googleCalendarId: c.googleCalendarId || '',
            googleCalendarName: c.googleCalendarName || ''
        }))
        .sort((a, b) => a.id.localeCompare(b.id));

    const payload = JSON.stringify({
        years: normalizedYears,
        clients: normalizedClients,
        messageTemplate: messageTemplate ?? ''
    });
    return hashString(payload);
};

export interface SheetMetadata {
    spreadsheetId: string;
    title: string;
    sheets: { sheetId: number; title: string }[];
    spreadsheetUrl: string;
}

export class SheetsApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
        super(message);
        this.status = status;
    }
}

export const extractSpreadsheetId = (input: string): string | null => {
    const trimmed = input.trim();
    if (!trimmed) return null;
    const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (urlMatch) return urlMatch[1];
    if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
    return null;
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const dayNamesToIndices = (raw: string): number[] => {
    if (!raw || !raw.trim()) return [1];
    const nameMap: Record<string, number> = {
        sun: 0, sunday: 0, '日': 0,
        mon: 1, monday: 1, '月': 1,
        tue: 2, tuesday: 2, '火': 2,
        wed: 3, wednesday: 3, '水': 3,
        thu: 4, thursday: 4, '木': 4,
        fri: 5, friday: 5, '金': 5,
        sat: 6, saturday: 6, '土': 6
    };
    const indices: number[] = [];
    raw.split(/[,;/]+/).forEach(part => {
        const token = part.trim().toLowerCase();
        if (!token) return;
        if (/^[0-6]$/.test(token)) {
            indices.push(Number(token));
        } else if (token in nameMap) {
            indices.push(nameMap[token]);
        }
    });
    const unique = Array.from(new Set(indices)).sort((a, b) => a - b);
    return unique.length > 0 ? unique : [1];
};

const parseDayFrequencies = (
    raw: string
): Record<number, 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly'> | undefined => {
    if (!raw || !raw.trim()) return undefined;
    const valid = new Set(['Weekly', '1st_3rd', '2nd_4th', 'Monthly']);
    const result: Record<number, 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly'> = {};
    raw.split(';').forEach(pair => {
        const [dayPart, freqPart] = pair.split(':').map(s => s?.trim());
        if (!dayPart || !freqPart || !valid.has(freqPart)) return;
        const [idx] = dayNamesToIndices(dayPart);
        if (idx >= 0 && idx <= 6) {
            result[idx] = freqPart as 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly';
        }
    });
    return Object.keys(result).length > 0 ? result : undefined;
};

const serializeDayFrequencies = (
    dayFreqs?: Record<number, 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly'>
): string => {
    if (!dayFreqs) return '';
    return Object.entries(dayFreqs)
        .map(([idx, freq]) => `${CONSTANTS.DAYS[Number(idx)]}:${freq}`)
        .join('; ');
};

const splitList = (raw: string, sep: RegExp): string[] => {
    if (!raw || !raw.trim()) return [];
    return raw.split(sep).map(s => s.trim()).filter(Boolean);
};

const parseBool = (raw: string): boolean => {
    const v = (raw || '').trim().toLowerCase();
    return v === 'true' || v === 'yes' || v === '1';
};

const parseTimeStr = (raw: string): { h: number; m: number } => {
    const match = (raw || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return { h: 9, m: 0 };
    return {
        h: Math.min(23, Math.max(0, Number(match[1]))),
        m: Math.min(59, Math.max(0, Number(match[2])))
    };
};

const sheetsFetch = async (url: string, accessToken: string, init?: RequestInit) => {
    const res = await fetch(url, {
        ...init,
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            ...(init?.headers || {})
        }
    });
    if (!res.ok) {
        let detail = `Request failed (${res.status})`;
        try {
            const errJson = await res.json();
            if (errJson?.error?.message) detail = errJson.error.message;
        } catch {
            // Keep default message
        }
        throw new SheetsApiError(detail, res.status);
    }
    return res.json();
};

export const fetchSpreadsheetMetadata = async (
    spreadsheetId: string,
    accessToken: string
): Promise<SheetMetadata> => {
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,properties.title,spreadsheetUrl,sheets.properties(sheetId,title)`;
    const data = await sheetsFetch(url, accessToken);
    return {
        spreadsheetId: data.spreadsheetId,
        title: data.properties?.title || 'Untitled Spreadsheet',
        spreadsheetUrl: data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
        sheets: (data.sheets || []).map((s: any) => ({
            sheetId: s.properties?.sheetId ?? 0,
            title: s.properties?.title || ''
        }))
    };
};

export const createSchedulerSpreadsheet = async (
    title: string,
    accessToken: string
): Promise<SheetMetadata> => {
    const body = {
        properties: { title },
        sheets: [
            { properties: { title: SHEET_TABS.CLASSES, gridProperties: { frozenRowCount: 1 } } },
            { properties: { title: SHEET_TABS.CLIENTS, gridProperties: { frozenRowCount: 1 } } },
            { properties: { title: SHEET_TABS.HOLIDAYS, gridProperties: { frozenRowCount: 1 } } },
            { properties: { title: SHEET_TABS.EVENTS, gridProperties: { frozenRowCount: 1 } } },
            { properties: { title: SHEET_TABS.GENERATED, gridProperties: { frozenRowCount: 1 } } },
            { properties: { title: SHEET_TABS.SETTINGS, gridProperties: { frozenRowCount: 1 } } }
        ]
    };
    const data = await sheetsFetch('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
        method: 'POST',
        body: JSON.stringify(body)
    });
    return {
        spreadsheetId: data.spreadsheetId,
        title: data.properties?.title || title,
        spreadsheetUrl: data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
        sheets: (data.sheets || []).map((s: any) => ({
            sheetId: s.properties?.sheetId ?? 0,
            title: s.properties?.title || ''
        }))
    };
};

const ensureRequiredTabs = async (
    meta: SheetMetadata,
    accessToken: string
): Promise<SheetMetadata> => {
    const existingNames = new Set(meta.sheets.map(s => s.title));
    const missing = Object.values(SHEET_TABS).filter(name => !existingNames.has(name));
    if (missing.length === 0) return meta;

    await sheetsFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(meta.spreadsheetId)}:batchUpdate`,
        accessToken,
        {
            method: 'POST',
            body: JSON.stringify({
                requests: missing.map(title => ({
                    addSheet: {
                        properties: {
                            title,
                            gridProperties: { frozenRowCount: 1 }
                        }
                    }
                }))
            })
        }
    );

    return fetchSpreadsheetMetadata(meta.spreadsheetId, accessToken);
};

export const buildSheetRowsFromStore = (
    store: SchedulerStore,
    scope: 'all' | 'active',
    messageTemplate?: string
): {
    classesRows: (string | number | boolean)[][];
    clientsRows: (string | number | boolean)[][];
    holidaysRows: (string | number)[][];
    eventsRows: (string | number | boolean)[][];
    generatedRows: (string | number | boolean)[][];
    settingsRows: (string | number)[][];
    yearKeys: string[];
    classCount: number;
    clientCount: number;
    holidayCount: number;
    eventCount: number;
    generatedCount: number;
} => {
    Logic.setActiveClients(store.clients || []);
    const yearKeys = scope === 'active'
        ? [String(store.activeYear)]
        : Object.keys(store.years).sort();

    const classesRows: (string | number | boolean)[][] = [CLASSES_HEADERS];
    const clientsRows: (string | number | boolean)[][] = [CLIENTS_HEADERS];
    (store.clients || []).forEach(c => {
        clientsRows.push([
            c.id,
            c.name,
            c.type,
            c.defaultLocation || '',
            c.defaultColor || '',
            c.language || '',
            c.exportNote || '',
            c.skipNationalHolidays !== false,
            c.observeObon !== false,
            Boolean(c.observeSummerVacation),
            c.recurringBlackouts && c.recurringBlackouts.length > 0 ? JSON.stringify(c.recurringBlackouts) : '',
            c.oneOffBlackouts && c.oneOffBlackouts.length > 0 ? JSON.stringify(c.oneOffBlackouts) : '',
            Boolean(c.skipFifthWeek),
            c.calendarPrefix || '',
            c.exportFooter || '',
            c.programQuotas && c.programQuotas.length > 0 ? JSON.stringify(c.programQuotas) : '',
            c.googleCalendarId || '',
            c.googleCalendarName || ''
        ]);
    });
    const holidaysRows: (string | number)[][] = [HOLIDAYS_HEADERS];
    const eventsRows: (string | number | boolean)[][] = [EVENTS_HEADERS];
    const generatedRows: (string | number | boolean)[][] = [GENERATED_HEADERS];
    const settingsRows: (string | number)[][] = [
        SETTINGS_HEADERS,
        ['schemaVersion', 'v4'],
        ['activeYear', store.activeYear],
        ...(messageTemplate !== undefined ? [['messageTemplate', messageTemplate]] : []),
        ['lastUpdated', new Date().toISOString()]
    ];

    let classCount = 0;
    let holidayCount = 0;
    let eventCount = 0;
    let generatedCount = 0;

    yearKeys.forEach(yearKey => {
        const yearNum = Number(yearKey);
        const yearData = store.years[yearKey];
        if (!yearData || isNaN(yearNum)) return;

        // 1. Classes rows
        yearData.appointments.forEach(appt => {
            classCount++;
            classesRows.push([
                yearNum,
                appt.id,
                appt.title,
                appt.location,
                (appt.daysOfWeek || []).map(d => CONSTANTS.DAYS[d]).join(', '),
                appt.frequency,
                serializeDayFrequencies(appt.dayFrequencies),
                `${pad2(appt.startHour)}:${pad2(appt.startMinute)}`,
                appt.durationMinutes,
                appt.targetLessons,
                appt.completedLessons,
                Boolean(appt.observeSummerVacation),
                (appt.roster || []).join('; '),
                (appt.textbooks || []).join('; '),
                (appt.excludedDates || []).join(', '),
                (appt.additionalDates || []).join(', '),
                (appt.substituteDates || []).join(', '),
                Boolean(appt.isSubstitute),
                (appt.tags || []).join('; '),
                appt.color || '',
                appt.substituteTeachers && Object.keys(appt.substituteTeachers).length > 0
                    ? JSON.stringify(appt.substituteTeachers)
                    : '',
                appt.clientId || '',
                appt.programId || '',
                appt.weeksOfMonth && appt.weeksOfMonth.length > 0 ? appt.weeksOfMonth.join(',') : '',
                appt.dayTimes && Object.keys(appt.dayTimes).length > 0 ? JSON.stringify(appt.dayTimes) : '',
                appt.dateTimes && Object.keys(appt.dateTimes).length > 0 ? JSON.stringify(appt.dateTimes) : ''
            ]);
        });

        // 2. Holidays rows (personal + auto-calculated national for external programs)
        const personalEntries = Object.entries(yearData.personalHolidays || {}).sort(([a], [b]) => a.localeCompare(b));
        personalEntries.forEach(([dateStr, label]) => {
            holidayCount++;
            holidaysRows.push([yearNum, dateStr, label, 'Personal']);
        });

        const nationalHolidays = Logic.getAcademicYearHolidays(yearNum);
        Object.entries(nationalHolidays)
            .sort(([a], [b]) => a.localeCompare(b))
            .forEach(([dateStr, label]) => {
                holidaysRows.push([yearNum, dateStr, label, 'National']);
            });

        // 2b. Events rows (multi-day trips, homestay, special events like Halloween)
        (yearData.events || []).forEach(ev => {
            eventCount++;
            eventsRows.push([
                yearNum,
                ev.id,
                ev.title,
                ev.startDate,
                ev.endDate,
                Boolean(ev.blocksLessons),
                ev.category,
                ev.notes || ''
            ]);
        });

        // 3. Flattened GeneratedLessons rows for external programs (respecting blocking events)
        const effectiveHolidays = Logic.getEffectiveHolidays(yearData.personalHolidays, yearData.events);
        const scheduleEntries: {
            dateStr: string;
            appt: Appointment;
            lessonNum: number;
            isSub: boolean;
        }[] = [];

        yearData.appointments.forEach(appt => {
            const dates = Logic.getAnnualLessonDates(appt, effectiveHolidays, yearNum);
            dates.forEach(d => {
                scheduleEntries.push({
                    dateStr: Logic.formatDateStr(d.date),
                    appt,
                    lessonNum: d.lessonNum,
                    isSub: d.isSub
                });
            });
        });

        scheduleEntries.sort((a, b) => {
            const dc = a.dateStr.localeCompare(b.dateStr);
            if (dc !== 0) return dc;
            const dow = Logic.parseLocalDate(a.dateStr).getDay();
            const ta = Logic.getEffectiveTime(a.appt, dow, a.dateStr);
            const tb = Logic.getEffectiveTime(b.appt, dow, b.dateStr);
            return (ta.startHour * 60 + ta.startMinute) - (tb.startHour * 60 + tb.startMinute);
        });

        scheduleEntries.forEach(({ dateStr, appt, lessonNum, isSub }) => {
            generatedCount++;
            const d = Logic.parseLocalDate(dateStr);
            const eff = Logic.getEffectiveTime(appt, d.getDay(), dateStr);
            const endTotalM = eff.startHour * 60 + eff.startMinute + eff.durationMinutes;
            generatedRows.push([
                yearNum,
                dateStr,
                CONSTANTS.DAYS[d.getDay()],
                `${pad2(eff.startHour)}:${pad2(eff.startMinute)}`,
                `${pad2(Math.floor(endTotalM / 60) % 24)}:${pad2(endTotalM % 60)}`,
                eff.durationMinutes,
                appt.id,
                appt.title,
                appt.location,
                lessonNum,
                appt.targetLessons,
                Boolean(isSub || appt.isSubstitute),
                (appt.roster || []).length,
                (appt.roster || []).join('; '),
                (appt.textbooks || []).join('; ')
            ]);
        });
    });

    return {
        classesRows,
        clientsRows,
        holidaysRows,
        eventsRows,
        generatedRows,
        settingsRows,
        yearKeys,
        classCount,
        clientCount: (store.clients || []).length,
        holidayCount,
        eventCount,
        generatedCount
    };
};

export const pushStoreToSheet = async (
    meta: SheetMetadata,
    store: SchedulerStore,
    scope: 'all' | 'active',
    accessToken: string,
    messageTemplate?: string
): Promise<{ classCount: number; holidayCount: number; generatedCount: number; fingerprint: string }> => {
    const ensuredMeta = await ensureRequiredTabs(meta, accessToken);
    const id = ensuredMeta.spreadsheetId;

    // When pushing only the active year, keep other years already stored in the sheet
    let mergedStore: SchedulerStore = store;
    let effectiveTemplate = messageTemplate;
    if (scope === 'active') {
        try {
            const existing = await pullYearsFromSheet(ensuredMeta, accessToken);
            const nextYears: Record<string, AcademicYearData> = { ...existing.years };
            nextYears[String(store.activeYear)] = store.years[String(store.activeYear)] || {
                appointments: [],
                personalHolidays: {}
            };
            mergedStore = { ...store, years: nextYears };
            if (effectiveTemplate === undefined && existing.messageTemplate !== undefined) {
                effectiveTemplate = existing.messageTemplate;
            }
        } catch {
            // If sheet is brand new or empty, proceed with just active year
        }
    }

    const built = buildSheetRowsFromStore(mergedStore, 'all', effectiveTemplate);

    // Clear target tabs first so deleted classes/holidays/events do not leave stale trailing rows
    await sheetsFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}/values:batchClear`,
        accessToken,
        {
            method: 'POST',
            body: JSON.stringify({
                ranges: [
                    `${SHEET_TABS.CLASSES}!A:${colIndexToLetter(CLASSES_HEADERS.length)}`,
                    `${SHEET_TABS.CLIENTS}!A:${colIndexToLetter(CLIENTS_HEADERS.length)}`,
                    `${SHEET_TABS.HOLIDAYS}!A:${colIndexToLetter(HOLIDAYS_HEADERS.length)}`,
                    `${SHEET_TABS.EVENTS}!A:${colIndexToLetter(EVENTS_HEADERS.length)}`,
                    `${SHEET_TABS.GENERATED}!A:${colIndexToLetter(GENERATED_HEADERS.length)}`,
                    `${SHEET_TABS.SETTINGS}!A:${colIndexToLetter(SETTINGS_HEADERS.length)}`
                ]
            })
        }
    );

    // Write fresh values (RAW keeps YYYY-MM-DD, HH:MM, and IDs exact across locales)
    await sheetsFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}/values:batchUpdate`,
        accessToken,
        {
            method: 'POST',
            body: JSON.stringify({
                valueInputOption: 'RAW',
                data: [
                    { range: `${SHEET_TABS.CLASSES}!A1`, values: built.classesRows },
                    { range: `${SHEET_TABS.CLIENTS}!A1`, values: built.clientsRows },
                    { range: `${SHEET_TABS.HOLIDAYS}!A1`, values: built.holidaysRows },
                    { range: `${SHEET_TABS.EVENTS}!A1`, values: built.eventsRows },
                    { range: `${SHEET_TABS.GENERATED}!A1`, values: built.generatedRows },
                    { range: `${SHEET_TABS.SETTINGS}!A1`, values: built.settingsRows }
                ]
            })
        }
    );

    return {
        classCount: built.classCount,
        holidayCount: built.holidayCount,
        generatedCount: built.generatedCount,
        fingerprint: computeSyncFingerprint(mergedStore.years, effectiveTemplate, mergedStore.clients)
    };
};

export const pullYearsFromSheet = async (
    meta: SheetMetadata,
    accessToken: string
): Promise<{
    years: Record<string, AcademicYearData>;
    clients: ClientProfile[];
    classCount: number;
    personalHolidayCount: number;
    messageTemplate?: string;
    activeYear?: number;
    fingerprint: string;
}> => {
    const tabNames = new Set(meta.sheets.map(s => s.title));
    if (
        !tabNames.has(SHEET_TABS.CLASSES) &&
        !tabNames.has(SHEET_TABS.CLIENTS) &&
        !tabNames.has(SHEET_TABS.HOLIDAYS) &&
        !tabNames.has(SHEET_TABS.EVENTS) &&
        !tabNames.has(SHEET_TABS.SETTINGS)
    ) {
        return {
            years: {},
            clients: [],
            classCount: 0,
            personalHolidayCount: 0,
            fingerprint: computeSyncFingerprint({}, '', [])
        };
    }

    const ranges: string[] = [];
    if (tabNames.has(SHEET_TABS.CLASSES)) ranges.push(`${SHEET_TABS.CLASSES}!A1:${colIndexToLetter(CLASSES_HEADERS.length)}5000`);
    if (tabNames.has(SHEET_TABS.CLIENTS)) ranges.push(`${SHEET_TABS.CLIENTS}!A1:${colIndexToLetter(CLIENTS_HEADERS.length)}1000`);
    if (tabNames.has(SHEET_TABS.HOLIDAYS)) ranges.push(`${SHEET_TABS.HOLIDAYS}!A1:${colIndexToLetter(HOLIDAYS_HEADERS.length)}5000`);
    if (tabNames.has(SHEET_TABS.EVENTS)) ranges.push(`${SHEET_TABS.EVENTS}!A1:${colIndexToLetter(EVENTS_HEADERS.length)}2000`);
    if (tabNames.has(SHEET_TABS.SETTINGS)) ranges.push(`${SHEET_TABS.SETTINGS}!A1:${colIndexToLetter(SETTINGS_HEADERS.length)}200`);

    const query = ranges.map(r => `ranges=${encodeURIComponent(r)}`).join('&');
    const data = await sheetsFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(meta.spreadsheetId)}/values:batchGet?${query}`,
        accessToken
    );

    const years: Record<string, AcademicYearData> = {};
    const clients: ClientProfile[] = [];
    const ensureYear = (yearKey: string): AcademicYearData => {
        if (!years[yearKey]) {
            years[yearKey] = { appointments: [], personalHolidays: {}, events: [] };
        } else if (!years[yearKey].events) {
            years[yearKey].events = [];
        }
        return years[yearKey];
    };

    let classCount = 0;
    let personalHolidayCount = 0;
    let messageTemplate: string | undefined;
    let activeYear: number | undefined;

    (data.valueRanges || []).forEach((vr: any) => {
        const rangeName: string = vr.range || '';
        const rows: string[][] = vr.values || [];
        if (rows.length <= 1) return;

        const headers = rows[0].map(h => (h || '').trim());
        const colIdx = (name: string) => headers.indexOf(name);

        if (rangeName.startsWith(SHEET_TABS.CLASSES) || rangeName.startsWith(`'${SHEET_TABS.CLASSES}'`)) {
            const get = (row: string[], name: string) => {
                const i = colIdx(name);
                return i >= 0 ? (row[i] ?? '') : '';
            };

            rows.slice(1).forEach(row => {
                const yearRaw = String(get(row, 'year')).trim();
                const yearNum = Number(yearRaw);
                const title = String(get(row, 'title')).trim();
                if (!yearRaw || isNaN(yearNum) || (!title && !String(get(row, 'id')).trim())) return;

                const timeObj = parseTimeStr(String(get(row, 'startTime')));
                const freqRaw = String(get(row, 'frequency')).trim();
                const validFreq = ['Weekly', '1st_3rd', '2nd_4th', 'Monthly'].includes(freqRaw)
                    ? freqRaw
                    : 'Weekly';

                const rawAppt = {
                    id: String(get(row, 'id')).trim() || Math.random().toString(36).slice(2, 11),
                    title,
                    location: String(get(row, 'location')).trim(),
                    daysOfWeek: dayNamesToIndices(String(get(row, 'daysOfWeek'))),
                    frequency: validFreq,
                    dayFrequencies: parseDayFrequencies(String(get(row, 'dayFrequencies'))),
                    dayTimes: (() => {
                        const raw = String(get(row, 'dayTimes')).trim();
                        if (!raw) return undefined;
                        try {
                            return Logic.sanitizeDayTimes(JSON.parse(raw));
                        } catch {
                            return undefined;
                        }
                    })(),
                    dateTimes: (() => {
                        const raw = String(get(row, 'dateTimes')).trim();
                        if (!raw) return undefined;
                        try {
                            return Logic.sanitizeDateTimes(JSON.parse(raw));
                        } catch {
                            return undefined;
                        }
                    })(),
                    startHour: timeObj.h,
                    startMinute: timeObj.m,
                    durationMinutes: Math.max(5, parseInt(String(get(row, 'durationMinutes')), 10) || 45),
                    targetLessons: Math.max(0, parseInt(String(get(row, 'targetLessons')), 10) || 0),
                    completedLessons: Math.max(0, parseInt(String(get(row, 'completedLessons')), 10) || 0),
                    observeSummerVacation: parseBool(String(get(row, 'observeSummerVacation'))),
                    roster: splitList(String(get(row, 'roster')), /;+/),
                    textbooks: splitList(String(get(row, 'textbooks')), /;+/),
                    tags: splitList(String(get(row, 'tags')), /;+/),
                    color: String(get(row, 'color')).trim() || undefined,
                    excludedDates: splitList(String(get(row, 'excludedDates')), /[,;\s]+/),
                    additionalDates: splitList(String(get(row, 'additionalDates')), /[,;\s]+/),
                    substituteDates: splitList(String(get(row, 'substituteDates')), /[,;\s]+/),
                    substituteTeachers: (() => {
                        const raw = String(get(row, 'substituteTeachers')).trim();
                        if (!raw) return undefined;
                        try {
                            const parsed = JSON.parse(raw);
                            return parsed && typeof parsed === 'object' ? parsed : undefined;
                        } catch {
                            return undefined;
                        }
                    })(),
                    isSubstitute: parseBool(String(get(row, 'isSubstitute'))),
                    clientId: String(get(row, 'clientId')).trim() || undefined,
                    programId: String(get(row, 'programId')).trim() || undefined,
                    weeksOfMonth: (() => {
                        const raw = String(get(row, 'weeksOfMonth')).trim();
                        if (!raw) return undefined;
                        const nums = raw.split(/[,;\s]+/).map(s => parseInt(s, 10)).filter(n => !isNaN(n) && n >= 1 && n <= 5);
                        return nums.length > 0 ? nums : undefined;
                    })()
                };

                ensureYear(String(yearNum)).appointments.push(Logic.sanitizeAppointment(rawAppt));
                classCount++;
            });
        } else if (rangeName.startsWith(SHEET_TABS.CLIENTS) || rangeName.startsWith(`'${SHEET_TABS.CLIENTS}'`)) {
            const get = (row: string[], name: string) => {
                const i = colIdx(name);
                return i >= 0 ? (row[i] ?? '') : '';
            };
            rows.slice(1).forEach(row => {
                const name = String(get(row, 'name')).trim();
                const id = String(get(row, 'id')).trim();
                if (!name && !id) return;
                const parseJsonArray = (raw: string) => {
                    if (!raw.trim()) return [];
                    try {
                        const parsed = JSON.parse(raw);
                        return Array.isArray(parsed) ? parsed : [];
                    } catch {
                        return [];
                    }
                };
                clients.push(Logic.sanitizeClientProfile({
                    id: id || Math.random().toString(36).slice(2, 10),
                    name: name || 'Client',
                    type: String(get(row, 'type')).trim() === 'in_house' ? 'in_house' : 'dispatch',
                    defaultLocation: String(get(row, 'defaultLocation')).trim(),
                    defaultColor: String(get(row, 'defaultColor')).trim(),
                    language: String(get(row, 'language')).trim(),
                    exportNote: String(get(row, 'exportNote')).trim(),
                    skipNationalHolidays: String(get(row, 'skipNationalHolidays')).trim() === '' ? true : parseBool(String(get(row, 'skipNationalHolidays'))),
                    observeObon: String(get(row, 'observeObon')).trim() === '' ? true : parseBool(String(get(row, 'observeObon'))),
                    observeSummerVacation: parseBool(String(get(row, 'observeSummerVacation'))),
                    recurringBlackouts: parseJsonArray(String(get(row, 'recurringBlackouts'))),
                    oneOffBlackouts: parseJsonArray(String(get(row, 'oneOffBlackouts'))),
                    skipFifthWeek: parseBool(String(get(row, 'skipFifthWeek'))),
                    calendarPrefix: String(get(row, 'calendarPrefix')).trim(),
                    exportFooter: String(get(row, 'exportFooter')).trim(),
                    programQuotas: parseJsonArray(String(get(row, 'programQuotas'))),
                    googleCalendarId: String(get(row, 'googleCalendarId')).trim(),
                    googleCalendarName: String(get(row, 'googleCalendarName')).trim()
                }));
            });
        } else if (rangeName.startsWith(SHEET_TABS.HOLIDAYS) || rangeName.startsWith(`'${SHEET_TABS.HOLIDAYS}'`)) {
            const get = (row: string[], name: string) => {
                const i = colIdx(name);
                return i >= 0 ? (row[i] ?? '') : '';
            };

            rows.slice(1).forEach(row => {
                const typeVal = String(get(row, 'type')).trim().toLowerCase();
                // National holidays are calculated automatically; only import Personal/School rows
                if (typeVal === 'national') return;

                const yearRaw = String(get(row, 'year')).trim();
                const dateStr = String(get(row, 'date')).trim();
                const label = String(get(row, 'label')).trim() || 'Personal Holiday';
                if (!yearRaw || isNaN(Number(yearRaw)) || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;

                ensureYear(String(Number(yearRaw))).personalHolidays[dateStr] = label;
                personalHolidayCount++;
            });
        } else if (rangeName.startsWith(SHEET_TABS.EVENTS) || rangeName.startsWith(`'${SHEET_TABS.EVENTS}'`)) {
            const get = (row: string[], name: string) => {
                const i = colIdx(name);
                return i >= 0 ? (row[i] ?? '') : '';
            };

            rows.slice(1).forEach(row => {
                const yearRaw = String(get(row, 'year')).trim();
                const startDate = String(get(row, 'startDate')).trim();
                const title = String(get(row, 'title')).trim();
                if (!yearRaw || isNaN(Number(yearRaw)) || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return;

                const cleanEvent: CalendarEvent = Logic.sanitizeCalendarEvent({
                    id: String(get(row, 'id')).trim() || Math.random().toString(36).slice(2, 11),
                    title: title || 'Event',
                    startDate,
                    endDate: String(get(row, 'endDate')).trim() || startDate,
                    blocksLessons: parseBool(String(get(row, 'blocksLessons'))),
                    category: String(get(row, 'category')).trim() || 'no_lesson',
                    notes: String(get(row, 'notes')).trim()
                });
                ensureYear(String(Number(yearRaw))).events!.push(cleanEvent);
            });
        } else if (rangeName.startsWith(SHEET_TABS.SETTINGS) || rangeName.startsWith(`'${SHEET_TABS.SETTINGS}'`)) {
            const keyIdx = colIdx('key') >= 0 ? colIdx('key') : 0;
            const valIdx = colIdx('value') >= 0 ? colIdx('value') : 1;
            rows.slice(1).forEach(row => {
                const k = String(row[keyIdx] ?? '').trim();
                const v = String(row[valIdx] ?? '');
                if (k === 'messageTemplate') messageTemplate = v;
                if (k === 'activeYear') {
                    const y = Number(v);
                    if (!isNaN(y) && y > 2000) activeYear = y;
                }
            });
        }
    });

    return {
        years,
        clients,
        classCount,
        personalHolidayCount,
        messageTemplate,
        activeYear,
        fingerprint: computeSyncFingerprint(years, messageTemplate, clients)
    };
};
