import type { DataRepository } from './repository.js';
import { isWithin24hWindow, sendWhatsAppSmartMessage, type WhatsAppSendResult } from './whatsappCloud.js';
import { formatDisplayDate, getTodayDateStr } from '../src/utils/dateTime.js';
import { logWarn } from './observability.js';
import type { UserRole } from '../src/types/index.js';

export interface ReminderRunResult {
  processed: number;
  sentIds: string[];
  failedIds: string[];
  deadLetterIds: string[];
  skippedReason?: string;
}

const BACKOFF_MINUTES = [5, 15, 45];

export async function enqueueDue24hReminders(
  repo: DataRepository,
  clinicId: string,
  todayStr = getTodayDateStr()
): Promise<number> {
  const clinic = await repo.getClinic(clinicId);
  if (!clinic || !clinic.autoReminder24h) return 0;

  const dueAppointments = await repo.getAppointmentsDueFor24hReminder(clinicId, todayStr);
  let enqueued = 0;

  for (const appt of dueAppointments) {
    const patient = await repo.getPatientById(clinicId, appt.patientId);
    // Respetar opt-out de WhatsApp (Ley 25.326)
    if (patient?.consent && patient.consent.whatsappOptIn === false) {
      continue;
    }
    const lastInbound = await repo.getLastInboundMessageTimestamp(clinicId, appt.patientPhone);
    const usedTemplate = !isWithin24hWindow(lastInbound);
    await repo.enqueueReminderJob(clinicId, {
      appointmentId: appt.id,
      patientPhone: appt.patientPhone,
      usedTemplate
    });
    enqueued += 1;
  }

  return enqueued;
}

