import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  Appointment,
  AuditLogEntry,
  AuthUser,
  Clinic,
  ClinicalRecord,
  DoctorConfig,
  Patient,
  ReminderJob,
  UserRole,
  WhatsAppMessage
} from '../src/types/index.js';
import { addDaysToDateStr, getTodayDateStr, normalizePhone, phonesMatch } from '../src/utils/dateTime.js';
import { hashPassword } from './security.js';
import { decryptField, encryptField } from './cryptoField.js';
import { getEnvConfig } from './env.js';
import {
  AuditVerifyResult,
  ConflictError,
  DataRepository,
  PasswordResetRecord,
  PatientExportBundle,
  SessionRecord,
  StoredUserRecord
} from './repository.js';

interface MembershipRecord {
  id: string;
  userId: string;
  clinicId: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
}

interface ProcessedWebhookRecord {
  clinicId: string;
  externalMessageId: string;
  processedAt: string;
}

export interface JsonDatabaseSchema {
  clinics: Clinic[];
  users: StoredUserRecord[];
  memberships: MembershipRecord[];
  sessions: SessionRecord[];
  passwordResets: PasswordResetRecord[];
  patients: Patient[];
  appointments: Appointment[];
  clinicalRecords: ClinicalRecord[];
  whatsappMessages: WhatsAppMessage[];
  processedWebhookIds: ProcessedWebhookRecord[];
  reminderJobs: ReminderJob[];
  auditLogs: AuditLogEntry[];
}

export const DEFAULT_CLINIC_ID = '00000000-0000-4000-8000-000000000001';
const DEFAULT_DB_FILE = path.resolve(process.cwd(), 'server', 'data', 'db.json');

