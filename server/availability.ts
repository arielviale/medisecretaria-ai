import { Appointment, DoctorConfig } from '../src/types/index.js';
import {
  addDaysToDateStr,
  getCurrentTimeStr,
  getDayOfWeekFromDateStr,
  getTodayDateStr
} from '../src/utils/dateTime.js';

function parseTimeToMinutes(timeStr: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec((timeStr || '').trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function formatMinutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Genera todos los horarios posibles entre startTime y endTime usando intervalMinutes.
 */
export function generateTimeSlots(startTime: string, endTime: string, intervalMinutes: number): string[] {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  const step = Number(intervalMinutes);

  if (start === null || end === null || !Number.isFinite(step) || step < 10 || step > 120 || start >= end) {
    return [];
  }

  const slots: string[] = [];
  for (let current = start; current + step <= end; current += step) {
    slots.push(formatMinutesToTime(current));
  }
  return slots;
}

/**
 * Determina si ya existe un turno activo en la fecha y horario indicados.
 */
export function hasAppointmentConflict(
  dateStr: string,
  time: string,
  appointments: Appointment[],
  excludeAppointmentId?: string
): boolean {
  return appointments.some(appt =>
    appt.id !== excludeAppointmentId &&
    appt.date === dateStr &&
    appt.time === time &&
    appt.status !== 'cancelled' &&
    appt.status !== 'no_show'
  );
}

/**
 * Devuelve los horarios disponibles reales para una fecha según configuración y turnos existentes.
 * Nunca devuelve horarios ocupados como fallback.
 */
export function getAvailableSlotsForDate(
  dateStr: string,
  config: DoctorConfig,
  appointments: Appointment[],
  options?: {
    excludePastIfToday?: boolean;
    excludeAppointmentId?: string;
    nowTimeStr?: string;
    todayStr?: string;
  }
): { isWorkDay: boolean; slots: string[] } {
  const dayOfWeek = getDayOfWeekFromDateStr(dateStr);
  const isWorkDay = config.workDays.includes(dayOfWeek);

  if (!isWorkDay) {
    return { isWorkDay: false, slots: [] };
  }

  const allSlots = generateTimeSlots(config.startTime, config.endTime, config.intervalMinutes);
  const todayStr = options?.todayStr ?? getTodayDateStr();
  const currentTime = options?.nowTimeStr ?? getCurrentTimeStr();
  const filterPast = Boolean(options?.excludePastIfToday && dateStr === todayStr);

  const freeSlots = allSlots.filter(slot => {
    if (filterPast && slot <= currentTime) {
      return false;
    }
    return !hasAppointmentConflict(dateStr, slot, appointments, options?.excludeAppointmentId);
  });

  return { isWorkDay: true, slots: freeSlots };
}

/**
 * Busca los próximos días con al menos un horario disponible.
 */
export function getNextAvailableDays(
  config: DoctorConfig,
  appointments: Appointment[],
  daysAhead = 7,
  startDateStr = getTodayDateStr(),
  options?: { excludePastIfToday?: boolean; nowTimeStr?: string }
): Array<{ date: string; slots: string[] }> {
  const results: Array<{ date: string; slots: string[] }> = [];

  for (let offset = 0; offset <= daysAhead; offset++) {
    const candidateDate = addDaysToDateStr(startDateStr, offset);
    const { isWorkDay, slots } = getAvailableSlotsForDate(candidateDate, config, appointments, {
      excludePastIfToday: options?.excludePastIfToday,
      nowTimeStr: options?.nowTimeStr,
      todayStr: startDateStr
    });

    if (isWorkDay && slots.length > 0) {
      results.push({ date: candidateDate, slots });
    }
  }

  return results;
}
