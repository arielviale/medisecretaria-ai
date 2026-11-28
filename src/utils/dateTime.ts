export const DEFAULT_TIMEZONE = 'America/Argentina/Buenos_Aires';

/**
 * Devuelve la fecha actual (o de baseDate) en formato YYYY-MM-DD para la zona horaria indicada.
 */
export function getTodayDateStr(timeZone = DEFAULT_TIMEZONE, baseDate = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(baseDate);

  const year = parts.find(p => p.type === 'year')?.value ?? '1970';
  const month = parts.find(p => p.type === 'month')?.value ?? '01';
  const day = parts.find(p => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Devuelve la hora actual (o de baseDate) en formato HH:mm para la zona horaria indicada.
 */
export function getCurrentTimeStr(timeZone = DEFAULT_TIMEZONE, baseDate = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(baseDate);

  let hour = parts.find(p => p.type === 'hour')?.value ?? '00';
  const minute = parts.find(p => p.type === 'minute')?.value ?? '00';
  if (hour === '24') hour = '00';
  return `${hour}:${minute}`;
}

/**
 * Suma o resta días calendario sobre una fecha YYYY-MM-DD sin desvío por zona horaria.
 */
export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Devuelve el día de la semana (0 = Domingo .. 6 = Sábado) para una fecha YYYY-MM-DD.
 */
export function getDayOfWeekFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Formatea YYYY-MM-DD a DD/MM/YYYY.
 */
export function formatDisplayDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  return `${d}/${m}/${y}`;
}

/**
 * Formatea una matrícula médica sin duplicar el prefijo MN/MP.
 */
export function formatLicenseNumber(license: string): string {
  const trimmed = (license || '').trim();
  if (!trimmed) return '';
  if (/^m\.?\s*[np]?\.?/i.test(trimmed)) {
    return trimmed;
  }
  return `MN ${trimmed}`;
}

/**
 * Extrae únicamente los dígitos de un número telefónico.
 */
export function phoneDigits(phone: string): string {
  return (phone || '').replace(/\D/g, '');
}

/**
 * Normaliza un número telefónico con prefijo +.
 */
export function normalizePhone(phone: string): string {
  const digits = phoneDigits(phone);
  if (!digits) return '';
  return `+${digits}`;
}

/**
 * Compara dos teléfonos tolerando prefijos internacionales o formato local sin colisionar números cortos.
 */
export function phonesMatch(a: string, b: string): boolean {
  const digitsA = phoneDigits(a);
  const digitsB = phoneDigits(b);
  if (digitsA.length < 7 || digitsB.length < 7) {
    return false;
  }
  if (digitsA === digitsB) {
    return true;
  }
  if (digitsA.length >= 10 && digitsB.length >= 10) {
    return digitsA.slice(-10) === digitsB.slice(-10);
  }
  return false;
}
