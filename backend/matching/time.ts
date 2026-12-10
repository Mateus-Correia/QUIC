import type { ClockTime } from './types.ts';

/** "07:45" → 465 (minutos desde 00:00). */
export function parseClock(value: ClockTime): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) throw new RangeError(`Horário inválido: "${value}" (use HH:MM)`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) throw new RangeError(`Horário inválido: "${value}"`);
  return h * 60 + min;
}

/** 465.4 → "07:45" (arredonda ao minuto, dá a volta em 24h). */
export function formatClock(minutes: number): ClockTime {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
