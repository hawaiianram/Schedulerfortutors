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

const sleep = (ms: number, signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
            reject(new DOMException('Sync cancelled.', 'AbortError'));
            return;
        }
        const timer = window.setTimeout(() => {
            signal?.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        const onAbort = () => {
            window.clearTimeout(timer);
            reject(new DOMException('Sync cancelled.', 'AbortError'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
    });

interface CalendarFetchOptions {
    retries?: number;
    signal?: AbortSignal;
    onRateLimit?: (waitMs: number, attempt: number) => void;
    allowNotFound?: boolean;
}

const parseCalendarErrorResponse = async (
    res: Response
): Promise<{ msg: string; reason?: string; isRateLimit: boolean; isDailyLimit: boolean }> => {
    let msg = `Google Calendar request failed (${res.status}).`;
    const allReasons: string[] = [];
    try {
        const errBody = await res.json();
        if (errBody?.error?.message) msg = errBody.error.message;
        const errList = Array.isArray(errBody?.error?.errors) ? errBody.error.errors : [];
        errList.forEach((e: any) => {
            if (e?.reason) allReasons.push(String(e.reason));
        });
        const details = Array.isArray(errBody?.error?.details) ? errBody.error.details : [];
        details.forEach((d: any) => {
            if (d?.reason) allReasons.push(String(d.reason));
        });
        if (errBody?.error?.status) allReasons.push(String(errBody.error.status));
    } catch {
        // Keep default message
    }

    const reason = allReasons[0];
    const lowerMsg = msg.toLowerCase();
    const lowerReasons = allReasons.map(r => r.toLowerCase());
    const isDailyLimit =
        lowerReasons.some(r => r.includes('daily')) ||
        lowerMsg.includes('per day') ||
        lowerMsg.includes('daily limit');
    const isRateLimit =
        !isDailyLimit &&
        (res.status === 429 ||
            lowerReasons.some(
                r =>
                    r === 'ratelimitexceeded' ||
                    r === 'userratelimitexceeded' ||
                    r === 'quotaexceeded' ||
                    r === 'rate_limit_exceeded'
            ) ||
            lowerMsg.includes('rate limit') ||
            lowerMsg.includes('too many requests') ||
            lowerMsg.includes('queries per minute') ||
            lowerMsg.includes('requests per minute'));

    return { msg, reason, isRateLimit, isDailyLimit };
};

const calendarFetch = async (
    url: string,
    accessToken: string,
    init: RequestInit = {},
    options: CalendarFetchOptions = {}
): Promise<any> => {
    const retries = options.retries ?? 6;
    const { signal, onRateLimit, allowNotFound } = options;

    for (let attempt = 0; attempt <= retries; attempt++) {
        if (signal?.aborted) {
            throw new DOMException('Sync cancelled.', 'AbortError');
        }
        const headers: Record<string, string> = {
            Authorization: `Bearer ${accessToken}`,
            ...(init.headers as Record<string, string> || {})
        };
        if (init.body && !headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
        }
        const res = await fetch(url, {
            ...init,
            headers,
            signal
        });

        if (res.status === 204) return null;
        if (allowNotFound && (res.status === 404 || res.status === 410)) return null;

        if (!res.ok) {
            const { msg, reason, isRateLimit } = await parseCalendarErrorResponse(res);
            const isTransientServer = res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504;

            if ((isRateLimit || isTransientServer) && attempt < retries) {
                const retryAfterRaw = res.headers.get('Retry-After');
                const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
                const jitter = Math.floor(Math.random() * 600);
                const expDelay = Math.min(32000, 1200 * Math.pow(2, attempt)) + jitter;
                const waitMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
                    ? Math.min(60000, retryAfterSec * 1000) + jitter
                    : expDelay;

                if (isRateLimit) {
                    onRateLimit?.(waitMs, attempt + 1);
                }
                await sleep(waitMs, signal);
                continue;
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
    const eff = Logic.getEffectiveTime(appt, Logic.parseLocalDate(dateStr).getDay(), dateStr);
    const duration = Math.max(5, eff.durationMinutes || 45);
    const startDT = buildLocalDateTimeIso(dateStr, eff.startHour, eff.startMinute, 0);
    const endDT = buildLocalDateTimeIso(dateStr, eff.startHour, eff.startMinute, duration);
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

export interface ExecuteCalendarSyncOptions {
    signal?: AbortSignal;
    onRateLimit?: (waitMs: number, attempt: number, calendarName: string) => void;
    onCounts?: (counts: { created: number; updated: number; deleted: number }) => void;
}

export const executeCalendarSync = async (
    accessToken: string,
    plan: PlannedCalendarSync,
    onProgress?: (done: number, total: number, calendarName: string) => void,
    options: ExecuteCalendarSyncOptions = {}
): Promise<{ created: number; updated: number; deleted: number }> => {
    const encodedCal = encodeURIComponent(plan.calendarId);
    const base = `https://www.googleapis.com/calendar/v3/calendars/${encodedCal}/events`;
    const total = plan.toCreate.length + plan.toUpdate.length + plan.toDelete.length;
    let done = 0;
    let created = 0;
    let updated = 0;
    let deleted = 0;

    // Adaptive pacing to avoid Google Calendar per-user / per-calendar write burst limits (HTTP 403 rateLimitExceeded)
    const BASE_INTERVAL_MS = 260;
    let minIntervalMs = BASE_INTERVAL_MS;
    let consecutiveOk = 0;
    let lastRequestAt = 0;

    const handleRateLimit = (waitMs: number, attempt: number) => {
        consecutiveOk = 0;
        minIntervalMs = Math.min(1500, Math.round(minIntervalMs * 1.6));
        options.onRateLimit?.(waitMs, attempt, plan.calendarName);
    };

    const runPaced = async <T,>(items: T[], fn: (item: T) => Promise<void>) => {
        for (let i = 0; i < items.length; i++) {
            if (options.signal?.aborted) {
                throw new DOMException('Sync cancelled.', 'AbortError');
            }
            const elapsed = Date.now() - lastRequestAt;
            if (lastRequestAt > 0 && elapsed < minIntervalMs) {
                await sleep(minIntervalMs - elapsed, options.signal);
            }
            lastRequestAt = Date.now();
            await fn(items[i]);
            consecutiveOk++;
            if (consecutiveOk >= 15 && minIntervalMs > BASE_INTERVAL_MS) {
                consecutiveOk = 0;
                minIntervalMs = Math.max(BASE_INTERVAL_MS, Math.round(minIntervalMs * 0.85));
            }
            done++;
            onProgress?.(done, total, plan.calendarName);
            options.onCounts?.({ created, updated, deleted });
        }
    };

    const fetchOpts: CalendarFetchOptions = {
        retries: 6,
        signal: options.signal,
        onRateLimit: handleRateLimit
    };

    await runPaced(plan.toCreate, async (payload) => {
        await calendarFetch(base, accessToken, {
            method: 'POST',
            body: JSON.stringify(payload)
        }, fetchOpts);
        created++;
    });

    await runPaced(plan.toUpdate, async ({ eventId, payload }) => {
        await calendarFetch(`${base}/${encodeURIComponent(eventId)}`, accessToken, {
            method: 'PATCH',
            body: JSON.stringify(payload)
        }, fetchOpts);
        updated++;
    });

    await runPaced(plan.toDelete, async ({ eventId }) => {
        await calendarFetch(`${base}/${encodeURIComponent(eventId)}`, accessToken, {
            method: 'DELETE'
        }, { ...fetchOpts, allowNotFound: true });
        deleted++;
    });

    return { created, updated, deleted };
};
