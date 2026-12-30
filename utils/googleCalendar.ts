import { Appointment, ClientProfile, PersonalHolidays } from '../types';
import { Logic } from './helpers';

export interface GoogleCalendarSummary {
    id: string;
    summary: string;
    primary?: boolean;
    backgroundColor?: string;
    foregroundColor?: string;
    accessRole: string;
    timeZone?: string;
}

export interface CalendarEventPayload {
    summary: string;
    location?: string;
    description: string;
    start: { dateTime: string; timeZone: string };
    end: { dateTime: string; timeZone: string };
    extendedProperties: {
        private: {
            ysApp: string;
            ysYear: string;
            ysApptId: string;
            ysDate: string;
            ysKey: string;
            ysHash: string;
        };
    };
}

export interface PlannedCalendarSync {
    calendarId: string;
    calendarName: string;
    toCreate: CalendarEventPayload[];
    toUpdate: Array<{ eventId: string; payload: CalendarEventPayload }>;
    toDelete: Array<{ eventId: string; summary: string; dateStr: string }>;
    unchangedCount: number;
}

export interface CalendarSyncOptions {
    privacyMode: boolean;
    includeClientPrefix: boolean;
    clientsById: Map<string, ClientProfile>;
    timeZone?: string;
}

export class CalendarApiError extends Error {
    status: number;
    reason?: string;
    constructor(message: string, status: number, reason?: string) {
        super(message);
        this.name = 'CalendarApiError';
        this.status = status;
        this.reason = reason;
    }
}

const APP_TAG = 'yearly-scheduler';
const DEFAULT_TZ = 'Asia/Tokyo';

const sleep = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));

const calendarFetch = async (
    url: string,
    accessToken: string,
    init: RequestInit = {},
    retries = 3
): Promise<any> => {
    for (let attempt = 0; attempt <= retries; attempt++) {
        const headers: Record<string, string> = {
            Authorization: `Bearer ${accessToken}`,
            ...(init.headers as Record<string, string> || {})
        };
        if (init.body && !headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
        }
        const res = await fetch(url, {
            ...init,
            headers
        });

        if (res.status === 204) return null;

        if ((res.status === 429 || res.status === 503) && attempt < retries) {
            await sleep(450 * Math.pow(2, attempt));
            continue;
        }

        if (!res.ok) {
            let msg = `Google Calendar request failed (${res.status}).`;
            let reason: string | undefined;
            try {
                const errBody = await res.json();
                if (errBody?.error?.message) msg = errBody.error.message;
                reason =
                    errBody?.error?.details?.[0]?.reason ||
                    errBody?.error?.errors?.[0]?.reason ||
                    errBody?.error?.status;
            } catch {
                // Keep default message
            }
            throw new CalendarApiError(msg, res.status, reason);
        }

        return res.json();
    }
};

