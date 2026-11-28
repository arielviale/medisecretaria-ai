import type { Database } from './db.js';
import { sendWhatsAppTextMessage } from './whatsappCloud.js';
import { formatDisplayDate, getTodayDateStr } from '../src/utils/dateTime.js';

export interface ReminderRunResult {
  processed: number;
  sentIds: string[];
  skippedReason?: string;
}

/**
 * Ejecuta el chequeo idempotente de recordatorios 24h previos para turnos confirmados del día siguiente.
 */
export async function runReminder24hCheck(
  database: Database,
  todayStr = getTodayDateStr(),
  actor?: { id: string; email: string; role: 'admin' | 'doctor' | 'secretary' }
): Promise<ReminderRunResult> {
  const config = database.getConfig();
  if (!config.autoReminder24h) {
    return {
      processed: 0,
      sentIds: [],
      skippedReason: 'Recordatorio automático 24h desactivado en configuración'
    };
  }

  const dueAppointments = database.getAppointmentsDueFor24hReminder(todayStr);
  const sentIds: string[] = [];

  for (const appt of dueAppointments) {
    const reminderText =
      `📅 *Recordatorio de Turno Médico*\n\n` +
      `Hola ${appt.patientName}, te recordamos tu turno con *${config.doctorName}* para mañana *${formatDisplayDate(appt.date)}* a las *${appt.time} hs*.\n` +
      `📍 Dirección: ${config.consultoryAddress}\n\n` +
      `Si necesitás cancelar o reprogramar, respondé este mensaje. ¡Te esperamos!`;

    await sendWhatsAppTextMessage(appt.patientPhone, reminderText);

    database.addMessage({
      patientPhone: appt.patientPhone,
      patientName: appt.patientName,
      sender: 'assistant',
      text: reminderText,
      timestamp: new Date().toISOString(),
      intent: 'reminder_24h',
      metadata: { appointmentId: appt.id }
    });

    database.updateAppointment(appt.id, {
      reminder24hSentAt: new Date().toISOString()
    });

    sentIds.push(appt.id);
  }

  if (sentIds.length > 0) {
    database.addAuditLog({
      userId: actor?.id || 'system_scheduler',
      userEmail: actor?.email || 'scheduler@medisecretaria.ai',
      role: actor?.role || 'admin',
      action: 'reminder_24h.dispatch',
      resource: 'appointments',
      metadata: { count: sentIds.length, appointmentIds: sentIds }
    });
  }

  return {
    processed: sentIds.length,
    sentIds
  };
}

export function startReminderScheduler(database: Database) {
  const INTERVAL_MS = 30 * 60 * 1000;
  const timer = setInterval(() => {
    runReminder24hCheck(database).catch(err => {
      console.warn('[ReminderScheduler] Error ejecutando ciclo 24h:', err);
    });
  }, INTERVAL_MS);
  timer.unref();
  return timer;
}
