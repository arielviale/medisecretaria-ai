import { db } from './db.js';
import { WhatsAppMessage, Appointment, Patient, TriageSummary } from '../src/types/index.js';

/**
 * Motor de Inteligencia Artificial para la Secretaria Virtual de WhatsApp
 */
export class AISecretaryEngine {
  
  /**
   * Procesa un mensaje entrante de un paciente y genera la respuesta automática de la Secretaria IA
   */
  public async processPatientMessage(patientPhone: string, patientName: string, text: string): Promise<WhatsAppMessage> {
    // 1. Guardar mensaje entrante del paciente
    const patientMsg = db.addMessage({
      patientPhone,
      patientName: patientName || "Paciente",
      sender: "patient",
      text,
      timestamp: new Date().toISOString()
    });

    // 2. Obtener historial del paciente
    const chatHistory = db.getMessages(patientPhone);
    const doctorConfig = db.getConfig();
    
    // 3. Evaluar la intención del mensaje mediante el motor conversacional
    const aiResponseText = await this.generateAIResponse(patientPhone, patientName, text, chatHistory);

    // 4. Guardar y retornar la respuesta de la Secretaria IA
    const assistantMsg = db.addMessage({
      patientPhone,
      patientName: patientName || "Paciente",
      sender: "assistant",
      text: aiResponseText,
      timestamp: new Date().toISOString()
    });

    return assistantMsg;
  }