export const listUserCalendars = async (accessToken: string): Promise<GoogleCalendarSummary[]> => {
    const items: GoogleCalendarSummary[] = [];
    let pageToken: string | undefined;

    do {
        const params = new URLSearchParams({
            minAccessRole: 'writer',
            showHidden: 'false',
            maxResults: '250'
        });
        if (pageToken) params.set('pageToken', pageToken);
        const data = await calendarFetch(
            `https://www.googleapis.com/calendar/v3/users/me/calendarList?${params.toString()}`,
            accessToken
        );
        (data?.items || []).forEach((c: any) => {
            if (!c?.id) return;
            items.push({
                id: c.id,
                summary: c.summaryOverride || c.summary || c.id,
                primary: Boolean(c.primary),
                backgroundColor: c.backgroundColor,
                foregroundColor: c.foregroundColor,
                accessRole: c.accessRole || 'writer',
                timeZone: c.timeZone
            });
        });
        pageToken = data?.nextPageToken;
    } while (pageToken);

    return items.sort((a, b) => {
        if (a.primary && !b.primary) return -1;
        if (!a.primary && b.primary) return 1;
        return a.summary.localeCompare(b.summary);
    });
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const buildLocalDateTimeIso = (dateStr: string, hour: number, minute: number, addMinutes: number): string => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d, hour, minute + addMinutes, 0);
    return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:00`;
};

const simpleHash = (str: string): string => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
};

const buildEventPayload = (
    appt: Appointment,
    dateStr: string,
    lessonNum: number,
    isSub: boolean,
    academicYearStart: number,
    options: CalendarSyncOptions
): CalendarEventPayload => {
    const tz = options.timeZone || DEFAULT_TZ;
    const client = appt.clientId ? options.clientsById.get(appt.clientId) : undefined;
    const rawTitle = appt.title?.trim() || 'Lesson';
    const prefix = options.includeClientPrefix && client?.calendarPrefix?.trim()
        ? client.calendarPrefix.trim()
        : '';
    const baseTitle = prefix && !rawTitle.startsWith(prefix) ? `${prefix} ${rawTitle}` : rawTitle;
    const subTeacher = appt.substituteTeachers?.[dateStr]?.trim();
    const summary = isSub || appt.isSubstitute
        ? `${baseTitle} [SUB${subTeacher ? `: ${subTeacher}` : ''}]`
        : baseTitle;

    const descLines: string[] = [];
    descLines.push(`Lesson #${lessonNum} (${academicYearStart}-${academicYearStart + 1})`);
    if (client?.name) descLines.push(`Client: ${client.name}`);
    if (isSub || appt.isSubstitute) {
        descLines.push(`Substitute${subTeacher ? `: ${subTeacher}` : ''}`);
    }
    if (options.privacyMode) {
        descLines.push(`Students: ${appt.roster?.length || 0}`);
    } else if (appt.roster?.length) {
        descLines.push('');
        descLines.push('Students:');
        appt.roster.forEach(s => descLines.push(`• ${s}`));
    }
    if (appt.textbooks?.length) {
        descLines.push('');
        descLines.push('Materials:');
        appt.textbooks.forEach(b => descLines.push(`• ${b}`));
    }
    const description = descLines.join('\n');
    const location = (appt.location || client?.defaultLocation || '').trim() || undefined;
    const duration = Math.max(5, appt.durationMinutes || 45);
    const startDT = buildLocalDateTimeIso(dateStr, appt.startHour, appt.startMinute, 0);
    const endDT = buildLocalDateTimeIso(dateStr, appt.startHour, appt.startMinute, duration);
    const key = `${academicYearStart}:${appt.id}:${dateStr}`;
    const hash = simpleHash(JSON.stringify({ summary, location: location || '', description, startDT, endDT, tz }));

    return {
        summary,
        ...(location ? { location } : {}),
        description,
        start: { dateTime: startDT, timeZone: tz },
        end: { dateTime: endDT, timeZone: tz },
        extendedProperties: {
            private: {
                ysApp: APP_TAG,
                ysYear: String(academicYearStart),
                ysApptId: appt.id,
                ysDate: dateStr,
                ysKey: key,
                ysHash: hash
            }
        }
    };
};

interface ExistingSyncedEvent {
    id: string;
    summary: string;
    ysKey: string;
    ysDate: string;
    ysApptId: string;
    ysHash: string;
}

const fetchExistingSyncedEvents = async (
    calendarId: string,
    accessToken: string,
    academicYearStart: number
): Promise<ExistingSyncedEvent[]> => {
    const results: ExistingSyncedEvent[] = [];
    let pageToken: string | undefined;

    do {
        const params = new URLSearchParams({
            maxResults: '2500',
            singleEvents: 'false',
            showDeleted: 'false'
        });
        params.append('privateExtendedProperty', `ysApp=${APP_TAG}`);
        params.append('privateExtendedProperty', `ysYear=${academicYearStart}`);
        if (pageToken) params.set('pageToken', pageToken);

        const data = await calendarFetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
            accessToken
        );

        (data?.items || []).forEach((ev: any) => {
            if (!ev?.id || ev.status === 'cancelled') return;
            const priv = ev.extendedProperties?.private;
            if (!priv?.ysKey) return;
            results.push({
                id: ev.id,
                summary: ev.summary || '(Untitled)',
                ysKey: priv.ysKey,
                ysDate: priv.ysDate || '',
                ysApptId: priv.ysApptId || '',
                ysHash: priv.ysHash || ''
            });
        });

        pageToken = data?.nextPageToken;
    } while (pageToken);

    return results;
};

