import React from 'react';
import { Language } from '../types';
import { CONSTANTS } from '../constants';

interface Props {
    selectedWeeks: number[]; // sorted unique subset of 1..5
    onChange: (nextWeeks: number[]) => void;
    lang: Language;
    compact?: boolean;
    showOverrideHint?: boolean;
}

const PRESETS: Array<{ weeks: number[]; key: 'week_preset_every' | 'week_preset_1_4' | 'week_preset_123' | 'week_preset_13' | 'week_preset_24' | 'week_preset_1' }> = [
    { weeks: [1, 2, 3, 4, 5], key: 'week_preset_every' },
    { weeks: [1, 2, 3, 4], key: 'week_preset_1_4' },
    { weeks: [1, 2, 3], key: 'week_preset_123' },
    { weeks: [1, 3], key: 'week_preset_13' },
    { weeks: [2, 4], key: 'week_preset_24' },
    { weeks: [1], key: 'week_preset_1' }
];

export const WeeksOfMonthPicker: React.FC<Props> = ({
    selectedWeeks,
    onChange,
    lang,
    compact = false,
    showOverrideHint = false
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const weekLabels = [t.week_short_1, t.week_short_2, t.week_short_3, t.week_short_4, t.week_short_5];
    const sorted = [...selectedWeeks].sort((a, b) => a - b);
    const currentKey = sorted.join(',');

    const toggleWeek = (weekNum: number) => {
        if (sorted.includes(weekNum)) {
            if (sorted.length <= 1) return; // Always keep at least 1 week selected
            onChange(sorted.filter(w => w !== weekNum));
        } else {
            onChange([...sorted, weekNum].sort((a, b) => a - b));
        }
    };

    const countLabel = sorted.length >= 5
        ? `${t.freq_weekly} (4–5 ${t.weeks_per_month_hint})`
        : `${sorted.length} ${t.weeks_per_month_hint}`;

    return (
        <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
            <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#8393A7]">{t.weeks_of_month_label}</label>
                <span className="text-[11px] font-bold text-[#0081D5] whitespace-nowrap">{countLabel}</span>
            </div>

            {/* Interactive 1st..5th week pills */}
            <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4, 5].map((wk, idx) => {
                    const active = sorted.includes(wk);
                    return (
                        <button
                            key={wk}
                            type="button"
                            onClick={() => toggleWeek(wk)}
                            aria-pressed={active}
                            className={`py-1.5 px-1 rounded-lg border text-xs font-bold transition-all ${
                                active
                                    ? wk === 5
                                        ? 'bg-teal-600 border-teal-600 text-white shadow-sm'
                                        : 'bg-[#0081D5] border-[#0081D5] text-white shadow-sm'
                                    : 'bg-white border-[#C9D3DF] text-[#53657D] hover:border-[#0081D5] hover:bg-[#0081D5]/5'
                            }`}
                        >
                            {weekLabels[idx]}
                        </button>
                    );
                })}
            </div>

            {/* Quick presets */}
            <div className="flex flex-wrap gap-1">
                {PRESETS.map(p => {
                    const key = p.weeks.join(',');
                    const isExact = currentKey === key;
                    return (
                        <button
                            key={key}
                            type="button"
                            onClick={() => onChange([...p.weeks])}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                                isExact
                                    ? 'bg-[#374355] border-[#374355] text-white'
                                    : 'bg-[#EBEFF3]/70 border-[#C9D3DF] text-[#53657D] hover:bg-[#EBEFF3] hover:text-[#374355]'
                            }`}
                        >
                            {t[p.key]}
                        </button>
                    );
                })}
            </div>

            {showOverrideHint && (
                <p className="text-[10px] text-[#8393A7]">{t.week_custom_override_hint}</p>
            )}
        </div>
    );
};
