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
    isSubstitute?: boolean;
}

export interface DayLayoutItem {
    col: number;
    total: number;
}

export type DayLayoutMap = Map<string, DayLayoutItem>;

export interface PersonalHolidays {
    [dateStr: string]: string;
}

export interface AnnualDate {
    date: Date;
    lessonNum: number;
    isSub: boolean;
}

export interface AcademicYearData {
    appointments: Appointment[];
    personalHolidays: PersonalHolidays;
}

export interface SchedulerStore {
    version: 'v4';
    activeYear: number;
    years: Record<string, AcademicYearData>;
}

export type Language = 'en' | 'ja';

export interface AutoScheduleParams {
    existingId?: string;
    title: string;
    location: string;
    daysOfWeek: number[];
    frequency: 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly';
    dayFrequencies?: Record<number, 'Weekly' | '1st_3rd' | '2nd_4th' | 'Monthly'>;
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
        blockedByConflict: number;
        availablePreferredFree: number;
        availablePreferredTotal: number;
        availableExtraFree: number;
    };
}

export interface WeekInfo {
    weekNumber: number; // 1-based index within the academic year
    startDate: Date;    // Sunday of this week
    days: Date[];       // 7 dates (Sun..Sat)
}