  /**
   * Generación de respuesta con razonamiento inteligente y gestión de estado
   */
  private async generateAIResponse(
    phone: string, 
    name: string, 
    incomingText: string, 
    history: WhatsAppMessage[]
  ): Promise<string> {
    const config = db.getConfig();
    const textLower = incomingText.toLowerCase();
    const availableSlots = this.getAvailableSlotsForToday();

    // Obtener turnos existentes del paciente si los hay
    const existingPatient = db.getPatientByPhone(phone);
    const patientAppointments = existingPatient 
      ? db.getAppointments().filter(a => a.patientId === existingPatient.id && a.status === 'confirmed')
      : [];

    // CASO 1: Cancelación o Cambio de Turno
    if (textLower.includes('cancelar') || textLower.includes('canceló') || textLower.includes('bajar el turno')) {
      if (patientAppointments.length > 0) {
        const apptToCancel = patientAppointments[0];
        db.updateAppointment(apptToCancel.id, { status: 'cancelled' });
        return `Entendido ${name || ''}. He cancelado tu turno registrado para el día ${apptToCancel.date} a las ${apptToCancel.time} hs.\n\nSi necesitas agendar una nueva fecha en el futuro, no dudes en escribirme. ¡Que tengas un excelente día! 👋`;
      } else {
        return `Hola ${name || ''}. No encontré turnos activos confirmados a tu nombre. ¿Te gustaría agendar una nueva consulta con el ${config.doctorName}?`;
      }
    }

    // CASO 2: Preguntas Frecuentes (Ubicación, Obra Social, Precio, Horarios)
    if (textLower.includes('dónde') || textLower.includes('donde') || textLower.includes('dirección') || textLower.includes('direccion') || textLower.includes('ubicacion')) {
      return `📍 El consultorio del ${config.doctorName} queda en: *${config.consultoryAddress}*.\n\nPara consultas telefónicas podés llamar al ${config.consultoryPhone}. ¿Querés que te ayude a agendar un turno?`;
    }

    if (textLower.includes('obra social') || textLower.includes('prepaga') || textLower.includes('cobertura') || textLower.includes('osde') || textLower.includes('swiss')) {
      const insurancesList = config.acceptedInsurances.join(', ');
      return `🩺 El ${config.doctorName} trabaja con las siguientes obras sociales y prepagas:\n*${insurancesList}*.\n\nSi tu obra social no figura en la lista, atendemos en forma Particular (Valor consulta: $${config.consultationFee.toLocaleString('es-AR')}). ¿Te gustaría agendar un turno?`;
    }

    if (textLower.includes('precio') || textLower.includes('arancel') || textLower.includes('cuanto sale') || textLower.includes('cuánto cuesta')) {
      return `El valor de la consulta médica particular con el ${config.doctorName} es de *$${config.consultationFee.toLocaleString('es-AR')}* (aceptamos efectivo, transferencia y débito).\n\nTambién atendemos por Obra Social/Prepaga (OSDE, Swiss Medical, Galeno, etc.). ¿Querés reservar un turno?`;
    }

    // CASO 3: Selección de Horario o Respuesta de Confirmación
    const lastAssistantMsg = [...history].reverse().find(m => m.sender === 'assistant');
    const offeredSlots = lastAssistantMsg?.text.includes('disponibles') || lastAssistantMsg?.text.includes('horarios') || lastAssistantMsg?.text.includes('cómodo');

    const requestedTime = this.extractRequestedTime(incomingText);

    if (requestedTime && offeredSlots) {
      if (!requestedTime.isValidFormat) {
        return `⚠️ El horario *"${requestedTime.timeStr}"* no es una hora válida de consulta.\n\nPor favor, elegí uno de los horarios disponibles para la jornada de hoy:\n${availableSlots.map(s => `• *${s} hs*`).join('\n')}`;
      }

      // Buscar si coincide exactamente con un horario libre
      const matchedSlot = availableSlots.find(slot => 
        slot === requestedTime.timeStr || 
        (requestedTime.timeStr.length === 2 && slot.startsWith(requestedTime.timeStr))
      );

      if (!matchedSlot) {
        return `⚠️ El horario de las *${requestedTime.timeStr} hs* no se encuentra disponible hoy.\n\nLos horarios disponibles son:\n${availableSlots.map(s => `• *${s} hs*`).join('\n')}\n\n¿Qué horario de la lista te queda mejor?`;
      }

      const timeToBook = matchedSlot;
      
      // Buscar o crear paciente
      let patient = db.getPatientByPhone(phone);
      if (!patient) {
        patient = db.createPatient({
          name: name || "Paciente WhatsApp",
          phone: phone,
          dni: "En trámite",
          insuranceProvider: "Particular",
          insuranceNumber: "-"
        });
      }

      // Crear el turno preliminar
      const todayStr = new Date().toISOString().split('T')[0];
      const newAppt = db.createAppointment({
        patientId: patient.id,
        patientName: patient.name,
        patientPhone: phone,
        date: todayStr,
        time: timeToBook,
        status: "confirmed",
        reasonForVisit: "Consulta médica general",
        triageSummary: {
          symptoms: "Pendiente de triaje en conversación",
          duration: "Reciente",
          urgencyLevel: "baja"
        }
      });

      return `¡Excelente! Te he reservado provisoriamente el turno para hoy a las *${timeToBook} hs*.\n\nPara dejar tu ficha lista para el ${config.doctorName}, ¿podrías indicarme en un solo mensaje:\n1. Tu *DNI*\n2. Tu *Obra Social/Prepaga* (o Particular)\n3. Breve motivo de consulta o síntoma (ej: fiebre, dolor, chequeo)?`;
    }

    // CASO 4: Respuesta de Triaje (Paciente envía DNI / Síntomas)
    if (incomingText.match(/\d{7,8}/) || textLower.includes('dolor') || textLower.includes('fiebre') || textLower.includes('receta') || textLower.includes('control') || textLower.includes('chequeo') || textLower.includes('tos') || textLower.includes('síntoma')) {
      // Extraer DNI si existe
      const dniMatch = incomingText.match(/\d{2}\.?\d{3}\.?\d{3}/) || incomingText.match(/\d{7,8}/);
      const dniVal = dniMatch ? dniMatch[0] : null;

      // Buscar el turno confirmado más reciente para este paciente
      let patient = db.getPatientByPhone(phone);
      if (patient) {
        if (dniVal) {
          db.updatePatient(patient.id, { dni: dniVal });
        }

        // Buscar obra social en la frase
        const matchedInsurance = config.acceptedInsurances.find(ins => textLower.includes(ins.toLowerCase())) || "Particular";
        db.updatePatient(patient.id, { insuranceProvider: matchedInsurance });

        const appts = db.getAppointments().filter(a => a.patientId === patient.id && a.status === 'confirmed');
        if (appts.length > 0) {
          const latestAppt = appts[appts.length - 1];

          // Determinar severidad y triaje
          let urgency: 'baja' | 'media' | 'alta' = 'baja';
          if (textLower.includes('fiebre alta') || textLower.includes('intenso') || textLower.includes('dificultad para respirar') || textLower.includes('pecho')) {
            urgency = 'alta';
          } else if (textLower.includes('fiebre') || textLower.includes('días') || textLower.includes('fuerte')) {
            urgency = 'media';
          }

          const triage: TriageSummary = {
            symptoms: incomingText,
            duration: textLower.includes('días') ? "Varios días" : "Reciente",
            urgencyLevel: urgency,
            notes: "Triaje capturado automáticamente por Secretaria IA WhatsApp"
          };

          db.updateAppointment(latestAppt.id, {
            reasonForVisit: incomingText.length > 60 ? incomingText.substring(0, 60) + '...' : incomingText,
            triageSummary: triage,
            insuranceProvider: matchedInsurance,
            patientDni: dniVal || patient.dni
          });

          return `¡Ficha completada con éxito! ✅\n\nTu turno quedó totalmente confirmado:\n📅 *Hoy*\n⏰ *${latestAppt.time} hs*\n👨‍⚕️ *${config.doctorName}*\n📍 *${config.consultoryAddress}*\n\nEl Dr. ya dispone de tu triaje previo en su pantalla. Te solicitamos concurrir 5 minutos antes. ¡Muchas gracias!`;
        }
      }
    }

    // CASO 5: Saludo inicial o Consulta de Disponibilidad de Turno (Flujo por Defecto)
    return `¡Hola ${name || ''}! 👋 Soy la Secretaria Virtual del *${config.doctorName}* (${config.specialty}).\n\nCon gusto te ayudo a agendar tu consulta.\n\nHorarios disponibles para la jornada de hoy:\n${availableSlots.map(s => `• *${s} hs*`).join('\n')}\n\n¿Qué horario te queda más cómodo? (O podés preguntarme por obras sociales, dirección o valores).`;
  }