function computeAuditHash(prevHash: string, entry: Omit<AuditLogEntry, 'hash'>): string {
  const canonical = JSON.stringify({
    id: entry.id,
    clinicId: entry.clinicId,
    timestamp: entry.timestamp,
    userId: entry.userId,
    userEmail: entry.userEmail,
    role: entry.role,
    action: entry.action,
    resource: entry.resource,
    resourceId: entry.resourceId || null,
    metadata: entry.metadata || null,
    prevHash
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function computeClinicalHash(record: Omit<ClinicalRecord, 'contentHash'>): string {
  const canonical = JSON.stringify({
    id: record.id,
    clinicId: record.clinicId,
    patientId: record.patientId,
    folioNumber: record.folioNumber,
    date: record.date,
    diagnosis: record.diagnosis,
    diagnosisCode: record.diagnosisCode || null,
    subjective: record.subjective || null,
    objective: record.objective || null,
    assessment: record.assessment || null,
    plan: record.plan || null,
    prescriptions: record.prescriptions,
    labOrders: record.labOrders,
    amendsRecordId: record.amendsRecordId || null,
    createdAt: record.createdAt || null
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function createDefaultClinic(): Clinic {
  const nowIso = new Date().toISOString();
  return {
    id: DEFAULT_CLINIC_ID,
    slug: 'consultorio-viale',
    plan: 'pilot',
    monthlyMessageLimit: 1500,
    active: true,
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
    whatsappBotActive: true,
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

function buildInitialUsersAndMemberships(): { users: StoredUserRecord[]; memberships: MembershipRecord[] } {
  const env = getEnvConfig();
  const nowIso = new Date().toISOString();

  // En modo producción sin demo, solo se crea admin si ADMIN_PASSWORD está definida explícitamente
  if (!env.enableDemoMode) {
    if (!env.adminPassword) {
      return { users: [], memberships: [] };
    }
    const adminId = '00000000-0000-4000-8000-000000000101';
    return {
      users: [
        {
          id: adminId,
          clinicId: DEFAULT_CLINIC_ID,
          email: env.adminEmail,
          name: 'Dr. Mauro González',
          role: 'doctor',
          licenseNumber: 'MP 10906',
          passwordHash: hashPassword(env.adminPassword),
          mfaEnabled: false,
          failedLoginAttempts: 0,
          active: true,
          createdAt: nowIso
        }
      ],
      memberships: [
        {
          id: `mem_${crypto.randomUUID()}`,
          userId: adminId,
          clinicId: DEFAULT_CLINIC_ID,
          role: 'doctor',
          active: true,
          createdAt: nowIso
        }
      ]
    };
  }

  const docId = '00000000-0000-4000-8000-000000000101';
  const secId = '00000000-0000-4000-8000-000000000102';

  return {
    users: [
      {
        id: docId,
        clinicId: DEFAULT_CLINIC_ID,
        email: env.adminEmail || 'dr.gonzalez@medisecretaria.ai',
        name: 'Dr. Mauro González',
        role: 'doctor',
        licenseNumber: 'MP 10906',
        passwordHash: hashPassword(env.adminPassword || 'MediPro2026!'),
        mfaEnabled: false,
        failedLoginAttempts: 0,
        active: true,
        createdAt: nowIso
      },
      {
        id: secId,
        clinicId: DEFAULT_CLINIC_ID,
        email: 'secretaria@medisecretaria.ai',
        name: 'Secretaría Consultorio',
        role: 'secretary',
        passwordHash: hashPassword(env.secretaryPassword || 'Secre2026!'),
        mfaEnabled: false,
        failedLoginAttempts: 0,
        active: true,
        createdAt: nowIso
      }
    ],
    memberships: [
      { id: `mem_${crypto.randomUUID()}`, userId: docId, clinicId: DEFAULT_CLINIC_ID, role: 'doctor', active: true, createdAt: nowIso },
      { id: `mem_${crypto.randomUUID()}`, userId: secId, clinicId: DEFAULT_CLINIC_ID, role: 'secretary', active: true, createdAt: nowIso }
    ]
  };
}

export class JsonRepository implements DataRepository {
  public readonly engine = 'json-atomic' as const;
  private db: JsonDatabaseSchema;
  private dbFile: string;
  private encryptionKeyOverride?: string;

  constructor(filePath?: string, encryptionKeyOverride?: string) {
    this.dbFile = filePath || process.env.DB_FILE_PATH || DEFAULT_DB_FILE;
    this.encryptionKeyOverride = encryptionKeyOverride;
    this.ensureDir();

    if (fs.existsSync(this.dbFile)) {
      try {
        const raw = fs.readFileSync(this.dbFile, 'utf-8');
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        this.db = this.hydrateFromRaw(parsed);
      } catch (err) {
        console.error('Error reading JSON repository, initializing clean state:', err);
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

  private encryptPatientForStorage(patient: Patient): Patient {
    return {
      ...patient,
      allergies: encryptField(patient.allergies, this.encryptionKeyOverride),
      medicalHistory: encryptField(patient.medicalHistory, this.encryptionKeyOverride)
    };
  }

  private decryptPatientForRead(patient: Patient): Patient {
    return {
      ...patient,
      allergies: decryptField(patient.allergies, this.encryptionKeyOverride),
      medicalHistory: decryptField(patient.medicalHistory, this.encryptionKeyOverride)
    };
  }

  private encryptRecordForStorage(record: ClinicalRecord): ClinicalRecord {
    return {
      ...record,
      diagnosis: encryptField(record.diagnosis, this.encryptionKeyOverride) || record.diagnosis,
      subjective: encryptField(record.subjective, this.encryptionKeyOverride),
      objective: encryptField(record.objective, this.encryptionKeyOverride),
      assessment: encryptField(record.assessment, this.encryptionKeyOverride),
      plan: encryptField(record.plan, this.encryptionKeyOverride)
    };
  }

  private decryptRecordForRead(record: ClinicalRecord): ClinicalRecord {
    return {
      ...record,
      diagnosis: decryptField(record.diagnosis, this.encryptionKeyOverride) || record.diagnosis,
      subjective: decryptField(record.subjective, this.encryptionKeyOverride),
      objective: decryptField(record.objective, this.encryptionKeyOverride),
      assessment: decryptField(record.assessment, this.encryptionKeyOverride),
      plan: decryptField(record.plan, this.encryptionKeyOverride)
    };
  }

  /**
   * Migra automáticamente db.json antiguo (sin multi-tenancy) al formato actual.
   */
  private hydrateFromRaw(raw: Record<string, unknown>): JsonDatabaseSchema {
    let changed = false;
    const defaults = this.buildDefaultData();

    let clinics: Clinic[];
    if (Array.isArray(raw.clinics) && raw.clinics.length > 0) {
      clinics = raw.clinics as Clinic[];
    } else if (raw.doctorConfig && typeof raw.doctorConfig === 'object') {
      const base = createDefaultClinic();
      clinics = [{ ...base, ...(raw.doctorConfig as DoctorConfig) }];
      changed = true;
    } else {
      clinics = defaults.clinics;
      changed = true;
    }

    const defaultClinicId = clinics[0].id;

    let users: StoredUserRecord[];
    let memberships: MembershipRecord[];
    if (Array.isArray(raw.users) && raw.users.length > 0) {
      users = (raw.users as Array<Partial<StoredUserRecord>>).map(u => {
        if (u.mfaEnabled === undefined || u.failedLoginAttempts === undefined || !u.clinicId) {
          changed = true;
        }
        return {
          id: u.id || `u_${crypto.randomUUID()}`,
          clinicId: u.clinicId || defaultClinicId,
          email: u.email || '',
          name: u.name || 'Usuario',
          role: (u.role as UserRole) || 'secretary',
          licenseNumber: u.licenseNumber,
          passwordHash: u.passwordHash || '',
          mfaSecret: u.mfaSecret,
          mfaEnabled: Boolean(u.mfaEnabled),
          mustChangePassword: Boolean(u.mustChangePassword),
          failedLoginAttempts: Number(u.failedLoginAttempts) || 0,
          lockedUntil: u.lockedUntil,
          active: u.active !== false,
          createdAt: u.createdAt || new Date().toISOString()
        };
      });

      if (Array.isArray(raw.memberships) && raw.memberships.length > 0) {
        memberships = raw.memberships as MembershipRecord[];
      } else {
        memberships = users.map(u => ({
          id: `mem_${crypto.randomUUID()}`,
          userId: u.id,
          clinicId: u.clinicId,
          role: u.role,
          active: u.active,
          createdAt: u.createdAt
        }));
        changed = true;
      }
    } else {
      users = defaults.users;
      memberships = defaults.memberships;
      changed = true;
    }

    const patients = (Array.isArray(raw.patients) ? raw.patients : defaults.patients).map((p: Partial<Patient>) => {
      if (!p.clinicId) changed = true;
      return {
        ...p,
        clinicId: p.clinicId || defaultClinicId
      } as Patient;
    });

    const appointments = (Array.isArray(raw.appointments) ? raw.appointments : defaults.appointments).map((a: Partial<Appointment>) => {
      if (!a.clinicId) changed = true;
      return {
        ...a,
        clinicId: a.clinicId || defaultClinicId
      } as Appointment;
    });

    const clinicalRecords = (Array.isArray(raw.clinicalRecords) ? raw.clinicalRecords : defaults.clinicalRecords).map(
      (cr: Partial<ClinicalRecord>, idx: number) => {
        if (!cr.clinicId || cr.folioNumber === undefined) changed = true;
        return {
          ...cr,
          clinicId: cr.clinicId || defaultClinicId,
          folioNumber: cr.folioNumber ?? idx + 1,
          prescriptions: Array.isArray(cr.prescriptions) ? cr.prescriptions : [],
          labOrders: Array.isArray(cr.labOrders) ? cr.labOrders : []
        } as ClinicalRecord;
      }
    );

    const whatsappMessages = (Array.isArray(raw.whatsappMessages) ? raw.whatsappMessages : defaults.whatsappMessages).map(
      (m: Partial<WhatsAppMessage>) => {
        if (!m.clinicId) changed = true;
        return {
          ...m,
          clinicId: m.clinicId || defaultClinicId
        } as WhatsAppMessage;
      }
    );

    const schema: JsonDatabaseSchema = {
      clinics,
      users,
      memberships,
      sessions: Array.isArray(raw.sessions) ? (raw.sessions as SessionRecord[]) : [],
      passwordResets: Array.isArray(raw.passwordResets) ? (raw.passwordResets as PasswordResetRecord[]) : [],
      patients,
      appointments,
      clinicalRecords,
      whatsappMessages,
      processedWebhookIds: Array.isArray(raw.processedWebhookIds) ? (raw.processedWebhookIds as ProcessedWebhookRecord[]) : [],
      reminderJobs: Array.isArray(raw.reminderJobs) ? (raw.reminderJobs as ReminderJob[]) : [],
      auditLogs: Array.isArray(raw.auditLogs) ? (raw.auditLogs as AuditLogEntry[]) : []
    };

    this.db = schema;
    if (changed) {
      this.save();
    }
    return this.db;
  }

  private buildDefaultData(clinicId = DEFAULT_CLINIC_ID): JsonDatabaseSchema {
    const now = Date.now();
    const todayStr = getTodayDateStr();
    const tomorrowStr = addDaysToDateStr(todayStr, 1);
    const clinic = createDefaultClinic();
    clinic.id = clinicId;

    const { users, memberships } = buildInitialUsersAndMemberships();

    const seedPatients: Patient[] = [
      {
        id: 'p1',
        clinicId,
        name: 'María Laura Gómez',
        phone: '+5491154228910',
        dni: '34.582.119',
        insuranceProvider: 'OSDE 310',
        insuranceNumber: '21-394810-02',
        birthDate: '1988-04-12',
        allergies: 'Penicilina',
        medicalHistory: 'Hipertensión leve tratada con Enalapril 10mg',
        consent: { clinicalDataAccepted: true, whatsappOptIn: true, consentedAt: new Date(now - 20 * 86400000).toISOString(), channel: 'presencial' },
        createdAt: new Date(now - 20 * 86400000).toISOString()
      },
      {
        id: 'p2',
        clinicId,
        name: 'Roberto Fernández',
        phone: '+5491168124490',
        dni: '28.910.450',
        insuranceProvider: 'Swiss Medical',
        insuranceNumber: 'SM-884920',
        birthDate: '1981-09-25',
        allergies: 'Ninguna conocida',
        medicalHistory: 'Sin antecedentes de relevancia',
        consent: { clinicalDataAccepted: true, whatsappOptIn: true, consentedAt: new Date(now - 15 * 86400000).toISOString(), channel: 'whatsapp' },
        createdAt: new Date(now - 15 * 86400000).toISOString()
      },
      {
        id: 'p3',
        clinicId,
        name: 'Valeria Rossi',
        phone: '+5491133091182',
        dni: '40.129.833',
        insuranceProvider: 'Galeno',
        insuranceNumber: 'GAL-551928',
        birthDate: '1997-11-03',
        allergies: 'Sulfa',
        medicalHistory: 'Asma bronquial con salbutamol a demanda',
        consent: { clinicalDataAccepted: true, whatsappOptIn: true, consentedAt: new Date(now - 5 * 86400000).toISOString(), channel: 'presencial' },
        createdAt: new Date(now - 5 * 86400000).toISOString()
      },
      {
        id: 'p4',
        clinicId,
        name: 'Esteban Quiroga',
        phone: '+5491140992211',
        dni: '31.402.991',
        insuranceProvider: 'Particular',
        insuranceNumber: '-',
        birthDate: '1985-06-18',
        allergies: 'Ninguna',
        medicalHistory: 'Chequeo preventivo anual',
        consent: { clinicalDataAccepted: true, whatsappOptIn: true, consentedAt: new Date(now - 2 * 86400000).toISOString(), channel: 'presencial' },
        createdAt: new Date(now - 2 * 86400000).toISOString()
      }
    ];
    const patients: Patient[] = seedPatients.map(p => this.encryptPatientForStorage(p));

    const appointments: Appointment[] = [
      {
        id: 'a1',
        clinicId,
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
        clinicId,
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
        clinicId,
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
        clinicId,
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
        clinicId,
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

    const seedRecordBase: Omit<ClinicalRecord, 'contentHash'> = {
      id: 'cr1',
      clinicId,
      patientId: 'p1',
      appointmentId: 'a1',
      folioNumber: 1,
      authorName: 'Dr. Mauro González',
      authorLicense: 'MP 10906',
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
      labOrders: ['Hemograma completo', 'Glucemia', 'Uremia', 'Perfil lipídico', 'Ecocardiograma doppler'],
      createdAt: new Date(now - 3600000).toISOString()
    };

    const clinicalRecords: ClinicalRecord[] = [
      this.encryptRecordForStorage({
        ...seedRecordBase,
        contentHash: computeClinicalHash(seedRecordBase)
      })
    ];

    const whatsappMessages: WhatsAppMessage[] = [
      {
        id: 'm1',
        clinicId,
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'patient',
        text: 'Hola buenas tardes, quería pedir un turno con el médico por favor.',
        timestamp: new Date(now - 7500000).toISOString(),
        intent: 'ask_availability'
      },
      {
        id: 'm2',
        clinicId,
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'assistant',
        text: '¡Hola Roberto! 👋 Soy la Secretaria Virtual del *Dr. Mauro González*. Con gusto te ayudo a agendar tu turno.\n\nPara hoy tengo disponibles los siguientes horarios:\n• *10:30 hs*\n• *14:00 hs*\n• *16:30 hs*\n\n¿Cuál te queda más conveniente?',
        timestamp: new Date(now - 7400000).toISOString(),
        intent: 'offer_slots',
        deliveryStatus: 'simulated',
        metadata: { offeredDate: todayStr }
      },
      {
        id: 'm3',
        clinicId,
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'patient',
        text: 'El de las 10:30 hs me viene perfecto.',
        timestamp: new Date(now - 7300000).toISOString(),
        intent: 'select_slot'
      },
      {
        id: 'm4',
        clinicId,
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'assistant',
        text: 'Excelente. Para completar la reserva y dejarle al Dr. Mauro González tu ficha lista, ¿podrías indicarme brevemente el motivo de tu consulta, si tenés síntomas (fiebre, dolor, etc.) y tu obra social?',
        timestamp: new Date(now - 7280000).toISOString(),
        intent: 'request_triage',
        deliveryStatus: 'simulated'
      },
      {
        id: 'm5',
        clinicId,
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'patient',
        text: 'Tengo fiebre 38.2, dolor de garganta y tos desde hace 3 días. Mi obra social es Swiss Medical.',
        timestamp: new Date(now - 7200000).toISOString(),
        intent: 'triage_answer'
      },
      {
        id: 'm6',
        clinicId,
        patientPhone: '+5491168124490',
        patientName: 'Roberto Fernández',
        sender: 'assistant',
        text: '¡Listo Roberto! Quedaste agendado para hoy a las *10:30 hs* con el *Dr. Mauro González* en 3 de Febrero 533, E3109 Viale, Entre Ríos.\n\nLe informé al Dr. sobre tus síntomas para que tenga tu ficha lista al ingresar. Te esperamos 5 minutos antes.',
        timestamp: new Date(now - 7180000).toISOString(),
        intent: 'confirm_booking',
        deliveryStatus: 'simulated'
      }
    ];

    return {
      clinics: [clinic],
      users,
      memberships,
      sessions: [],
      passwordResets: [],
      patients,
      appointments,
      clinicalRecords,
      whatsappMessages,
      processedWebhookIds: [],
      reminderJobs: [],
      auditLogs: []
    };
  }

  public getRawFilePath(): string {
    return this.dbFile;
  }

  private save() {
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
        // ignore
      }
      fs.writeFileSync(this.dbFile, payload, 'utf-8');
    }
  }

  // --- Clinics ---
  public async getDefaultClinicId(): Promise<string> {
    return this.db.clinics[0]?.id || DEFAULT_CLINIC_ID;
  }

  public async getClinic(clinicId: string): Promise<Clinic | undefined> {
    return this.db.clinics.find(c => c.id === clinicId);
  }

  public async getClinicByWhatsappPhoneNumberId(phoneNumberId: string): Promise<Clinic | undefined> {
    if (!phoneNumberId) return undefined;
    return this.db.clinics.find(c => c.whatsappPhoneNumberId === phoneNumberId && c.active);
  }

  public async createClinic(data: Omit<Clinic, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Clinic> {
    const nowIso = new Date().toISOString();
    const clinic: Clinic = {
      ...data,
      id: data.id || crypto.randomUUID(),
      createdAt: nowIso,
      updatedAt: nowIso
    };
    this.db.clinics.push(clinic);
    this.save();
    return clinic;
  }

  public async updateClinicConfig(clinicId: string, patch: Partial<DoctorConfig>): Promise<Clinic | null> {
    const idx = this.db.clinics.findIndex(c => c.id === clinicId);
    if (idx === -1) return null;
    this.db.clinics[idx] = {
      ...this.db.clinics[idx],
      ...patch,
      updatedAt: new Date().toISOString()
    };
    this.save();
    return this.db.clinics[idx];
  }

  // --- Users, Sessions, MFA & Password Resets ---
  public async getUserByEmail(email: string): Promise<StoredUserRecord | undefined> {
    const clean = email.trim().toLowerCase();
    return this.db.users.find(u => u.email.toLowerCase() === clean);
  }

  public async getUserById(id: string): Promise<StoredUserRecord | undefined> {
    return this.db.users.find(u => u.id === id);
  }

  public async getUsersForClinic(clinicId: string): Promise<AuthUser[]> {
    const clinicMembers = this.db.memberships.filter(m => m.clinicId === clinicId);
    return clinicMembers
      .map(m => {
        const user = this.db.users.find(u => u.id === m.userId);
        if (!user) return null;
        return {
          id: user.id,
          clinicId: m.clinicId,
          email: user.email,
          name: user.name,
          role: m.role,
          licenseNumber: user.licenseNumber,
          mfaEnabled: user.mfaEnabled,
          mustChangePassword: user.mustChangePassword,
          active: user.active && m.active
        } as AuthUser;
      })
      .filter((u): u is AuthUser => u !== null);
  }

  public async createUserForClinic(
    clinicId: string,
    input: {
      email: string;
      name: string;
      role: UserRole;
      licenseNumber?: string;
      passwordHash: string;
      mustChangePassword?: boolean;
    }
  ): Promise<AuthUser> {
    const existing = await this.getUserByEmail(input.email);
    if (existing) {
      throw new ConflictError('Ya existe un usuario registrado con ese correo electrónico.');
    }

    const nowIso = new Date().toISOString();
    const userId = `u_${crypto.randomUUID()}`;
    const stored: StoredUserRecord = {
      id: userId,
      clinicId,
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      role: input.role,
      licenseNumber: input.licenseNumber?.trim(),
      passwordHash: input.passwordHash,
      mfaEnabled: false,
      mustChangePassword: Boolean(input.mustChangePassword),
      failedLoginAttempts: 0,
      active: true,
      createdAt: nowIso
    };
    this.db.users.push(stored);
    this.db.memberships.push({
      id: `mem_${crypto.randomUUID()}`,
      userId,
      clinicId,
      role: input.role,
      active: true,
      createdAt: nowIso
    });
    this.save();

    return {
      id: stored.id,
      clinicId,
      email: stored.email,
      name: stored.name,
      role: stored.role,
      licenseNumber: stored.licenseNumber,
      mfaEnabled: false,
      mustChangePassword: stored.mustChangePassword,
      active: true
    };
  }

  public async updateUserInClinic(
    clinicId: string,
    userId: string,
    patch: Partial<Pick<StoredUserRecord, 'name' | 'role' | 'licenseNumber' | 'active'>>
  ): Promise<AuthUser | null> {
    const membership = this.db.memberships.find(m => m.clinicId === clinicId && m.userId === userId);
    const user = this.db.users.find(u => u.id === userId);
    if (!membership || !user) return null;

    if (patch.name !== undefined) user.name = patch.name.trim();
    if (patch.licenseNumber !== undefined) user.licenseNumber = patch.licenseNumber.trim();
    if (patch.role !== undefined) {
      user.role = patch.role;
      membership.role = patch.role;
    }
    if (patch.active !== undefined) {
      user.active = patch.active;
      membership.active = patch.active;
      if (!patch.active) {
        await this.revokeAllUserSessions(userId);
      }
    }

    this.save();
    return {
      id: user.id,
      clinicId,
      email: user.email,
      name: user.name,
      role: membership.role,
      licenseNumber: user.licenseNumber,
      mfaEnabled: user.mfaEnabled,
      mustChangePassword: user.mustChangePassword,
      active: user.active && membership.active
    };
  }

  public async updateUserPassword(userId: string, newHash: string, clearMustChange = true): Promise<void> {
    const user = this.db.users.find(u => u.id === userId);
    if (!user) return;
    user.passwordHash = newHash;
    if (clearMustChange) user.mustChangePassword = false;
    user.failedLoginAttempts = 0;
    user.lockedUntil = undefined;
    this.save();
  }

  public async recordLoginFailure(
    userId: string,
    maxAttempts = 5,
    lockMinutes = 15
  ): Promise<{ attempts: number; lockedUntil?: string }> {
    const user = this.db.users.find(u => u.id === userId);
    if (!user) return { attempts: 0 };
    user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
    if (user.failedLoginAttempts >= maxAttempts) {
      user.lockedUntil = new Date(Date.now() + lockMinutes * 60 * 1000).toISOString();
    }
    this.save();
    return { attempts: user.failedLoginAttempts, lockedUntil: user.lockedUntil };
  }

  public async resetLoginFailures(userId: string): Promise<void> {
    const user = this.db.users.find(u => u.id === userId);
    if (!user) return;
    if (user.failedLoginAttempts !== 0 || user.lockedUntil) {
      user.failedLoginAttempts = 0;
      user.lockedUntil = undefined;
      this.save();
    }
  }

  public async setUserMfa(userId: string, secret: string | null, enabled: boolean): Promise<void> {
    const user = this.db.users.find(u => u.id === userId);
    if (!user) return;
    user.mfaSecret = secret ?? undefined;
    user.mfaEnabled = enabled;
    this.save();
  }

  public async createSession(session: SessionRecord): Promise<void> {
    this.db.sessions.push(session);
    this.save();
  }

  public async isSessionValid(jti: string, userId: string, clinicId: string): Promise<boolean> {
    const session = this.db.sessions.find(s => s.jti === jti && s.userId === userId && s.clinicId === clinicId);
    if (!session || session.revokedAt) return false;
    if (new Date(session.expiresAt).getTime() <= Date.now()) return false;

    const user = this.db.users.find(u => u.id === userId);
    const membership = this.db.memberships.find(m => m.userId === userId && m.clinicId === clinicId);
    return Boolean(user?.active && membership?.active);
  }

  public async revokeSession(jti: string): Promise<void> {
    const session = this.db.sessions.find(s => s.jti === jti);
    if (session && !session.revokedAt) {
      session.revokedAt = new Date().toISOString();
      this.save();
    }
  }

  public async revokeAllUserSessions(userId: string, exceptJti?: string): Promise<void> {
    const nowIso = new Date().toISOString();
    let changed = false;
    for (const s of this.db.sessions) {
      if (s.userId === userId && s.jti !== exceptJti && !s.revokedAt) {
        s.revokedAt = nowIso;
        changed = true;
      }
    }
    if (changed) this.save();
  }

  public async createPasswordResetToken(userId: string, tokenHash: string, expiresAt: string): Promise<PasswordResetRecord> {
    const rec: PasswordResetRecord = {
      id: `pr_${crypto.randomUUID()}`,
      userId,
      tokenHash,
      expiresAt,
      createdAt: new Date().toISOString()
    };
    this.db.passwordResets.push(rec);
    this.save();
    return rec;
  }

  public async consumePasswordResetToken(tokenHash: string): Promise<PasswordResetRecord | null> {
    const rec = this.db.passwordResets.find(
      r => r.tokenHash === tokenHash && !r.usedAt && new Date(r.expiresAt).getTime() > Date.now()
    );
    if (!rec) return null;
    rec.usedAt = new Date().toISOString();
    this.save();
    return rec;
  }

  // --- Patients ---
  public async getPatients(clinicId: string): Promise<Patient[]> {
    return this.db.patients
      .filter(p => p.clinicId === clinicId)
      .map(p => this.decryptPatientForRead(p));
  }

  public async getPatientById(clinicId: string, id: string): Promise<Patient | undefined> {
    const found = this.db.patients.find(p => p.clinicId === clinicId && p.id === id);
    return found ? this.decryptPatientForRead(found) : undefined;
  }

  public async getPatientByPhone(clinicId: string, phone: string): Promise<Patient | undefined> {
    const found = this.db.patients.find(p => p.clinicId === clinicId && phonesMatch(p.phone, phone));
    return found ? this.decryptPatientForRead(found) : undefined;
  }

  public async findOrCreatePatient(
    clinicId: string,
    input: { patientId?: string; name: string; phone: string; dni?: string; insuranceProvider?: string }
  ): Promise<Patient> {
    if (input.patientId) {
      const byId = await this.getPatientById(clinicId, input.patientId);
      if (byId) return byId;
    }
    if (input.phone) {
      const byPhone = await this.getPatientByPhone(clinicId, input.phone);
      if (byPhone) return byPhone;
    }

    return this.createPatient(clinicId, {
      name: input.name.trim(),
      phone: normalizePhone(input.phone) || input.phone,
      dni: input.dni?.trim() || 'En trámite',
      insuranceProvider: input.insuranceProvider?.trim() || 'Particular',
      insuranceNumber: '-',
      consent: {
        clinicalDataAccepted: true,
        whatsappOptIn: true,
        consentedAt: new Date().toISOString(),
        channel: 'presencial'
      }
    });
  }

  public async createPatient(clinicId: string, data: Omit<Patient, 'id' | 'clinicId' | 'createdAt'>): Promise<Patient> {
    const plain: Patient = {
      ...data,
      clinicId,
      phone: normalizePhone(data.phone) || data.phone,
      id: `p_${crypto.randomUUID()}`,
      createdAt: new Date().toISOString()
    };
    this.db.patients.push(this.encryptPatientForStorage(plain));
    this.save();
    return plain;
  }

  public async updatePatient(clinicId: string, id: string, patch: Partial<Patient>): Promise<Patient | null> {
    const idx = this.db.patients.findIndex(p => p.clinicId === clinicId && p.id === id);
    if (idx === -1) return null;

    const currentPlain = this.decryptPatientForRead(this.db.patients[idx]);
    const nextPhone = patch.phone !== undefined
      ? (normalizePhone(patch.phone) || patch.phone)
      : currentPlain.phone;

    const updatedPlain: Patient = {
      ...currentPlain,
      ...patch,
      id: currentPlain.id,
      clinicId: currentPlain.clinicId,
      phone: nextPhone
    };

    this.db.patients[idx] = this.encryptPatientForStorage(updatedPlain);
    this.save();
    return updatedPlain;
  }

  public async exportPatientData(clinicId: string, id: string): Promise<PatientExportBundle | null> {
    const clinic = await this.getClinic(clinicId);
    const patient = await this.getPatientById(clinicId, id);
    if (!clinic || !patient) return null;

    const appointments = (await this.getAppointments(clinicId)).filter(a => a.patientId === patient.id);
    const clinicalRecords = await this.getClinicalRecords(clinicId, patient.id);
    const whatsappMessages = await this.getMessages(clinicId, patient.phone);

    return {
      exportedAt: new Date().toISOString(),
      clinic: {
        id: clinic.id,
        doctorName: clinic.doctorName,
        specialty: clinic.specialty,
        licenseNumber: clinic.licenseNumber,
        consultoryAddress: clinic.consultoryAddress
      },
      patient,
      appointments,
      clinicalRecords,
      whatsappMessages
    };
  }

  // --- Appointments ---
  public async getAppointments(clinicId: string): Promise<Appointment[]> {
    return this.db.appointments
      .filter(a => a.clinicId === clinicId)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }

  public async getAppointmentById(clinicId: string, id: string): Promise<Appointment | undefined> {
    return this.db.appointments.find(a => a.clinicId === clinicId && a.id === id);
  }

  public async getAppointmentsDueFor24hReminder(clinicId: string, todayStr: string): Promise<Appointment[]> {
    const targetDate = addDaysToDateStr(todayStr, 1);
    return (await this.getAppointments(clinicId)).filter(
      a => a.date === targetDate && a.status === 'confirmed' && !a.reminder24hSentAt
    );
  }

  public async createAppointment(
    clinicId: string,
    data: Omit<Appointment, 'id' | 'clinicId' | 'createdAt'>
  ): Promise<Appointment> {
    const conflict = this.db.appointments.some(
      a =>
        a.clinicId === clinicId &&
        a.date === data.date &&
        a.time === data.time &&
        a.status !== 'cancelled' &&
        a.status !== 'no_show'
    );
    if (conflict) {
      throw new ConflictError(`Ya existe un turno agendado el ${data.date} a las ${data.time} hs.`);
    }

    const newAppt: Appointment = {
      ...data,
      clinicId,
      patientPhone: normalizePhone(data.patientPhone) || data.patientPhone,
      id: `a_${crypto.randomUUID()}`,
      createdAt: new Date().toISOString()
    };
    this.db.appointments.push(newAppt);
    this.save();
    return newAppt;
  }

  public async updateAppointment(clinicId: string, id: string, patch: Partial<Appointment>): Promise<Appointment | null> {
    const idx = this.db.appointments.findIndex(a => a.clinicId === clinicId && a.id === id);
    if (idx === -1) return null;
    this.db.appointments[idx] = {
      ...this.db.appointments[idx],
      ...patch,
      id: this.db.appointments[idx].id,
      clinicId
    };
    this.save();
    return this.db.appointments[idx];
  }

  public async deleteAppointment(clinicId: string, id: string): Promise<boolean> {
    const initialLen = this.db.appointments.length;
    this.db.appointments = this.db.appointments.filter(a => !(a.clinicId === clinicId && a.id === id));
    if (this.db.appointments.length < initialLen) {
      this.save();
      return true;
    }
    return false;
  }

  // --- Clinical Records (Append-only) ---
  public async getClinicalRecords(clinicId: string, patientId?: string): Promise<ClinicalRecord[]> {
    const list = this.db.clinicalRecords
      .filter(cr => cr.clinicId === clinicId && (!patientId || cr.patientId === patientId))
      .map(cr => this.decryptRecordForRead(cr));
    return list.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.folioNumber || 0) - (a.folioNumber || 0);
    });
  }

  public async createClinicalRecord(
    clinicId: string,
    data: Omit<ClinicalRecord, 'id' | 'clinicId' | 'folioNumber' | 'contentHash' | 'createdAt'>
  ): Promise<ClinicalRecord> {
    const existingCount = this.db.clinicalRecords.filter(
      cr => cr.clinicId === clinicId && cr.patientId === data.patientId
    ).length;

    const baseRecord: Omit<ClinicalRecord, 'contentHash'> = {
      ...data,
      id: `cr_${crypto.randomUUID()}`,
      clinicId,
      folioNumber: existingCount + 1,
      createdAt: new Date().toISOString()
    };

    const fullPlain: ClinicalRecord = {
      ...baseRecord,
      contentHash: computeClinicalHash(baseRecord)
    };

    this.db.clinicalRecords.push(this.encryptRecordForStorage(fullPlain));
    this.save();
    return fullPlain;
  }

  // --- WhatsApp Messages & Webhook Deduplication ---
  public async getMessages(clinicId: string, phone?: string): Promise<WhatsAppMessage[]> {
    const filtered = this.db.whatsappMessages.filter(
      m => m.clinicId === clinicId && (!phone || phonesMatch(m.patientPhone, phone))
    );
    return filtered.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  public async addMessage(
    clinicId: string,
    msg: Omit<WhatsAppMessage, 'id' | 'clinicId'>
  ): Promise<WhatsAppMessage> {
    const newMsg: WhatsAppMessage = {
      ...msg,
      clinicId,
      patientPhone: normalizePhone(msg.patientPhone) || msg.patientPhone,
      id: `m_${crypto.randomUUID()}`
    };
    this.db.whatsappMessages.push(newMsg);
    this.save();
    return newMsg;
  }

  public async updateMessageDeliveryStatus(
    clinicId: string,
    externalMessageId: string,
    status: WhatsAppMessage['deliveryStatus'],
    failureReason?: string
  ): Promise<boolean> {
    const msg = this.db.whatsappMessages.find(
      m => m.clinicId === clinicId && m.externalMessageId === externalMessageId
    );
    if (!msg) return false;
    msg.deliveryStatus = status;
    if (failureReason) msg.failureReason = failureReason;
    this.save();
    return true;
  }

  public async getLastInboundMessageTimestamp(clinicId: string, phone: string): Promise<string | null> {
    const inbound = this.db.whatsappMessages
      .filter(m => m.clinicId === clinicId && m.sender === 'patient' && phonesMatch(m.patientPhone, phone))
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return inbound[0]?.timestamp || null;
  }

  public async hasProcessedWebhookMessage(clinicId: string, externalMessageId: string): Promise<boolean> {
    return this.db.processedWebhookIds.some(
      w => w.clinicId === clinicId && w.externalMessageId === externalMessageId
    );
  }

  public async markWebhookMessageProcessed(clinicId: string, externalMessageId: string): Promise<void> {
    if (await this.hasProcessedWebhookMessage(clinicId, externalMessageId)) return;
    this.db.processedWebhookIds.push({
      clinicId,
      externalMessageId,
      processedAt: new Date().toISOString()
    });
    this.save();
  }

  // --- Reminder Jobs Queue ---
  public async enqueueReminderJob(
    clinicId: string,
    input: { appointmentId: string; patientPhone: string; usedTemplate: boolean; maxAttempts?: number }
  ): Promise<ReminderJob> {
    const existing = this.db.reminderJobs.find(
      j => j.clinicId === clinicId && j.appointmentId === input.appointmentId && j.status !== 'dead_letter'
    );
    if (existing) return existing;

    const nowIso = new Date().toISOString();
    const job: ReminderJob = {
      id: `job_${crypto.randomUUID()}`,
      clinicId,
      appointmentId: input.appointmentId,
      patientPhone: normalizePhone(input.patientPhone) || input.patientPhone,
      status: 'pending',
      attempts: 0,
      maxAttempts: input.maxAttempts ?? 3,
      nextRetryAt: nowIso,
      usedTemplate: input.usedTemplate,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    this.db.reminderJobs.push(job);
    this.save();
    return job;
  }

  public async getDueReminderJobs(clinicId: string, nowIso: string): Promise<ReminderJob[]> {
    const nowMs = new Date(nowIso).getTime();
    return this.db.reminderJobs.filter(
      j =>
        j.clinicId === clinicId &&
        (j.status === 'pending' || j.status === 'failed') &&
        new Date(j.nextRetryAt).getTime() <= nowMs
    );
  }

  public async getReminderJobs(clinicId: string, limit = 50): Promise<ReminderJob[]> {
    return this.db.reminderJobs
      .filter(j => j.clinicId === clinicId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, limit);
  }

  public async updateReminderJob(clinicId: string, jobId: string, patch: Partial<ReminderJob>): Promise<ReminderJob | null> {
    const idx = this.db.reminderJobs.findIndex(j => j.clinicId === clinicId && j.id === jobId);
    if (idx === -1) return null;
    this.db.reminderJobs[idx] = {
      ...this.db.reminderJobs[idx],
      ...patch,
      updatedAt: new Date().toISOString()
    };
    this.save();
    return this.db.reminderJobs[idx];
  }

  // --- Audit Log Append-Only with Hash Chain ---
  public async addAuditLog(
    clinicId: string,
    entry: Omit<AuditLogEntry, 'id' | 'clinicId' | 'timestamp' | 'prevHash' | 'hash'>
  ): Promise<AuditLogEntry> {
    const clinicLogs = this.db.auditLogs.filter(l => l.clinicId === clinicId);
    const prevHash = clinicLogs.length > 0 ? clinicLogs[clinicLogs.length - 1].hash : 'GENESIS';

    const baseEntry: Omit<AuditLogEntry, 'hash'> = {
      ...entry,
      id: `aud_${crypto.randomUUID()}`,
      clinicId,
      timestamp: new Date().toISOString(),
      prevHash
    };

    const fullEntry: AuditLogEntry = {
      ...baseEntry,
      hash: computeAuditHash(prevHash, baseEntry)
    };

    // Append-only real: nunca se recorta ni sobrescribe
    this.db.auditLogs.push(fullEntry);
    this.save();
    return fullEntry;
  }

  public async getAuditLogs(clinicId: string, limit = 50): Promise<AuditLogEntry[]> {
    return this.db.auditLogs
      .filter(l => l.clinicId === clinicId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, Math.max(1, Math.min(limit, 500)));
  }

  public async verifyAuditChain(clinicId: string): Promise<AuditVerifyResult> {
    const clinicLogs = this.db.auditLogs.filter(l => l.clinicId === clinicId);
    let expectedPrev = 'GENESIS';

    for (const log of clinicLogs) {
      if (log.prevHash !== expectedPrev) {
        return { valid: false, total: clinicLogs.length, brokenAtId: log.id };
      }
      const { hash, ...rest } = log;
      const recomputed = computeAuditHash(expectedPrev, rest);
      if (hash !== recomputed) {
        return { valid: false, total: clinicLogs.length, brokenAtId: log.id };
      }
      expectedPrev = hash;
    }

    return { valid: true, total: clinicLogs.length };
  }

  // --- Demo Reset ---
  public async resetDemoData(clinicId: string): Promise<void> {
    const fresh = this.buildDefaultData(clinicId);
    this.db.clinics = [
      ...this.db.clinics.filter(c => c.id !== clinicId),
      ...fresh.clinics
    ];
    this.db.patients = [
      ...this.db.patients.filter(p => p.clinicId !== clinicId),
      ...fresh.patients
    ];
    this.db.appointments = [
      ...this.db.appointments.filter(a => a.clinicId !== clinicId),
      ...fresh.appointments
    ];
    this.db.clinicalRecords = [
      ...this.db.clinicalRecords.filter(cr => cr.clinicId !== clinicId),
      ...fresh.clinicalRecords
    ];
    this.db.whatsappMessages = [
      ...this.db.whatsappMessages.filter(m => m.clinicId !== clinicId),
      ...fresh.whatsappMessages
    ];
    this.db.reminderJobs = this.db.reminderJobs.filter(j => j.clinicId !== clinicId);
    this.save();
  }

  public async close(): Promise<void> {
    // Nothing to close on JSON repository
  }
}