export async function processReminderQueue(
  repo: DataRepository,
  clinicId: string,
  actor?: { id: string; email: string; role: UserRole },
  senderOverride?: (params: {
    toPhone: string;
    text: string;
    lastInboundIso: string | null;
    templateParams: string[];
    phoneNumberId?: string;
  }) => Promise<WhatsAppSendResult>
): Promise<ReminderRunResult> {
  const clinic = await repo.getClinic(clinicId);
  if (!clinic || !clinic.autoReminder24h) {
    return {
      processed: 0,
      sentIds: [],
      failedIds: [],
      deadLetterIds: [],
      skippedReason: 'Recordatorio automático 24h desactivado en configuración'
    };
  }

  const nowIso = new Date().toISOString();
  const dueJobs = await repo.getDueReminderJobs(clinicId, nowIso);
  const sendFn = senderOverride || sendWhatsAppSmartMessage;

  const sentIds: string[] = [];
  const failedIds: string[] = [];
  const deadLetterIds: string[] = [];

  for (const job of dueJobs) {
    const appt = await repo.getAppointmentById(clinicId, job.appointmentId);
    if (!appt || appt.status !== 'confirmed' || appt.reminder24hSentAt) {
      await repo.updateReminderJob(clinicId, job.id, { status: 'sent', lastError: undefined });
      continue;
    }

    const reminderText =
      `📅 *Recordatorio de Turno Médico*\n\n` +
      `Hola ${appt.patientName}, te recordamos tu turno con *${clinic.doctorName}* para mañana *${formatDisplayDate(appt.date)}* a las *${appt.time} hs*.\n` +
      `📍 Dirección: ${clinic.consultoryAddress}\n\n` +
      `Si necesitás cancelar o reprogramar, respondé este mensaje. ¡Te esperamos!`;

    const lastInbound = await repo.getLastInboundMessageTimestamp(clinicId, appt.patientPhone);
    const delivery = await sendFn({
      toPhone: appt.patientPhone,
      text: reminderText,
      lastInboundIso: lastInbound,
      templateParams: [appt.patientName, clinic.doctorName, formatDisplayDate(appt.date), `${appt.time} hs`],
      phoneNumberId: clinic.whatsappPhoneNumberId
    });

    const nextAttempts = job.attempts + 1;

    if (delivery.sent || delivery.simulated) {
      await repo.addMessage(clinicId, {
        patientPhone: appt.patientPhone,
        patientName: appt.patientName,
        sender: 'assistant',
        text: reminderText,
        timestamp: new Date().toISOString(),
        intent: 'reminder_24h',
        externalMessageId: delivery.messageId,
        deliveryStatus: delivery.simulated ? 'simulated' : 'sent',
        metadata: {
          appointmentId: appt.id,
          usedTemplate: delivery.usedTemplate
        }
      });

      await repo.updateAppointment(clinicId, appt.id, {
        reminder24hSentAt: new Date().toISOString()
      });

      await repo.updateReminderJob(clinicId, job.id, {
        status: 'sent',
        attempts: nextAttempts,
        usedTemplate: delivery.usedTemplate,
        externalMessageId: delivery.messageId,
        lastError: undefined
      });

      sentIds.push(appt.id);
    } else {
      const exhausted = nextAttempts >= job.maxAttempts;
      const delayMins = BACKOFF_MINUTES[Math.min(nextAttempts - 1, BACKOFF_MINUTES.length - 1)];
      const nextRetryAt = new Date(Date.now() + delayMins * 60 * 1000).toISOString();

      await repo.updateReminderJob(clinicId, job.id, {
        status: exhausted ? 'dead_letter' : 'failed',
        attempts: nextAttempts,
        nextRetryAt,
        usedTemplate: delivery.usedTemplate,
        lastError: delivery.error || 'Error desconocido de envío'
      });

      if (exhausted) deadLetterIds.push(appt.id);
      else failedIds.push(appt.id);
    }
  }

  if (sentIds.length > 0 || deadLetterIds.length > 0) {
    await repo.addAuditLog(clinicId, {
      userId: actor?.id || 'system_scheduler',
      userEmail: actor?.email || 'scheduler@medisecretaria.ai',
      role: actor?.role || 'admin',
      action: 'reminder_24h.dispatch',
      resource: 'reminder_jobs',
      metadata: {
        sentCount: sentIds.length,
        failedCount: failedIds.length,
        deadLetterCount: deadLetterIds.length,
        appointmentIds: sentIds
      }
    });
  }

  return {
    processed: sentIds.length,
    sentIds,
    failedIds,
    deadLetterIds
  };
}

/**
 * Encola los turnos de mañana y procesa la cola de recordatorios 24h de manera idempotente.
 */
export async function runReminder24hCheck(
  repo: DataRepository,
  clinicId: string,
  todayStr = getTodayDateStr(),
  actor?: { id: string; email: string; role: UserRole },
  senderOverride?: (params: {
    toPhone: string;
    text: string;
    lastInboundIso: string | null;
    templateParams: string[];
    phoneNumberId?: string;
  }) => Promise<WhatsAppSendResult>
): Promise<ReminderRunResult> {
  const clinic = await repo.getClinic(clinicId);
  if (!clinic || !clinic.autoReminder24h) {
    return {
      processed: 0,
      sentIds: [],
      failedIds: [],
      deadLetterIds: [],
      skippedReason: 'Recordatorio automático 24h desactivado en configuración'
    };
  }

  await enqueueDue24hReminders(repo, clinicId, todayStr);
  return processReminderQueue(repo, clinicId, actor, senderOverride);
}

export function startReminderScheduler(repo: DataRepository) {
  const INTERVAL_MS = 30 * 60 * 1000;
  const timer = setInterval(() => {
    (async () => {
      const clinicId = await repo.getDefaultClinicId();
      await runReminder24hCheck(repo, clinicId);
    })().catch(err => {
      logWarn('reminder_scheduler_error', {
        error: err instanceof Error ? err.message : String(err)
      });
    });
  }, INTERVAL_MS);
  timer.unref();
  return timer;
}
