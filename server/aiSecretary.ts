import type { DataRepository } from './repository.js';
import { getAvailableSlotsForDate, getNextAvailableDays, hasAppointmentConflict } from './availability.js';
import { generateSecretaryFaqWithLLM } from './llmService.js';
import { DoctorConfig, TriageSummary, WhatsAppMessage } from '../src/types/index.js';
import { addDaysToDateStr, formatDisplayDate, getTodayDateStr } from '../src/utils/dateTime.js';

interface GeneratedReply {
  text: string;
  intent: string;
  metadata?: {
    offeredDate?: string;
    appointmentId?: string;
  };
}

/**
 * Motor multi-tenant de la Secretaria Virtual de WhatsApp.
 */
export class AISecretaryEngine {
  constructor(private repo: DataRepository) {}

  public async processPatientMessage(
    clinicId: string,
    patientPhone: string,
    patientName: string,
    text: string,
    externalMessageId?: string
  ): Promise<WhatsAppMessage | null> {
    if (externalMessageId) {
      const alreadyProcessed = await this.repo.hasProcessedWebhookMessage(clinicId, externalMessageId);
      if (alreadyProcessed) {
        return null;
      }
      await this.repo.markWebhookMessageProcessed(clinicId, externalMessageId);
    }

    await this.repo.addMessage(clinicId, {
      patientPhone,
      patientName: patientName || 'Paciente',
      sender: 'patient',
      text,
      timestamp: new Date().toISOString(),
      externalMessageId
    });

    const clinic = await this.repo.getClinic(clinicId);
    if (!clinic || !clinic.whatsappBotActive) {
      return null;
    }

    const chatHistory = await this.repo.getMessages(clinicId, patientPhone);
    const reply = await this.generateAIResponse(clinicId, patientPhone, patientName, text, chatHistory, clinic);

    const assistantMsg = await this.repo.addMessage(clinicId, {
      patientPhone,
      patientName: patientName || 'Paciente',
      sender: 'assistant',
      text: reply.text,
      timestamp: new Date().toISOString(),
      intent: reply.intent,
      deliveryStatus: 'queued',
      metadata: reply.metadata
    });

    return assistantMsg;
  }

  private getToneGreeting(name: string, config: DoctorConfig): string {
    const cleanName = name && !name.toLowerCase().includes('paciente whatsapp') ? ` ${name}` : '';
    if (config.aiTone === 'formal') {
      return `Estimado/a${cleanName}, le saluda la Secretaría del *${config.doctorName}*.`;
    }
    if (config.aiTone === 'conciso') {
      return `Hola${cleanName}. Secretaría *${config.doctorName}*.`;
    }
    return `¡Hola${cleanName}! 👋 Soy la Secretaria Virtual del *${config.doctorName}* (${config.specialty}).`;
  }

  private async getTargetDateAndSlots(
    clinicId: string,
    incomingTextLower: string,
    history: WhatsAppMessage[],
    config: DoctorConfig
  ): Promise<{
    targetDate: string;
    dateLabel: string;
    slots: string[];
  }> {
    const todayStr = getTodayDateStr();
    const tomorrowStr = addDaysToDateStr(todayStr, 1);
    const appointments = await this.repo.getAppointments(clinicId);

    if (incomingTextLower.includes('mañana') || incomingTextLower.includes('manana')) {
      const tomorrowAvail = getAvailableSlotsForDate(tomorrowStr, config, appointments);
      if (tomorrowAvail.isWorkDay && tomorrowAvail.slots.length > 0) {
        return {
          targetDate: tomorrowStr,
          dateLabel: `mañana (${formatDisplayDate(tomorrowStr)})`,
          slots: tomorrowAvail.slots
        };
      }
    }

    const lastOffered = [...history]
      .reverse()
      .find(m => m.sender === 'assistant' && m.metadata?.offeredDate);
    if (lastOffered?.metadata?.offeredDate && !incomingTextLower.includes('hoy')) {
      const offeredDate = lastOffered.metadata.offeredDate;
      const offeredAvail = getAvailableSlotsForDate(offeredDate, config, appointments, {
        excludePastIfToday: offeredDate === todayStr
      });
      if (offeredAvail.isWorkDay && offeredAvail.slots.length > 0) {
        return {
          targetDate: offeredDate,
          dateLabel: offeredDate === todayStr ? 'hoy' : `el ${formatDisplayDate(offeredDate)}`,
          slots: offeredAvail.slots
        };
      }
    }

    const todayAvail = getAvailableSlotsForDate(todayStr, config, appointments, {
      excludePastIfToday: true
    });
    if (todayAvail.isWorkDay && todayAvail.slots.length > 0) {
      return {
        targetDate: todayStr,
        dateLabel: 'hoy',
        slots: todayAvail.slots
      };
    }

    const nextDays = getNextAvailableDays(config, appointments, 14, tomorrowStr);
    if (nextDays.length > 0) {
      const next = nextDays[0];
      const label = next.date === tomorrowStr
        ? `mañana (${formatDisplayDate(next.date)})`
        : `el ${formatDisplayDate(next.date)}`;
      return {
        targetDate: next.date,
        dateLabel: label,
        slots: next.slots
      };
    }

    return {
      targetDate: todayStr,
      dateLabel: 'hoy',
      slots: []
    };
  }

