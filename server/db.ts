import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  Appointment,
  AuditLogEntry,
  AuthUser,
  ClinicalRecord,
  DoctorConfig,
  Patient,
  UserRole,
  WhatsAppMessage
} from '../src/types/index.js';
import { addDaysToDateStr, getTodayDateStr, normalizePhone, phonesMatch } from '../src/utils/dateTime.js';
import { hashPassword } from './security.js';

export interface StoredUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  licenseNumber?: string;
  passwordHash: string;
  active: boolean;
  createdAt: string;
}

export interface DatabaseSchema {
  doctorConfig: DoctorConfig;
  users: StoredUser[];
  patients: Patient[];
  appointments: Appointment[];
  clinicalRecords: ClinicalRecord[];
  whatsappMessages: WhatsAppMessage[];
  auditLogs: AuditLogEntry[];
}

const DEFAULT_DB_FILE = path.resolve(process.cwd(), 'server', 'data', 'db.json');

function createDefaultConfig(): DoctorConfig {
  return {
    doctorName: 'Dr. Mauro González',
    specialty: 'Clínica Médica, Evaluación y Tratamiento del Dolor',
    licenseNumber: 'MP 10906',
    consultoryAddress: '3 de Febrero 533, E3109 Viale, Entre Ríos',
    consultoryPhone: '+54 9 343 425-7920',
    workDays: [1, 2, 3, 4, 5],
    startTime: '09:00',
    endTime: '17:00',
    intervalMinutes: 30,
    acceptedInsurances: ['OSDE', 'Swiss Medical', 'Galeno', 'Medifé', 'Omint', 'OSER', 'Particular'],
    consultationFee: 25000,
    aiTone: 'profesional_cálido',
    autoReminder24h: true,
    whatsappBotActive: true
  };
}

function createDefaultUsers(): StoredUser[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'u_doctor_1',
      email: 'dr.gonzalez@medisecretaria.ai',
      name: 'Dr. Mauro González',
      role: 'doctor',
      licenseNumber: 'MP 10906',
      passwordHash: hashPassword(process.env.ADMIN_PASSWORD || 'MediPro2026!'),
      active: true,
      createdAt: nowIso
    },
    {
      id: 'u_secretary_1',
      email: 'secretaria@medisecretaria.ai',
      name: 'Secretaría Consultorio',
      role: 'secretary',
      passwordHash: hashPassword(process.env.SECRETARY_PASSWORD || 'Secre2026!'),
      active: true,
      createdAt: nowIso
    }
  ];
}

export class Database {
  private db: DatabaseSchema;
  private dbFile: string;

