import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Database, db as defaultDb } from './db.js';
import { AISecretaryEngine, aiSecretary as defaultAiSecretary } from './aiSecretary.js';
import { getAvailableSlotsForDate, hasAppointmentConflict } from './availability.js';
import { getEnvConfig } from './env.js';
import {
  AuthenticatedRequest,
  clearSessionCookie,
  createAuthMiddleware,
  createRateLimiter,
  requireRole,
  setSessionCookie,
  signJwt,
  verifyPassword
} from './security.js';
import { synthesizeClinicalSoapWithAI } from './llmService.js';
import {
  extractIncomingMetaMessages,
  isWhatsAppCloudConfigured,
  sendWhatsAppTextMessage,
  verifyMetaWebhookSignature
} from './whatsappCloud.js';
import { runReminder24hCheck, startReminderScheduler } from './reminderScheduler.js';
import {
  APPOINTMENT_STATUSES,
  AppointmentStatus,
  AuthUser,
  DoctorConfig,
  StatsSummary,
  SystemCapabilities
} from '../src/types/index.js';
import { getTodayDateStr, normalizePhone } from '../src/utils/dateTime.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

function getParamId(req: Request, key = 'id'): string {
  const val = req.params[key];
  return Array.isArray(val) ? (val[0] || '') : (val || '');
}

export function getSystemCapabilities(): SystemCapabilities {
  const env = getEnvConfig();
  return {
    aiProvider: env.llmProvider,
    whatsappCloudConfigured: isWhatsAppCloudConfigured(),
    demoMode: env.enableDemoMode,
    databaseEngine: env.databaseUrl ? 'postgresql' : 'json-atomic'
  };
}

export interface CreateAppOptions {
  loginMaxRequests?: number;
  aiMaxRequests?: number;
}

