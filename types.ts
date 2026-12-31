export interface Appointment {
    id: string;
    title: string;
    location: string;
    frequency: 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly';
    targetLessons: number;
    completedLessons: number;

    // Multi-day support
    daysOfWeek: number[];

    // Optional per-day frequency overrides (e.g. Wed 1st_3rd, Thu Weekly)
    dayFrequencies?: Record<number, 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly'>;

    // Optional per-day start time & duration overrides (e.g. Wed 17:05, Sat 11:00)
    dayTimes?: Record<number, DayTimeOverride>;

    // Optional per-date (one-off) start time & duration overrides (e.g. 2026-05-15 -> 14:30, 60m)
    dateTimes?: Record<string, DayTimeOverride>;

    // Optional custom weeks of the month (sorted unique subset of 1..5, e.g. [1,2,3] or [1,4])
    weeksOfMonth?: number[];

    startHour: number;
    startMinute: number;
    durationMinutes: number;
    roster: string[];
    textbooks?: string[];
    tags?: string[];
    color?: string;
    observeSummerVacation: boolean;

    excludedDates: string[];
    additionalDates: string[];
    substituteDates: string[];
    substituteTeachers?: Record<string, string>;
    isSubstitute?: boolean;
    clientId?: string;
    programId?: string;
}

export interface DayTimeOverride {
    startHour: number;
    startMinute: number;
    durationMinutes?: number;
}

export interface DayLayoutItem {
    col: number;
    total: number;
}

export type DayLayoutMap = Map<string, DayLayoutItem>;

export interface PersonalHolidays {
    [dateStr: string]: string;
}

export type CalendarEventCategory = 'travel' | 'event' | 'no_lesson';

export interface CalendarEvent {
    id: string;
    title: string;
    startDate: string; // YYYY-MM-DD
    endDate: string;   // YYYY-MM-DD (>= startDate)
    blocksLessons: boolean;
    category: CalendarEventCategory;
    notes?: string;
}

export interface AnnualDate {
    date: Date;
    lessonNum: number;
    isSub: boolean;
}

export interface AcademicYearData {
    appointments: Appointment[];
    personalHolidays: PersonalHolidays;
    events?: CalendarEvent[];
}

export type ClientType = 'in_house' | 'dispatch';

export interface RecurringBlackout {
    id: string;
    label: string;
    startMonth: number; // 1-12
    startDay: number;   // 1-31
    endMonth: number;   // 1-12
    endDay: number;     // 1-31
}

export interface OneOffBlackout {
    id: string;
    label: string;
    startDate: string; // YYYY-MM-DD
    endDate: string;   // YYYY-MM-DD
}

export interface ProgramQuota {
    id: string;
    name: string;
    annualLessons: number;
}

export interface ClientProfile {
    id: string;
    name: string;
    type: ClientType;
    defaultLocation?: string;
    defaultColor?: string;
    language?: Language;
    exportNote?: string;
    exportFooter?: string;
    calendarPrefix?: string;
    skipNationalHolidays?: boolean;
    observeObon?: boolean;
    observeSummerVacation?: boolean;
    skipFifthWeek?: boolean;
    programQuotas?: ProgramQuota[];
    googleCalendarId?: string;
    googleCalendarName?: string;
    recurringBlackouts: RecurringBlackout[];
    oneOffBlackouts?: OneOffBlackout[];
}

export interface SchedulerStore {
    version: 'v4';
    activeYear: number;
    years: Record<string, AcademicYearData>;
    clients?: ClientProfile[];
}

export type Language = 'en' | 'ja';

export interface AutoScheduleParams {
    existingId?: string;
    title: string;
    location: string;
    clientId?: string;
    seriesSlots?: Array<{
        id: string;
        startHour: number;
        startMinute: number;
        durationMinutes: number;
        dayTimes?: Record<number, DayTimeOverride>;
        clientId?: string;
    }>;
    daysOfWeek: number[];
    frequency: 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly';
    dayFrequencies?: Record<number, 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly'>;
    dayTimes?: Record<number, DayTimeOverride>;
    weeksOfMonth?: number[];
    startHour: number;
    startMinute: number;
    durationMinutes: number;
    targetLessons: number;
    startDate: string; // YYYY-MM-DD
    endDate: string;   // YYYY-MM-DD
    skipHolidays: boolean;
    skipObon: boolean;
    observeSummerVacation: boolean;
    avoidConflicts: boolean;
    allowExtraWeeks: boolean;
    allowConflictFallback: boolean;
    distribution: 'even' | 'earliest';
}

export interface AutoScheduleCandidate {
    dateStr: string;
    tier: 'preferred' | 'extra';
    conflicts: Appointment[];
    isFallbackConflict: boolean;
}

export interface AutoScheduleResult {
    allCandidates: AutoScheduleCandidate[];
    defaultSelectedDates: string[];
    shortfall: number;
    stats: {
        blockedByHoliday: number;
        blockedByObon: number;
        blockedBySummer: number;
        blockedByClient: number;
        blockedByConflict: number;
        availablePreferredFree: number;
        availablePreferredTotal: number;
        availableExtraFree: number;
    };
}

export interface SeriesMemberScheduleResult {
    memberId: string;
    targetLessons: number;
    selectedDates: string[];
    sharedDates: string[];
    otherDayDates: string[];
    otherDayConflicts: AutoScheduleCandidate[];
    shortfall: number;
    overage: number;
}

export interface WeekInfo {
    weekNumber: number; // 1-based index within the academic year
    startDate: Date;    // Sunday of this week
    days: Date[];       // 7 dates (Sun..Sat)
}