  constructor(filePath?: string) {
    this.dbFile = filePath || process.env.DB_FILE_PATH || DEFAULT_DB_FILE;
    this.ensureDir();
    if (fs.existsSync(this.dbFile)) {
      try {
        const raw = fs.readFileSync(this.dbFile, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
        const defaults = this.buildDefaultData();
        const needsUsersSeed = !Array.isArray(parsed.users) || parsed.users.length === 0;
        const needsAuditSeed = !Array.isArray(parsed.auditLogs);

        this.db = {
          doctorConfig: { ...defaults.doctorConfig, ...(parsed.doctorConfig || {}) },
          users: needsUsersSeed ? defaults.users : parsed.users!,
          patients: Array.isArray(parsed.patients) ? parsed.patients : defaults.patients,
          appointments: Array.isArray(parsed.appointments) ? parsed.appointments : defaults.appointments,
          clinicalRecords: Array.isArray(parsed.clinicalRecords) ? parsed.clinicalRecords : defaults.clinicalRecords,
          whatsappMessages: Array.isArray(parsed.whatsappMessages) ? parsed.whatsappMessages : defaults.whatsappMessages,
          auditLogs: needsAuditSeed ? defaults.auditLogs : parsed.auditLogs!
        };

        const repaired = this.repairIntegrity();
        if (repaired || needsUsersSeed || needsAuditSeed) {
          this.save();
        }
      } catch (err) {
        console.error('Error reading DB file, re-initializing:', err);
        this.db = this.buildDefaultData();
        this.save();
      }
    } else {
      this.db = this.buildDefaultData();
      this.save();
    }
  }

  private ensureDir() {
    const dir = path.dirname(this.dbFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private buildDefaultData(): DatabaseSchema {
    const now = Date.now();
    const todayStr = getTodayDateStr();
    const tomorrowStr = addDaysToDateStr(todayStr, 1);

    const patients: Patient[] = [
      {
        id: 'p1',
        name: 'María Laura Gómez',
        phone: '+5491154228910',
        dni: '34.582.119',
        insuranceProvider: 'OSDE 310',
        insuranceNumber: '21-394810-02',
        birthDate: '1988-04-12',
        allergies: 'Penicilina',
        medicalHistory: 'Hipertensión leve tratada con Enalapril 10mg',
        createdAt: new Date(now - 20 * 86400000).toISOString()
      },
      {
        id: 'p2',
        name: 'Roberto Fernández',
        phone: '+5491168124490',
        dni: '28.910.450',
        insuranceProvider: 'Swiss Medical',
        insuranceNumber: 'SM-884920',
        birthDate: '1981-09-25',
        allergies: 'Ninguna conocida',
        medicalHistory: 'Sin antecedentes de relevancia',
        createdAt: new Date(now - 15 * 86400000).toISOString()
      },
      {
        id: 'p3',
        name: 'Valeria Rossi',
        phone: '+5491133091182',
        dni: '40.129.833',
        insuranceProvider: 'Galeno',
        insuranceNumber: 'GAL-551928',
        birthDate: '1997-11-03',
        allergies: 'Sulfa',
        medicalHistory: 'Asma bronquial con salbutamol a demanda',
        createdAt: new Date(now - 5 * 86400000).toISOString()
      },
      {
        id: 'p4',
        name: 'Esteban Quiroga',
        phone: '+5491140992211',
        dni: '31.402.991',
        insuranceProvider: 'Particular',
        insuranceNumber: '-',
        birthDate: '1985-06-18',
        allergies: 'Ninguna',
        medicalHistory: 'Chequeo preventivo anual',
        createdAt: new Date(now - 2 * 86400000).toISOString()
      }
    ];

    const appointments: Appointment[] = [
      {
        id: 'a1',
        patientId: 'p1',
        patientName: 'María Laura Gómez',
        patientPhone: '+5491154228910',
        patientDni: '34.582.119',
        insuranceProvider: 'OSDE 310',
        date: todayStr,
        time: '09:30',
        status: 'attended',
        reasonForVisit: 'Control de presión arterial y ajuste de medicación',
        triageSummary: {
          symptoms: 'Cefalea matutina leve y registros de TA 135/85',
          duration: '4 días',
          urgencyLevel: 'baja',
          notes: 'Candidato a chequeo de laboratorio de rutina'
        },
        doctorNotes: 'Paciente lúcida, afebril. TA 130/80 mmHg. Se renueva receta de Enalapril 10mg.',
        createdAt: new Date(now - 86400000).toISOString()
      },
      {
        id: 'a2',
        patientId: 'p2',
        patientName: 'Roberto Fernández',
        patientPhone: '+5491168124490',
        patientDni: '28.910.450',
        insuranceProvider: 'Swiss Medical',
        date: todayStr,
        time: '10:30',
        status: 'confirmed',
        reasonForVisit: 'Cuadro gripal y tos persistente',
        triageSummary: {
          symptoms: 'Fiebre 38.2°C, odinofagia (dolor de garganta) y tos seca',
          duration: '3 días',
          urgencyLevel: 'media',
          notes: 'Consulta si necesita ausentismo laboral'
        },
        createdAt: new Date(now - 7200000).toISOString()
      },
      {
        id: 'a3',
        patientId: 'p3',
        patientName: 'Valeria Rossi',
        patientPhone: '+5491133091182',
        patientDni: '40.129.833',
        insuranceProvider: 'Galeno',
        date: todayStr,
        time: '11:30',
        status: 'confirmed',
        reasonForVisit: 'Revisión de análisis de laboratorio reciente',
        triageSummary: {
          symptoms: 'Trae resultados de análisis de sangre y perfil tiroideo',
          duration: 'Chequeo regular',
          urgencyLevel: 'baja',
          notes: 'Refiere cansancio ocasional'
        },
        createdAt: new Date(now - 18000000).toISOString()
      },
      {
        id: 'a4',
        patientId: 'p4',
        patientName: 'Esteban Quiroga',
        patientPhone: '+5491140992211',
        patientDni: '31.402.991',
        insuranceProvider: 'Particular',
        date: todayStr,
        time: '15:00',
        status: 'confirmed',
        reasonForVisit: 'Certificado de aptitud física para gimnasio',
        triageSummary: {
          symptoms: 'Evaluación clínica general',
          duration: 'Sin síntomas',
          urgencyLevel: 'baja'
        },
        createdAt: new Date(now - 3600000).toISOString()
      },
      {
        id: 'a5',
        patientId: 'p1',
        patientName: 'María Laura Gómez',
        patientPhone: '+5491154228910',
        patientDni: '34.582.119',
        insuranceProvider: 'OSDE 310',
        date: tomorrowStr,
        time: '10:00',
        status: 'confirmed',
        reasonForVisit: 'Retiro de orden médica para ergometría',
        triageSummary: {
          symptoms: 'Solicitud de estudios cardiológicos',
          duration: 'N/A',
          urgencyLevel: 'baja'
        },
        createdAt: new Date(now).toISOString()
      }
    ];

    const clinicalRecords: ClinicalRecord[] = [
      {
        id: 'cr1',
        patientId: 'p1',
        appointmentId: 'a1',
        date: todayStr,
        diagnosis: 'Hipertensión Arterial Primaria (I10)',
        diagnosisCode: 'I10',
        subjective: 'Paciente refiere episodios de cefalea occipital leve al despertar.',
        objective: 'Normotensa en consultorio: TA 130/80. Auscultación R1 y R2 normofonéticos. Buena entrada de aire bilateral.',
        assessment: 'HTA controlada con medicación actual.',
        plan: 'Continuar Enalapril 10mg 1 comp/día. Solicitar ecocardiograma y laboratorio completo.',
        prescriptions: [
          { medication: 'Enalapril 10mg (Lotrial)', dosage: '1 comprimido por la mañana', instructions: 'Tomar diariamente con agua' }
        ],
        labOrders: ['Hemograma completo', 'Glucemia', 'Uremia', 'Perfil lipídico', 'Ecocardiograma doppler']
      }
    ];

    const whatsappMessages: WhatsAppMessage[] = [
      {
        id: 'm1',
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'patient',
        text: 'Hola buenas tardes, quería pedir un turno con el médico por favor.',
        timestamp: new Date(now - 7500000).toISOString(),
        intent: 'ask_availability'
      },
      {
        id: 'm2',
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'assistant',
        text: '¡Hola Roberto! 👋 Soy la Secretaria Virtual del *Dr. Mauro González*. Con gusto te ayudo a agendar tu turno.\n\nPara hoy tengo disponibles los siguientes horarios:\n• *10:30 hs*\n• *14:00 hs*\n• *16:30 hs*\n\n¿Cuál te queda más conveniente?',
        timestamp: new Date(now - 7400000).toISOString(),
        intent: 'offer_slots',
        metadata: { offeredDate: todayStr }
      },
      {
        id: 'm3',
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'patient',
        text: 'El de las 10:30 hs me viene perfecto.',
        timestamp: new Date(now - 7300000).toISOString(),
        intent: 'select_slot'
      },
      {
        id: 'm4',
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'assistant',
        text: 'Excelente. Para completar la reserva y dejarle al Dr. Mauro González tu ficha lista, ¿podrías indicarme brevemente el motivo de tu consulta, si tenés síntomas (fiebre, dolor, etc.) y tu obra social?',
        timestamp: new Date(now - 7280000).toISOString(),
        intent: 'request_triage'
      },
      {
        id: 'm5',
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'patient',
        text: 'Tengo fiebre 38.2, dolor de garganta y tos desde hace 3 días. Mi obra social es Swiss Medical.',
        timestamp: new Date(now - 7200000).toISOString(),
        intent: 'triage_answer'
      },
      {
        id: 'm6',
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'assistant',
        text: '¡Listo Roberto! Quedaste agendado para hoy a las *10:30 hs* con el *Dr. Mauro González* en 3 de Febrero 533, E3109 Viale, Entre Ríos.\n\nLe informé al Dr. sobre tus síntomas para que tenga tu ficha lista al ingresar. Te esperamos 5 minutos antes.',
        timestamp: new Date(now - 7180000).toISOString(),
        intent: 'confirm_booking'
      }
    ];

    return {
      doctorConfig: createDefaultConfig(),
      users: createDefaultUsers(),
      patients,
      appointments,
      clinicalRecords,
      whatsappMessages,
      auditLogs: []
    };
  }

  private repairIntegrity(): boolean {
    let changed = false;
    for (const appt of this.db.appointments) {
      const hasValidPatient = Boolean(appt.patientId && this.db.patients.some(p => p.id === appt.patientId));
      if (!hasValidPatient) {
        const resolved = this.findOrCreatePatientInternal({
          name: appt.patientName || 'Paciente sin nombre',
          phone: appt.patientPhone || '',
          dni: appt.patientDni,
          insuranceProvider: appt.insuranceProvider
        });
        appt.patientId = resolved.id;
        changed = true;
      }
    }
    return changed;
  }

  private findOrCreatePatientInternal(input: {
    patientId?: string;
    name: string;
    phone: string;
    dni?: string;
    insuranceProvider?: string;
  }): Patient {
    if (input.patientId) {
      const byId = this.getPatientById(input.patientId);
      if (byId) return byId;
    }

    if (input.phone) {
      const byPhone = this.getPatientByPhone(input.phone);
      if (byPhone) return byPhone;
    }

    const normalized = normalizePhone(input.phone) || input.phone;
    const newPatient: Patient = {
      id: `p_${crypto.randomUUID()}`,
      name: input.name.trim(),
      phone: normalized,
      dni: input.dni?.trim() || 'En trámite',
      insuranceProvider: input.insuranceProvider?.trim() || 'Particular',
      insuranceNumber: '-',
      createdAt: new Date().toISOString()
    };
    this.db.patients.push(newPatient);
    return newPatient;
  }

  public save() {
    this.ensureDir();
    const payload = JSON.stringify(this.db, null, 2);
    const tmpFile = `${this.dbFile}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmpFile, payload, 'utf-8');
      fs.renameSync(tmpFile, this.dbFile);
    } catch {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {
        // ignore cleanup error
      }
      fs.writeFileSync(this.dbFile, payload, 'utf-8');
    }
  }

  public resetData(): DatabaseSchema {
    this.db = this.buildDefaultData();
    this.save();
    return this.db;
  }

  // Users & Auth
  public getUserByEmail(email: string): StoredUser | undefined {
    const clean = email.trim().toLowerCase();
    return this.db.users.find(u => u.email.toLowerCase() === clean && u.active);
  }

  public getUserById(id: string): StoredUser | undefined {
    return this.db.users.find(u => u.id === id && u.active);
  }

  public getPublicUsers(): AuthUser[] {
    return this.db.users
      .filter(u => u.active)
      .map(u => ({
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
        licenseNumber: u.licenseNumber
      }));
  }

  // Audit Logs
  public addAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
    const log: AuditLogEntry = {
      ...entry,
      id: `aud_${crypto.randomUUID()}`,
      timestamp: new Date().toISOString()
    };
    this.db.auditLogs.push(log);
    if (this.db.auditLogs.length > 1000) {
      this.db.auditLogs = this.db.auditLogs.slice(-1000);
    }
    this.save();
    return log;
  }

  public getAuditLogs(limit = 50): AuditLogEntry[] {
    return [...this.db.auditLogs]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, Math.max(1, Math.min(limit, 500)));
  }

  // Config
  public getConfig(): DoctorConfig {
    return this.db.doctorConfig;
  }

  public updateConfig(config: Partial<DoctorConfig>): DoctorConfig {
    this.db.doctorConfig = { ...this.db.doctorConfig, ...config };
    this.save();
    return this.db.doctorConfig;
  }

  // Patients
  public getPatients(): Patient[] {
    return [...this.db.patients];
  }

  public getPatientById(id: string): Patient | undefined {
    return this.db.patients.find(p => p.id === id);
  }

  public getPatientByPhone(phone: string): Patient | undefined {
    return this.db.patients.find(p => phonesMatch(p.phone, phone));
  }

  public findOrCreatePatient(input: {
    patientId?: string;
    name: string;
    phone: string;
    dni?: string;
    insuranceProvider?: string;
  }): Patient {
    const beforeCount = this.db.patients.length;
    const patient = this.findOrCreatePatientInternal(input);
    if (this.db.patients.length > beforeCount) {
      this.save();
    }
    return patient;
  }

  public createPatient(patientData: Omit<Patient, 'id' | 'createdAt'>): Patient {
    const newPatient: Patient = {
      ...patientData,
      phone: normalizePhone(patientData.phone) || patientData.phone,
      id: `p_${crypto.randomUUID()}`,
      createdAt: new Date().toISOString()
    };
    this.db.patients.push(newPatient);
    this.save();
    return newPatient;
  }

  public updatePatient(id: string, patientData: Partial<Patient>): Patient | null {
    const idx = this.db.patients.findIndex(p => p.id === id);
    if (idx === -1) return null;
    const nextPhone = patientData.phone !== undefined
      ? (normalizePhone(patientData.phone) || patientData.phone)
      : this.db.patients[idx].phone;
    this.db.patients[idx] = {
      ...this.db.patients[idx],
      ...patientData,
      phone: nextPhone
    };
    this.save();
    return this.db.patients[idx];
  }

  // Appointments
  public getAppointments(): Appointment[] {
    return [...this.db.appointments].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }

  public getAppointmentById(id: string): Appointment | undefined {
    return this.db.appointments.find(a => a.id === id);
  }

  public getAppointmentsDueFor24hReminder(todayStr = getTodayDateStr()): Appointment[] {
    const targetDate = addDaysToDateStr(todayStr, 1);
    return this.getAppointments().filter(
      a => a.date === targetDate && a.status === 'confirmed' && !a.reminder24hSentAt
    );
  }

  public createAppointment(apptData: Omit<Appointment, 'id' | 'createdAt'>): Appointment {
    const newAppt: Appointment = {
      ...apptData,
      patientPhone: normalizePhone(apptData.patientPhone) || apptData.patientPhone,
      id: `a_${crypto.randomUUID()}`,
      createdAt: new Date().toISOString()
    };
    this.db.appointments.push(newAppt);
    this.save();
    return newAppt;
  }

  public updateAppointment(id: string, apptData: Partial<Appointment>): Appointment | null {
    const idx = this.db.appointments.findIndex(a => a.id === id);
    if (idx === -1) return null;
    this.db.appointments[idx] = { ...this.db.appointments[idx], ...apptData };
    this.save();
    return this.db.appointments[idx];
  }

  public deleteAppointment(id: string): boolean {
    const initialLen = this.db.appointments.length;
    this.db.appointments = this.db.appointments.filter(a => a.id !== id);
    if (this.db.appointments.length < initialLen) {
      this.save();
      return true;
    }
    return false;
  }

  // Clinical Records
  public getClinicalRecords(patientId?: string): ClinicalRecord[] {
    const list = patientId
      ? this.db.clinicalRecords.filter(cr => cr.patientId === patientId)
      : [...this.db.clinicalRecords];
    return list.sort((a, b) => b.date.localeCompare(a.date));
  }

  public createClinicalRecord(recordData: Omit<ClinicalRecord, 'id'>): ClinicalRecord {
    const newRecord: ClinicalRecord = {
      ...recordData,
      id: `cr_${crypto.randomUUID()}`
    };
    this.db.clinicalRecords.push(newRecord);
    this.save();
    return newRecord;
  }

  // WhatsApp Messages
  public getMessages(phone?: string): WhatsAppMessage[] {
    const filtered = phone
      ? this.db.whatsappMessages.filter(m => phonesMatch(m.patientPhone, phone))
      : [...this.db.whatsappMessages];
    return filtered.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  public addMessage(msg: Omit<WhatsAppMessage, 'id'>): WhatsAppMessage {
    const newMsg: WhatsAppMessage = {
      ...msg,
      patientPhone: normalizePhone(msg.patientPhone) || msg.patientPhone,
      id: `m_${crypto.randomUUID()}`
    };
    this.db.whatsappMessages.push(newMsg);
    this.save();
    return newMsg;
  }
}

export const db = new Database();