  private async generateAIResponse(
    clinicId: string,
    phone: string,
    name: string,
    incomingText: string,
    history: WhatsAppMessage[],
    config: DoctorConfig
  ): Promise<GeneratedReply> {
    const textLower = incomingText.toLowerCase();
    const existingPatient = await this.repo.getPatientByPhone(clinicId, phone);
    const allAppts = await this.repo.getAppointments(clinicId);
    const patientAppointments = existingPatient
      ? allAppts.filter(a => a.patientId === existingPatient.id && a.status === 'confirmed')
      : [];

    // CASO 1: Cancelación
    if (
      textLower.includes('cancelar') ||
      textLower.includes('canceló') ||
      textLower.includes('cancelo') ||
      textLower.includes('bajar el turno')
    ) {
      if (patientAppointments.length > 0) {
        const apptToCancel = patientAppointments[0];
        await this.repo.updateAppointment(clinicId, apptToCancel.id, { status: 'cancelled' });
        return {
          intent: 'cancel_booking',
          text: `Entendido ${name || ''}. He cancelado tu turno registrado para el día ${formatDisplayDate(apptToCancel.date)} a las *${apptToCancel.time} hs*.\n\nSi necesitás agendar una nueva fecha en el futuro, escribime sin problema. ¡Que tengas un excelente día! 👋`
        };
      }
      return {
        intent: 'cancel_booking',
        text: `Hola ${name || ''}. No encontré turnos activos confirmados a tu nombre. ¿Te gustaría agendar una nueva consulta con el *${config.doctorName}*?`
      };
    }

    // CASO 2: Preguntas frecuentes
    if (
      textLower.includes('dónde') ||
      textLower.includes('donde') ||
      textLower.includes('dirección') ||
      textLower.includes('direccion') ||
      textLower.includes('ubicacion') ||
      textLower.includes('ubicación')
    ) {
      const llmReply = await generateSecretaryFaqWithLLM(incomingText, config);
      return {
        intent: 'faq_location',
        text:
          llmReply ||
          `📍 El consultorio del *${config.doctorName}* queda en: *${config.consultoryAddress}*.\n\nPara consultas telefónicas podés comunicarte al ${config.consultoryPhone}. ¿Querés que te ayude a agendar un turno?`
      };
    }

    if (
      textLower.includes('obra social') ||
      textLower.includes('prepaga') ||
      textLower.includes('cobertura') ||
      textLower.includes('osde') ||
      textLower.includes('swiss')
    ) {
      const insurancesList = config.acceptedInsurances.join(', ');
      const llmReply = await generateSecretaryFaqWithLLM(incomingText, config);
      return {
        intent: 'faq_insurance',
        text:
          llmReply ||
          `🩺 El *${config.doctorName}* trabaja con las siguientes obras sociales y prepagas:\n*${insurancesList}*.\n\nSi tu obra social no figura en la lista, atendemos en forma Particular (Valor consulta: $${config.consultationFee.toLocaleString('es-AR')}). ¿Te gustaría agendar un turno?`
      };
    }

    if (
      textLower.includes('precio') ||
      textLower.includes('arancel') ||
      textLower.includes('cuanto sale') ||
      textLower.includes('cuánto sale') ||
      textLower.includes('cuánto cuesta') ||
      textLower.includes('cuanto cuesta')
    ) {
      const llmReply = await generateSecretaryFaqWithLLM(incomingText, config);
      return {
        intent: 'faq_price',
        text:
          llmReply ||
          `El valor de la consulta médica particular con el *${config.doctorName}* es de *$${config.consultationFee.toLocaleString('es-AR')}* (aceptamos efectivo, transferencia y débito).\n\nTambién atendemos por Obra Social/Prepaga (${config.acceptedInsurances.filter(i => i !== 'Particular').join(', ')}). ¿Querés reservar un turno?`
      };
    }

    const lastAssistantMsg = [...history].reverse().find(m => m.sender === 'assistant');
    const offeredSlots =
      lastAssistantMsg?.intent === 'offer_slots' ||
      Boolean(lastAssistantMsg?.text.includes('disponibles') || lastAssistantMsg?.text.includes('horarios') || lastAssistantMsg?.text.includes('cómodo'));

    const { targetDate, dateLabel, slots: availableSlots } = await this.getTargetDateAndSlots(
      clinicId,
      textLower,
      history,
      config
    );
    const requestedTime = this.extractRequestedTime(incomingText);

    // CASO 3: Selección de horario
    if (requestedTime && offeredSlots) {
      if (availableSlots.length === 0) {
        return {
          intent: 'no_availability',
          text: `En este momento no quedan turnos disponibles para los próximos días. Por favor comunicate al ${config.consultoryPhone} para coordinar un sobreturno.`
        };
      }

      const displaySlots = availableSlots.slice(0, 8);
      if (!requestedTime.isValidFormat) {
        return {
          intent: 'offer_slots',
          metadata: { offeredDate: targetDate },
          text: `⚠️ El horario *"${requestedTime.timeStr}"* no es una hora válida de consulta.\n\nPor favor, elegí uno de los horarios disponibles para ${dateLabel}:\n${displaySlots.map(s => `• *${s} hs*`).join('\n')}`
        };
      }

      const requestedHour = requestedTime.timeStr.slice(0, 2);
      const matchedSlot = availableSlots.find(
        slot => slot === requestedTime.timeStr || (requestedTime.hourOnly && slot.startsWith(`${requestedHour}:`))
      );

      if (!matchedSlot) {
        return {
          intent: 'offer_slots',
          metadata: { offeredDate: targetDate },
          text: `⚠️ El horario de las *${requestedTime.timeStr} hs* no se encuentra disponible para ${dateLabel}.\n\nLos horarios disponibles son:\n${displaySlots.map(s => `• *${s} hs*`).join('\n')}\n\n¿Qué horario de la lista te queda mejor?`
        };
      }

      const currentAppts = await this.repo.getAppointments(clinicId);
      if (hasAppointmentConflict(targetDate, matchedSlot, currentAppts)) {
        return {
          intent: 'offer_slots',
          metadata: { offeredDate: targetDate },
          text: `⚠️ Ese horario acaba de ser reservado. Te comparto los horarios aún disponibles para ${dateLabel}:\n${displaySlots.filter(s => s !== matchedSlot).map(s => `• *${s} hs*`).join('\n')}`
        };
      }

      const patient = await this.repo.findOrCreatePatient(clinicId, {
        name: name || 'Paciente WhatsApp',
        phone,
        dni: 'En trámite',
        insuranceProvider: 'Particular'
      });

      const newAppt = await this.repo.createAppointment(clinicId, {
        patientId: patient.id,
        patientName: patient.name,
        patientPhone: patient.phone,
        patientDni: patient.dni,
        insuranceProvider: patient.insuranceProvider,
        date: targetDate,
        time: matchedSlot,
        status: 'pending_triage',
        reasonForVisit: 'Consulta médica general',
        triageSummary: {
          symptoms: 'Pendiente de triaje en conversación',
          duration: 'Reciente',
          urgencyLevel: 'baja'
        }
      });

      return {
        intent: 'request_triage',
        metadata: { appointmentId: newAppt.id, offeredDate: targetDate },
        text: `¡Excelente! Te reservé provisoriamente el turno para ${dateLabel} a las *${matchedSlot} hs*.\n\nPara dejar tu ficha lista para el *${config.doctorName}*, ¿podrías indicarme en un solo mensaje:\n1. Tu *DNI*\n2. Tu *Obra Social/Prepaga* (o Particular)\n3. Breve motivo de consulta o síntoma (ej: fiebre, dolor, chequeo)?`
      };
    }

    // CASO 4: Respuesta de triaje
    const awaitingTriage = lastAssistantMsg?.intent === 'request_triage';
    const looksLikeTriage = Boolean(
      incomingText.match(/\d{7,8}/) ||
        textLower.includes('dolor') ||
        textLower.includes('fiebre') ||
        textLower.includes('receta') ||
        textLower.includes('control') ||
        textLower.includes('chequeo') ||
        textLower.includes('tos') ||
        textLower.includes('síntoma') ||
        textLower.includes('sintoma')
    );

    if (awaitingTriage || looksLikeTriage) {
      const dniMatch = incomingText.match(/\d{2}\.?\d{3}\.?\d{3}/) || incomingText.match(/\d{7,8}/);
      const dniVal = dniMatch ? dniMatch[0] : null;

      const patient = await this.repo.getPatientByPhone(clinicId, phone);
      if (patient) {
        if (dniVal) {
          await this.repo.updatePatient(clinicId, patient.id, { dni: dniVal });
        }

        const mentionedInsurance = config.acceptedInsurances.find(ins => textLower.includes(ins.toLowerCase()));
        const resolvedInsurance = mentionedInsurance
          ? mentionedInsurance
          : textLower.includes('particular')
          ? 'Particular'
          : patient.insuranceProvider || 'Particular';

        if (mentionedInsurance || textLower.includes('particular')) {
          await this.repo.updatePatient(clinicId, patient.id, { insuranceProvider: resolvedInsurance });
        }

        const pendingOrConfirmed = (await this.repo.getAppointments(clinicId)).filter(
          a => a.patientId === patient.id && (a.status === 'pending_triage' || a.status === 'confirmed')
        );

        if (pendingOrConfirmed.length > 0) {
          const targetAppt = pendingOrConfirmed[pendingOrConfirmed.length - 1];

          let urgency: 'baja' | 'media' | 'alta' = 'baja';
          if (
            textLower.includes('fiebre alta') ||
            textLower.includes('intenso') ||
            textLower.includes('dificultad para respirar') ||
            textLower.includes('falta de aire') ||
            textLower.includes('dolor de pecho') ||
            textLower.includes('dolor en el pecho') ||
            textLower.includes('pecho') ||
            textLower.includes('desmayo')
          ) {
            urgency = 'alta';
          } else if (textLower.includes('fiebre') || textLower.includes('días') || textLower.includes('dias') || textLower.includes('fuerte')) {
            urgency = 'media';
          }

          const triage: TriageSummary = {
            symptoms: incomingText,
            duration: textLower.includes('día') || textLower.includes('dia') ? 'Varios días' : 'Reciente',
            urgencyLevel: urgency,
            notes: 'Triaje capturado automáticamente por Secretaria IA WhatsApp'
          };

          await this.repo.updateAppointment(clinicId, targetAppt.id, {
            status: 'confirmed',
            reasonForVisit: incomingText.length > 60 ? `${incomingText.substring(0, 60)}...` : incomingText,
            triageSummary: triage,
            insuranceProvider: resolvedInsurance,
            patientDni: dniVal || patient.dni
          });

          const emergencyAlert =
            urgency === 'alta'
              ? '🚨 *AVISO IMPORTANTE:* Por los síntomas que describís, si presentás dolor torácico, dificultad respiratoria o empeoramiento agudo, *acudí a una guardia de urgencias de inmediato o llamá al 107* sin esperar al turno.\n\n'
              : '';

          return {
            intent: 'confirm_booking',
            metadata: { appointmentId: targetAppt.id },
            text: `${emergencyAlert}¡Ficha completada con éxito! ✅\n\nTu turno quedó confirmado:\n📅 *${formatDisplayDate(targetAppt.date)}*\n⏰ *${targetAppt.time} hs*\n👨‍⚕️ *${config.doctorName}*\n📍 *${config.consultoryAddress}*\n\nEl Dr. ya dispone de tu triaje previo en su pantalla. Te solicitamos concurrir 5 minutos antes. ¡Muchas gracias!`
          };
        }
      }
    }

    // CASO 5: Saludo inicial / consulta de disponibilidad
    if (availableSlots.length === 0) {
      return {
        intent: 'no_availability',
        text: `${this.getToneGreeting(name, config)}\n\nEn este momento no tengo turnos libres en los próximos días. Podés comunicarte al ${config.consultoryPhone} para consultar por sobreturnos.`
      };
    }

    const displaySlots = availableSlots.slice(0, 8);
    return {
      intent: 'offer_slots',
      metadata: { offeredDate: targetDate },
      text: `${this.getToneGreeting(name, config)}\n\nCon gusto te ayudo a agendar tu consulta.\n\nHorarios disponibles para *${dateLabel}*:\n${displaySlots.map(s => `• *${s} hs*`).join('\n')}\n\n¿Qué horario te queda más cómodo? (También podés preguntarme por obras sociales, dirección o valores).`
    };
  }