export function createApp(
  database: Database = defaultDb,
  secretary: AISecretaryEngine = defaultAiSecretary,
  options: CreateAppOptions = {}
) {
  const app = express();
  const env = getEnvConfig();

  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (env.allowedOrigins.length === 0) {
          return callback(null, true);
        }
        if (env.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Origen no autorizado por CORS'));
      },
      credentials: true
    })
  );

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as AuthenticatedRequest).rawBody = buf;
      }
    })
  );

  app.use((req, _res, next) => {
    if (process.env.NODE_ENV !== 'test') {
      console.log(`[API] ${req.method} ${req.url}`);
    }
    next();
  });

  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: options.loginMaxRequests ?? 20
  });

  const aiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: options.aiMaxRequests ?? 40
  });

  const requireAuth = createAuthMiddleware(() => getEnvConfig().jwtSecret);

  const audit = (
    req: AuthenticatedRequest,
    action: string,
    resource: string,
    resourceId?: string,
    metadata?: Record<string, unknown>
  ) => {
    if (!req.authUser) return;
    database.addAuditLog({
      userId: req.authUser.sub,
      userEmail: req.authUser.email,
      role: req.authUser.role,
      action,
      resource,
      resourceId,
      metadata
    });
  };

  // --- RUTAS PÚBLICAS ---

  app.get('/api/health', (_req, res) => {
    const caps = getSystemCapabilities();
    res.status(200).json({
      status: 'ok',
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      ...caps
    });
  });

  app.post('/api/auth/login', loginLimiter, (req, res) => {
    const currentEnv = getEnvConfig();
    const { email, password, demoMode, demoRole } = req.body || {};

    let matchedUser;
    if (demoMode === true) {
      if (!currentEnv.enableDemoMode) {
        return res.status(403).json({ error: 'El modo demostración está deshabilitado en este servidor.' });
      }
      const targetEmail =
        demoRole === 'secretary' ? 'secretaria@medisecretaria.ai' : 'dr.gonzalez@medisecretaria.ai';
      matchedUser = database.getUserByEmail(targetEmail);
    } else {
      if (!isNonEmptyString(email) || !isNonEmptyString(password)) {
        return res.status(400).json({ error: 'Ingresá correo electrónico y contraseña.' });
      }
      const candidate = database.getUserByEmail(email);
      if (!candidate || !verifyPassword(password, candidate.passwordHash)) {
        return res.status(401).json({ error: 'Credenciales inválidas. Verificá tu correo y contraseña.' });
      }
      matchedUser = candidate;
    }

    if (!matchedUser) {
      return res.status(401).json({ error: 'Usuario no habilitado.' });
    }

    const token = signJwt(
      {
        sub: matchedUser.id,
        email: matchedUser.email,
        name: matchedUser.name,
        role: matchedUser.role,
        licenseNumber: matchedUser.licenseNumber
      },
      currentEnv.jwtSecret,
      currentEnv.jwtTtlSeconds
    );

    setSessionCookie(res, token, currentEnv.jwtTtlSeconds);

    database.addAuditLog({
      userId: matchedUser.id,
      userEmail: matchedUser.email,
      role: matchedUser.role,
      action: demoMode === true ? 'auth.login_demo' : 'auth.login',
      resource: 'session'
    });

    const publicUser: AuthUser = {
      id: matchedUser.id,
      email: matchedUser.email,
      name: matchedUser.name,
      role: matchedUser.role,
      licenseNumber: matchedUser.licenseNumber
    };

    return res.json({
      success: true,
      token,
      user: publicUser,
      system: getSystemCapabilities()
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    return res.json({ success: true });
  });

  // Meta WhatsApp Business Cloud API Webhook (verificación + recepción con firma HMAC)
  app.get('/api/webhooks/whatsapp', (req, res) => {
    const currentEnv = getEnvConfig();
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (
      mode === 'subscribe' &&
      currentEnv.whatsappVerifyToken &&
      token === currentEnv.whatsappVerifyToken &&
      typeof challenge === 'string'
    ) {
      return res.status(200).send(challenge);
    }
    return res.status(403).json({ error: 'Token de verificación de webhook inválido.' });
  });

  app.post('/api/webhooks/whatsapp', async (req: AuthenticatedRequest, res) => {
    const currentEnv = getEnvConfig();
    if (currentEnv.whatsappAppSecret) {
      const sigHeader = req.headers['x-hub-signature-256'];
      const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
      const raw = req.rawBody ?? Buffer.from(JSON.stringify(req.body || {}), 'utf-8');
      if (!verifyMetaWebhookSignature(raw, signature, currentEnv.whatsappAppSecret)) {
        return res.status(401).json({ error: 'Firma HMAC de Meta Webhook inválida.' });
      }
    }

    const incoming = extractIncomingMetaMessages(req.body);
    let processed = 0;

    for (const msg of incoming) {
      const reply = await secretary.processPatientMessage(msg.from, msg.name, msg.text);
      if (reply) {
        await sendWhatsAppTextMessage(msg.from, reply.text);
      }
      processed += 1;
    }

    return res.status(200).json({ received: processed });
  });

  // --- RUTAS PROTEGIDAS (JWT / COOKIE HttpOnly) ---
  app.use('/api', requireAuth);

  app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const user: AuthUser = {
      id: authUser.sub,
      email: authUser.email,
      name: authUser.name,
      role: authUser.role,
      licenseNumber: authUser.licenseNumber
    };
    res.json({ user, system: getSystemCapabilities() });
  });

  app.get('/api/audit-logs', requireRole('admin', 'doctor'), (req, res) => {
    const limit = Number(req.query.limit) || 50;
    res.json(database.getAuditLogs(limit));
  });

  // AI Clinical SOAP Endpoint
  app.post('/api/ai/synthesize-soap', requireRole('admin', 'doctor'), aiLimiter, async (req: AuthenticatedRequest, res) => {
    const { dictation, patientId } = req.body || {};
    if (!isNonEmptyString(dictation)) {
      return res.status(400).json({ error: 'El texto de dictado o notas clínicas es obligatorio.' });
    }

    const patient = isNonEmptyString(patientId) ? database.getPatientById(patientId) : undefined;
    const result = await synthesizeClinicalSoapWithAI(dictation.trim(), patient);

    audit(req, 'ai.synthesize_soap', 'clinical_assistant', patient?.id, {
      source: result.source,
      allergyWarningsCount: result.allergyWarnings.length
    });

    return res.json(result);
  });

  // Disparador manual o programado de recordatorios 24h
  app.post('/api/reminders/run', requireRole('admin', 'doctor', 'secretary'), async (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const summary = await runReminder24hCheck(database, getTodayDateStr(), {
      id: authUser.sub,
      email: authUser.email,
      role: authUser.role
    });
    return res.json(summary);
  });

  // Doctor Config
  app.get('/api/config', (_req, res) => {
    res.json(database.getConfig());
  });

  app.post('/api/config', requireRole('admin', 'doctor'), (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    const current = database.getConfig();

    const startTime = isNonEmptyString(body.startTime) ? body.startTime.trim() : current.startTime;
    const endTime = isNonEmptyString(body.endTime) ? body.endTime.trim() : current.endTime;

    if (!TIME_REGEX.test(startTime) || !TIME_REGEX.test(endTime) || startTime >= endTime) {
      return res.status(400).json({ error: 'El horario de inicio debe ser anterior al de fin (formato HH:mm).' });
    }

    const intervalMinutes = body.intervalMinutes !== undefined ? Number(body.intervalMinutes) : current.intervalMinutes;
    if (!Number.isFinite(intervalMinutes) || intervalMinutes < 10 || intervalMinutes > 120) {
      return res.status(400).json({ error: 'La duración por turno debe estar entre 10 y 120 minutos.' });
    }

    const consultationFee = body.consultationFee !== undefined ? Number(body.consultationFee) : current.consultationFee;
    if (!Number.isFinite(consultationFee) || consultationFee < 0) {
      return res.status(400).json({ error: 'El valor de la consulta debe ser un monto válido mayor o igual a 0.' });
    }

    const workDays: number[] = Array.isArray(body.workDays)
      ? Array.from(new Set(body.workDays.map(Number).filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6)))
      : current.workDays;
    if (workDays.length === 0) {
      return res.status(400).json({ error: 'Debés seleccionar al menos un día laboral de atención.' });
    }

    const allowedTones: DoctorConfig['aiTone'][] = ['profesional_cálido', 'formal', 'conciso'];
    const aiTone = allowedTones.includes(body.aiTone) ? body.aiTone : current.aiTone;

    const updatedPayload: Partial<DoctorConfig> = {
      doctorName: isNonEmptyString(body.doctorName) ? body.doctorName.trim() : current.doctorName,
      specialty: isNonEmptyString(body.specialty) ? body.specialty.trim() : current.specialty,
      licenseNumber: isNonEmptyString(body.licenseNumber) ? body.licenseNumber.trim() : current.licenseNumber,
      consultoryAddress: isNonEmptyString(body.consultoryAddress) ? body.consultoryAddress.trim() : current.consultoryAddress,
      consultoryPhone: isNonEmptyString(body.consultoryPhone) ? body.consultoryPhone.trim() : current.consultoryPhone,
      workDays,
      startTime,
      endTime,
      intervalMinutes,
      acceptedInsurances: Array.isArray(body.acceptedInsurances)
        ? body.acceptedInsurances.filter(isNonEmptyString).map((s: string) => s.trim())
        : current.acceptedInsurances,
      consultationFee,
      aiTone,
      autoReminder24h: typeof body.autoReminder24h === 'boolean' ? body.autoReminder24h : current.autoReminder24h,
      whatsappBotActive: typeof body.whatsappBotActive === 'boolean' ? body.whatsappBotActive : current.whatsappBotActive
    };

    const updated = database.updateConfig(updatedPayload);
    audit(req, 'config.update', 'doctor_config');
    return res.json(updated);
  });

  // Availability
  app.get('/api/availability', (req, res) => {
    const dateParam = typeof req.query.date === 'string' && DATE_REGEX.test(req.query.date)
      ? req.query.date
      : getTodayDateStr();

    const config = database.getConfig();
    const appointments = database.getAppointments();
    const result = getAvailableSlotsForDate(dateParam, config, appointments, {
      excludePastIfToday: dateParam === getTodayDateStr()
    });

    res.json({ date: dateParam, ...result });
  });

  // Reset Demo Data
  app.post('/api/reset-demo', requireRole('admin', 'doctor'), (req: AuthenticatedRequest, res) => {
    if (!getEnvConfig().enableDemoMode) {
      return res.status(403).json({ error: 'Reinicio de demo deshabilitado en entorno de producción.' });
    }
    const resetDb = database.resetData();
    audit(req, 'demo.reset', 'database');
    return res.json({ success: true, message: 'Datos de demo reiniciados exitosamente.', data: resetDb });
  });

  // Patients
  app.get('/api/patients', (_req, res) => {
    res.json(database.getPatients());
  });

  app.get('/api/patients/:id', (req, res) => {
    const patient = database.getPatientById(req.params.id);
    if (!patient) return res.status(404).json({ error: 'Paciente no encontrado' });
    return res.json(patient);
  });

  app.post('/api/patients', (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    if (!isNonEmptyString(body.name) || !isNonEmptyString(body.phone)) {
      return res.status(400).json({ error: 'Nombre y teléfono del paciente son obligatorios.' });
    }

    const newPatient = database.createPatient({
      name: body.name.trim(),
      phone: normalizePhone(body.phone) || body.phone.trim(),
      dni: isNonEmptyString(body.dni) ? body.dni.trim() : 'En trámite',
      insuranceProvider: isNonEmptyString(body.insuranceProvider) ? body.insuranceProvider.trim() : 'Particular',
      insuranceNumber: isNonEmptyString(body.insuranceNumber) ? body.insuranceNumber.trim() : '-',
      birthDate: isNonEmptyString(body.birthDate) ? body.birthDate.trim() : undefined,
      allergies: typeof body.allergies === 'string' ? body.allergies.trim() : undefined,
      medicalHistory: typeof body.medicalHistory === 'string' ? body.medicalHistory.trim() : undefined
    });

    audit(req, 'patient.create', 'patients', newPatient.id);
    return res.status(201).json(newPatient);
  });

  app.put('/api/patients/:id', (req: AuthenticatedRequest, res) => {
    const patientId = getParamId(req);
    const body = req.body || {};
    const existing = database.getPatientById(patientId);
    if (!existing) return res.status(404).json({ error: 'Paciente no encontrado' });

    const updated = database.updatePatient(patientId, {
      name: isNonEmptyString(body.name) ? body.name.trim() : existing.name,
      phone: isNonEmptyString(body.phone) ? (normalizePhone(body.phone) || body.phone.trim()) : existing.phone,
      dni: isNonEmptyString(body.dni) ? body.dni.trim() : existing.dni,
      insuranceProvider: isNonEmptyString(body.insuranceProvider) ? body.insuranceProvider.trim() : existing.insuranceProvider,
      insuranceNumber: typeof body.insuranceNumber === 'string' ? body.insuranceNumber.trim() : existing.insuranceNumber,
      birthDate: typeof body.birthDate === 'string' ? body.birthDate.trim() : existing.birthDate,
      allergies: typeof body.allergies === 'string' ? body.allergies.trim() : existing.allergies,
      medicalHistory: typeof body.medicalHistory === 'string' ? body.medicalHistory.trim() : existing.medicalHistory
    });

    audit(req, 'patient.update', 'patients', patientId);
    return res.json(updated);
  });

  // Appointments
  app.get('/api/appointments', (_req, res) => {
    res.json(database.getAppointments());
  });

  app.post('/api/appointments', (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    if (!isNonEmptyString(body.patientName) || !isNonEmptyString(body.patientPhone)) {
      return res.status(400).json({ error: 'Nombre y teléfono del paciente son obligatorios.' });
    }
    if (!isNonEmptyString(body.date) || !DATE_REGEX.test(body.date) || !isNonEmptyString(body.time) || !TIME_REGEX.test(body.time)) {
      return res.status(400).json({ error: 'Fecha (YYYY-MM-DD) y hora (HH:mm) válidas son obligatorias.' });
    }

    if (hasAppointmentConflict(body.date, body.time, database.getAppointments())) {
      return res.status(409).json({
        error: `Ya existe un turno agendado el ${body.date} a las ${body.time} hs.`
      });
    }

    const patient = database.findOrCreatePatient({
      patientId: isNonEmptyString(body.patientId) ? body.patientId : undefined,
      name: body.patientName.trim(),
      phone: body.patientPhone.trim(),
      dni: isNonEmptyString(body.patientDni) ? body.patientDni.trim() : undefined,
      insuranceProvider: isNonEmptyString(body.insuranceProvider) ? body.insuranceProvider.trim() : undefined
    });

    const status: AppointmentStatus = APPOINTMENT_STATUSES.includes(body.status) ? body.status : 'confirmed';

    const newAppt = database.createAppointment({
      patientId: patient.id,
      patientName: patient.name,
      patientPhone: patient.phone,
      patientDni: patient.dni,
      insuranceProvider: isNonEmptyString(body.insuranceProvider) ? body.insuranceProvider.trim() : patient.insuranceProvider,
      date: body.date,
      time: body.time,
      status,
      reasonForVisit: isNonEmptyString(body.reasonForVisit) ? body.reasonForVisit.trim() : 'Consulta médica general',
      triageSummary: body.triageSummary,
      doctorNotes: isNonEmptyString(body.doctorNotes) ? body.doctorNotes.trim() : undefined
    });

    audit(req, 'appointment.create', 'appointments', newAppt.id, { date: newAppt.date, time: newAppt.time });
    return res.status(201).json(newAppt);
  });

  app.put('/api/appointments/:id', (req: AuthenticatedRequest, res) => {
    const apptId = getParamId(req);
    const existing = database.getAppointmentById(apptId);
    if (!existing) return res.status(404).json({ error: 'Turno no encontrado' });

    const body = req.body || {};
    const nextDate = isNonEmptyString(body.date) ? body.date : existing.date;
    const nextTime = isNonEmptyString(body.time) ? body.time : existing.time;
    const nextStatus: AppointmentStatus = body.status !== undefined ? body.status : existing.status;

    if (!APPOINTMENT_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ error: 'Estado de turno inválido.' });
    }
    if (!DATE_REGEX.test(nextDate) || !TIME_REGEX.test(nextTime)) {
      return res.status(400).json({ error: 'Formato de fecha u hora inválido.' });
    }

    if (
      nextStatus !== 'cancelled' &&
      nextStatus !== 'no_show' &&
      hasAppointmentConflict(nextDate, nextTime, database.getAppointments(), existing.id)
    ) {
      return res.status(409).json({
        error: `Conflicto de horario: ya existe un turno el ${nextDate} a las ${nextTime} hs.`
      });
    }

    const updated = database.updateAppointment(apptId, {
      date: nextDate,
      time: nextTime,
      status: nextStatus,
      reasonForVisit: isNonEmptyString(body.reasonForVisit) ? body.reasonForVisit.trim() : existing.reasonForVisit,
      triageSummary: body.triageSummary ?? existing.triageSummary,
      doctorNotes: typeof body.doctorNotes === 'string' ? body.doctorNotes : existing.doctorNotes
    });

    audit(req, 'appointment.update', 'appointments', apptId, { status: nextStatus });
    return res.json(updated);
  });

  app.delete('/api/appointments/:id', (req: AuthenticatedRequest, res) => {
    const apptId = getParamId(req);
    const success = database.deleteAppointment(apptId);
    if (!success) return res.status(404).json({ error: 'Turno no encontrado' });
    audit(req, 'appointment.delete', 'appointments', apptId);
    return res.json({ success: true });
  });

  // Clinical Records (lectura para el consultorio; creación exclusiva de médico/admin)
  app.get('/api/clinical-records', (req, res) => {
    const patientId = req.query.patientId as string | undefined;
    res.json(database.getClinicalRecords(patientId));
  });

  app.post('/api/clinical-records', requireRole('admin', 'doctor'), (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    if (!isNonEmptyString(body.patientId) || !isNonEmptyString(body.diagnosis)) {
      return res.status(400).json({ error: 'El paciente y el diagnóstico son obligatorios.' });
    }

    const patient = database.getPatientById(body.patientId);
    if (!patient) {
      return res.status(404).json({ error: 'Paciente asociado no encontrado.' });
    }

    const record = database.createClinicalRecord({
      patientId: patient.id,
      appointmentId: isNonEmptyString(body.appointmentId) ? body.appointmentId : undefined,
      date: isNonEmptyString(body.date) && DATE_REGEX.test(body.date) ? body.date : getTodayDateStr(),
      diagnosis: body.diagnosis.trim(),
      diagnosisCode: isNonEmptyString(body.diagnosisCode) ? body.diagnosisCode.trim() : undefined,
      subjective: typeof body.subjective === 'string' ? body.subjective.trim() : undefined,
      objective: typeof body.objective === 'string' ? body.objective.trim() : undefined,
      assessment: typeof body.assessment === 'string' ? body.assessment.trim() : undefined,
      plan: typeof body.plan === 'string' ? body.plan.trim() : undefined,
      prescriptions: Array.isArray(body.prescriptions) ? body.prescriptions : [],
      labOrders: Array.isArray(body.labOrders) ? body.labOrders.filter(isNonEmptyString) : []
    });

    audit(req, 'clinical_record.create', 'clinical_records', record.id, { patientId: patient.id });
    return res.status(201).json(record);
  });

  // WhatsApp Chat & AI Secretary
  app.get('/api/whatsapp/messages', (req, res) => {
    const phone = req.query.phone as string | undefined;
    res.json(database.getMessages(phone));
  });

  app.post('/api/whatsapp/chat', aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const { patientPhone, patientName, text } = req.body || {};
      if (!isNonEmptyString(patientPhone) || !isNonEmptyString(text)) {
        return res.status(400).json({ error: 'Faltan parámetros requeridos: patientPhone, text' });
      }

      const aiMessage = await secretary.processPatientMessage(
        patientPhone.trim(),
        typeof patientName === 'string' ? patientName.trim() : 'Paciente',
        text.trim()
      );
      const updatedMessages = database.getMessages(patientPhone);
      const updatedAppointments = database.getAppointments();

      audit(req, 'whatsapp.simulate', 'whatsapp_messages', undefined, { phone: patientPhone.trim() });

      return res.json({
        reply: aiMessage,
        botActive: database.getConfig().whatsappBotActive,
        messages: updatedMessages,
        appointments: updatedAppointments
      });
    } catch (error) {
      console.error('Error al procesar mensaje de WhatsApp:', error);
      return res.status(500).json({ error: 'Error en el servidor de IA de WhatsApp' });
    }
  });

  app.post('/api/whatsapp/doctor-reply', async (req: AuthenticatedRequest, res) => {
    const { patientPhone, text } = req.body || {};
    if (!isNonEmptyString(patientPhone) || !isNonEmptyString(text)) {
      return res.status(400).json({ error: 'Faltan parámetros requeridos: patientPhone, text' });
    }

    const cleanPhone = patientPhone.trim();
    const cleanText = text.trim();

    const cloudDelivery = await sendWhatsAppTextMessage(cleanPhone, cleanText);

    const msg = database.addMessage({
      patientPhone: cleanPhone,
      sender: 'doctor',
      text: cleanText,
      timestamp: new Date().toISOString()
    });

    audit(req, 'whatsapp.manual_reply', 'whatsapp_messages', msg.id, {
      simulated: cloudDelivery.simulated,
      sent: cloudDelivery.sent
    });

    return res.json({ msg, messages: database.getMessages(cleanPhone), cloudDelivery });
  });

  // Stats & Dashboard Metrics
  app.get('/api/stats', (_req, res) => {
    const appointments = database.getAppointments();
    const patients = database.getPatients();
    const config = database.getConfig();
    const todayStr = getTodayDateStr();
    const thirtyDaysAgoMs = Date.now() - 30 * 86400000;

    const newPatientsLast30d = patients.filter(p => new Date(p.createdAt).getTime() >= thirtyDaysAgoMs).length;
    const todayApptsCount = appointments.filter(a => a.date === todayStr && a.status !== 'cancelled').length;
    const totalAttended = appointments.filter(a => a.status === 'attended').length;
    const totalConfirmed = appointments.filter(a => a.status === 'confirmed').length;
    const totalCancelled = appointments.filter(a => a.status === 'cancelled').length;
    const totalNoShow = appointments.filter(a => a.status === 'no_show').length;
    const totalPendingTriage = appointments.filter(a => a.status === 'pending_triage').length;

    const triagesCompleted = appointments.filter(
      a => a.triageSummary && a.triageSummary.symptoms !== 'Pendiente de triaje en conversación'
    ).length;

    const completedDenominator = totalAttended + totalNoShow;
    const attendanceRate = completedDenominator > 0
      ? Math.round((totalAttended / completedDenominator) * 100)
      : (appointments.length > 0 ? Math.round((totalAttended / appointments.length) * 100) : 0);

    const attendedOrConfirmed = appointments.filter(a => a.status === 'attended' || a.status === 'confirmed');
    const particularVisits = attendedOrConfirmed.filter(
      a => !a.insuranceProvider || a.insuranceProvider.toLowerCase() === 'particular'
    );
    const particularRevenue = particularVisits.length * config.consultationFee;
    const insuredVisitsCount = attendedOrConfirmed.length - particularVisits.length;

    const insuranceCount: Record<string, number> = {};
    patients.forEach(p => {
      const provider = p.insuranceProvider || 'Particular';
      insuranceCount[provider] = (insuranceCount[provider] || 0) + 1;
    });

    const insuranceData = Object.keys(insuranceCount).map(key => ({
      name: key,
      value: insuranceCount[key]
    }));

    const summary: StatsSummary = {
      totalPatients: patients.length,
      newPatientsLast30d,
      todayApptsCount,
      totalAttended,
      totalConfirmed,
      totalCancelled,
      totalNoShow,
      totalPendingTriage,
      triagesCompleted,
      attendanceRate,
      particularRevenue,
      insuredVisitsCount,
      insuranceData
    };

    res.json(summary);
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint de API no encontrado' });
  });

  // --- SERVE FRONTEND STATIC FILES IN PRODUCTION ---
  const distPath = path.resolve(__dirname, '../dist');
  if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        status: 'ok',
        message: '⚡ MediSecretaria AI Server API running',
        appUrl: 'http://localhost:5173'
      });
    });
  }

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API Error]', err);
    if (err.message.includes('CORS')) {
      return res.status(403).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Error interno del servidor.' });
  });

  return app;
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isEntrypoint) {
  const env = getEnvConfig();
  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`⚡ [MediSecretaria AI Server] corriendo en puerto ${env.port} (IA: ${env.llmProvider})`);

    startReminderScheduler(defaultDb);

    const targetUrl =
      process.env.RENDER_EXTERNAL_URL ||
      process.env.APP_URL ||
      (process.env.NODE_ENV === 'production' ? 'https://medisecretaria-viale.onrender.com' : null);

    if (targetUrl) {
      const PING_INTERVAL_MS = 10 * 60 * 1000;
      const cleanUrl = targetUrl.replace(/\/$/, '');
      console.log(`📡 [Keep-Alive] Activado auto-ping preventivo cada 10 min a: ${cleanUrl}/api/health`);

      const interval = setInterval(async () => {
        try {
          const pingUrl = `${cleanUrl}/api/health`;
          const response = await fetch(pingUrl);
          console.log(`💓 [Keep-Alive] Ping exitoso a Render (${response.status}) - ${new Date().toLocaleTimeString()}`);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          console.warn('⚠️ [Keep-Alive] No se pudo completar el ping:', msg);
        }
      }, PING_INTERVAL_MS);
      interval.unref();
    }
  });

  const shutdown = (signal: string) => {
    console.log(`\n🛑 Recibida señal ${signal}, cerrando servidor...`);
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