  private extractRequestedTime(text: string): { timeStr: string; isValidFormat: boolean } | null {
    const textLower = text.toLowerCase();
    
    if (textLower.includes('10 y media') || textLower.includes('10 y 30')) return { timeStr: '10:30', isValidFormat: true };
    if (textLower.includes('11 y media') || textLower.includes('11 y 30')) return { timeStr: '11:30', isValidFormat: true };
    if (textLower.includes('2 de la tarde') || textLower.includes('14 y media')) return { timeStr: '14:00', isValidFormat: true };
    if (textLower.includes('3 de la tarde')) return { timeStr: '15:00', isValidFormat: true };
    if (textLower.includes('4 y media') || textLower.includes('16 y 30')) return { timeStr: '16:30', isValidFormat: true };

    const match = text.match(/(\d{1,2})[:.](\d{2})/) || text.match(/\b(\d{1,2})\s*(hs|hrs|horas)?\b/i);
    if (match) {
      const hours = parseInt(match[1], 10);
      const minutes = match[2] && match[2].length === 2 ? parseInt(match[2], 10) : 0;
      
      if (hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60) {
        const formattedH = hours.toString().padStart(2, '0');
        const formattedM = minutes.toString().padStart(2, '0');
        return { timeStr: `${formattedH}:${formattedM}`, isValidFormat: true };
      } else {
        const rawTime = match[0];
        return { timeStr: rawTime, isValidFormat: false };
      }
    }

    return null;
  }

  private getAvailableSlotsForToday(): string[] {
    const config = db.getConfig();
    const todayStr = new Date().toISOString().split('T')[0];
    const takenTimes = db.getAppointments()
      .filter(a => a.date === todayStr && a.status !== 'cancelled')
      .map(a => a.time);

    const allPossible = ["09:30", "10:30", "11:30", "14:00", "15:00", "16:30"];
    const free = allPossible.filter(t => !takenTimes.includes(t));
    return free.length > 0 ? free : ["14:00", "15:00", "16:30"];
  }
}

export const aiSecretary = new AISecretaryEngine();