export const planCalendarSync = async (
    calendarId: string,
    calendarName: string,
    accessToken: string,
    appointments: Appointment[],
    personalHolidays: PersonalHolidays,
    academicYearStart: number,
    options: CalendarSyncOptions,
    removeMissingForYear: boolean
): Promise<PlannedCalendarSync> => {
    const desiredMap = new Map<string, CalendarEventPayload>();
    const targetApptIds = new Set(appointments.map(a => a.id));

    appointments.forEach(appt => {
        const dates = Logic.getAnnualLessonDates(appt, personalHolidays, academicYearStart);
        dates.forEach(({ date, lessonNum, isSub }) => {
            const dateStr = Logic.formatDateStr(date);
            const payload = buildEventPayload(appt, dateStr, lessonNum, isSub, academicYearStart, options);
            desiredMap.set(payload.extendedProperties.private.ysKey, payload);
        });
    });

    const existingList = await fetchExistingSyncedEvents(calendarId, accessToken, academicYearStart);
    const existingByKey = new Map<string, ExistingSyncedEvent>();
    existingList.forEach(ev => existingByKey.set(ev.ysKey, ev));

    const toCreate: CalendarEventPayload[] = [];
    const toUpdate: Array<{ eventId: string; payload: CalendarEventPayload }> = [];
    const toDelete: Array<{ eventId: string; summary: string; dateStr: string }> = [];
    let unchangedCount = 0;

    desiredMap.forEach((payload, key) => {
        const existing = existingByKey.get(key);
        if (!existing) {
            toCreate.push(payload);
        } else if (existing.ysHash !== payload.extendedProperties.private.ysHash) {
            toUpdate.push({ eventId: existing.id, payload });
        } else {
            unchangedCount++;
        }
    });

    existingList.forEach(ev => {
        if (desiredMap.has(ev.ysKey)) return;
        // Remove canceled dates for synced classes, or stale classes when syncing full year to this calendar
        if (removeMissingForYear || targetApptIds.has(ev.ysApptId)) {
            toDelete.push({ eventId: ev.id, summary: ev.summary, dateStr: ev.ysDate });
        }
    });

    return {
        calendarId,
        calendarName,
        toCreate,
        toUpdate,
        toDelete,
        unchangedCount
    };
};

export const executeCalendarSync = async (
    accessToken: string,
    plan: PlannedCalendarSync,
    onProgress?: (done: number, total: number, calendarName: string) => void
): Promise<{ created: number; updated: number; deleted: number }> => {
    const encodedCal = encodeURIComponent(plan.calendarId);
    const base = `https://www.googleapis.com/calendar/v3/calendars/${encodedCal}/events`;
    const total = plan.toCreate.length + plan.toUpdate.length + plan.toDelete.length;
    let done = 0;
    let created = 0;
    let updated = 0;
    let deleted = 0;

    const runWithConcurrency = async <T,>(items: T[], concurrency: number, fn: (item: T) => Promise<void>) => {
        let index = 0;
        const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
            while (index < items.length) {
                const current = index++;
                await fn(items[current]);
                done++;
                onProgress?.(done, total, plan.calendarName);
            }
        });
        await Promise.all(workers);
    };

    await runWithConcurrency(plan.toCreate, 4, async (payload) => {
        await calendarFetch(base, accessToken, {
            method: 'POST',
            body: JSON.stringify(payload)
        });
        created++;
    });

    await runWithConcurrency(plan.toUpdate, 4, async ({ eventId, payload }) => {
        await calendarFetch(`${base}/${encodeURIComponent(eventId)}`, accessToken, {
            method: 'PATCH',
            body: JSON.stringify(payload)
        });
        updated++;
    });

    await runWithConcurrency(plan.toDelete, 4, async ({ eventId }) => {
        await calendarFetch(`${base}/${encodeURIComponent(eventId)}`, accessToken, {
            method: 'DELETE'
        });
        deleted++;
    });

    return { created, updated, deleted };
};