  public extractRequestedTime(text: string): { timeStr: string; isValidFormat: boolean; hourOnly?: boolean } | null {
    const textLower = text.toLowerCase();
    const textWithoutDni = textLower.replace(/\b\d{2}\.?\d{3}\.?\d{3}\b/g, ' ').replace(/\b\d{7,8}\b/g, ' ');

    const halfMatch = textWithoutDni.match(/\b(\d{1,2})\s*y\s*(media|30)\b/);
    if (halfMatch) {
      let hour = parseInt(halfMatch[1], 10);
      if (textWithoutDni.includes('tarde') && hour >= 1 && hour <= 7) hour += 12;
      if (hour >= 0 && hour < 24) {
        return { timeStr: `${String(hour).padStart(2, '0')}:30`, isValidFormat: true };
      }
    }

    const quarterMatch = textWithoutDni.match(/\b(\d{1,2})\s*y\s*(cuarto|15)\b/);
    if (quarterMatch) {
      let hour = parseInt(quarterMatch[1], 10);
      if (textWithoutDni.includes('tarde') && hour >= 1 && hour <= 7) hour += 12;
      if (hour >= 0 && hour < 24) {
        return { timeStr: `${String(hour).padStart(2, '0')}:15`, isValidFormat: true };
      }
    }

    const afternoonMatch = textWithoutDni.match(/\b([1-7])\s*(?:de la tarde|pm)\b/);
    if (afternoonMatch) {
      const hour = parseInt(afternoonMatch[1], 10) + 12;
      return { timeStr: `${String(hour).padStart(2, '0')}:00`, isValidFormat: true, hourOnly: true };
    }

    const hhmmMatch = textWithoutDni.match(/\b(\d{1,2})[:.](\d{2})\b/);
    if (hhmmMatch) {
      const hours = parseInt(hhmmMatch[1], 10);
      const minutes = parseInt(hhmmMatch[2], 10);
      if (hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60) {
        return {
          timeStr: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
          isValidFormat: true
        };
      }
      return { timeStr: hhmmMatch[0], isValidFormat: false };
    }

    const hourOnlyMatch =
      textWithoutDni.match(/\b(\d{1,2})\s*(hs|hrs|horas)\b/i) ||
      (textWithoutDni.trim().match(/^\d{1,2}$/) ? [textWithoutDni.trim(), textWithoutDni.trim()] : null);

    if (hourOnlyMatch) {
      const hours = parseInt(hourOnlyMatch[1], 10);
      if (hours >= 0 && hours < 24) {
        return {
          timeStr: `${String(hours).padStart(2, '0')}:00`,
          isValidFormat: true,
          hourOnly: true
        };
      }
      return { timeStr: hourOnlyMatch[0], isValidFormat: false };
    }

    return null;
  }
}
