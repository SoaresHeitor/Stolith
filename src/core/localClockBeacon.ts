/**
 * STOLITH-V5-004: Zero-server Europe/Paris Circadian Clock Evaluator.
 * Enforces the 21:30–05:30 Europe/Paris Citadel Blackout window purely client-side.
 */
export type CircadianState = 'FORGE_ACTIVE' | 'CITADEL_BLACKOUT';

export interface LocalClockBeacon {
  time24: string;
  timezone: 'Europe/Paris';
  state: CircadianState;
  label: string;
  isBlackout: boolean;
  minutesSinceMidnight: number;
}

const BLACKOUT_START_MIN = 21 * 60 + 30; // 21:30
const BLACKOUT_END_MIN = 5 * 60 + 30;    // 05:30

export function evaluateParisCircadian(now: Date = new Date()): LocalClockBeacon {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const time24 = `${hh}:${mm}`;
  const minutesSinceMidnight = hour * 60 + minute;

  const isBlackout =
    minutesSinceMidnight >= BLACKOUT_START_MIN || minutesSinceMidnight < BLACKOUT_END_MIN;

  const state: CircadianState = isBlackout ? 'CITADEL_BLACKOUT' : 'FORGE_ACTIVE';
  const label = isBlackout ? `PAR ${time24} · BLACKOUT` : `PAR ${time24} · ACTIVE`;

  return {
    time24,
    timezone: 'Europe/Paris',
    state,
    label,
    isBlackout,
    minutesSinceMidnight,
  };
}
