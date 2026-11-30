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

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export interface StoredUserRecord {
  id: string;
  clinicId: string;
  email: string;
  name: string;
  role: UserRole;
  licenseNumber?: string;
  passwordHash: string;
  mfaSecret?: string;
  mfaEnabled: boolean;
  mustChangePassword?: boolean;
  failedLoginAttempts: number;
  lockedUntil?: string;
  active: boolean;
  createdAt: string;
}

export interface SessionRecord {
  jti: string;
  userId: string;
  clinicId: string;
  expiresAt: string;
  revokedAt?: string;
  createdAt: string;
}

export interface PasswordResetRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt?: string;
  createdAt: string;
}

export interface AuditVerifyResult {
  valid: boolean;
  total: number;
  brokenAtId?: string;
}

export interface PatientExportBundle {
  exportedAt: string;
  clinic: Pick<Clinic, 'id' | 'doctorName' | 'specialty' | 'licenseNumber' | 'consultoryAddress'>;
  patient: Patient;
  appointments: Appointment[];
  clinicalRecords: ClinicalRecord[];
  whatsappMessages: WhatsAppMessage[];
}

export interface DataRepository {
  readonly engine: 'postgresql' | 'json-atomic';

  // Clinics & Config
  getDefaultClinicId(): Promise<string>;
  getClinic(clinicId: string): Promise<Clinic | undefined>;
  getClinicByWhatsappPhoneNumberId(phoneNumberId: string): Promise<Clinic | undefined>;
  createClinic(data: Omit<Clinic, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Clinic>;
  updateClinicConfig(clinicId: string, patch: Partial<DoctorConfig>): Promise<Clinic | null>;

  // Users, Sessions, MFA & Password Resets
  getUserByEmail(email: string): Promise<StoredUserRecord | undefined>;
  getUserById(id: string): Promise<StoredUserRecord | undefined>;
  getUsersForClinic(clinicId: string): Promise<AuthUser[]>;
  createUserForClinic(
    clinicId: string,
    input: {
      email: string;
      name: string;
      role: UserRole;
      licenseNumber?: string;
      passwordHash: string;
      mustChangePassword?: boolean;
    }
  ): Promise<AuthUser>;
  updateUserInClinic(
    clinicId: string,
    userId: string,
    patch: Partial<Pick<StoredUserRecord, 'name' | 'role' | 'licenseNumber' | 'active'>>
  ): Promise<AuthUser | null>;
  updateUserPassword(userId: string, newHash: string, clearMustChange?: boolean): Promise<void>;
  recordLoginFailure(userId: string, maxAttempts?: number, lockMinutes?: number): Promise<{ attempts: number; lockedUntil?: string }>;
  resetLoginFailures(userId: string): Promise<void>;
  setUserMfa(userId: string, secret: string | null, enabled: boolean): Promise<void>;

  createSession(session: SessionRecord): Promise<void>;
  isSessionValid(jti: string, userId: string, clinicId: string): Promise<boolean>;
  revokeSession(jti: string): Promise<void>;
  revokeAllUserSessions(userId: string, exceptJti?: string): Promise<void>;

  createPasswordResetToken(userId: string, tokenHash: string, expiresAt: string): Promise<PasswordResetRecord>;
  consumePasswordResetToken(tokenHash: string): Promise<PasswordResetRecord | null>;

  // Patients (strictly clinic-scoped)
  getPatients(clinicId: string): Promise<Patient[]>;
  getPatientById(clinicId: string, id: string): Promise<Patient | undefined>;
  getPatientByPhone(clinicId: string, phone: string): Promise<Patient | undefined>;
  findOrCreatePatient(
    clinicId: string,
    input: { patientId?: string; name: string; phone: string; dni?: string; insuranceProvider?: string }
  ): Promise<Patient>;
  createPatient(clinicId: string, data: Omit<Patient, 'id' | 'clinicId' | 'createdAt'>): Promise<Patient>;
  updatePatient(clinicId: string, id: string, patch: Partial<Patient>): Promise<Patient | null>;
  exportPatientData(clinicId: string, id: string): Promise<PatientExportBundle | null>;

  // Appointments (strictly clinic-scoped)
  getAppointments(clinicId: string): Promise<Appointment[]>;
  getAppointmentById(clinicId: string, id: string): Promise<Appointment | undefined>;
  getAppointmentsDueFor24hReminder(clinicId: string, todayStr: string): Promise<Appointment[]>;
  createAppointment(clinicId: string, data: Omit<Appointment, 'id' | 'clinicId' | 'createdAt'>): Promise<Appointment>;
  updateAppointment(clinicId: string, id: string, patch: Partial<Appointment>): Promise<Appointment | null>;
  deleteAppointment(clinicId: string, id: string): Promise<boolean>;

  // Clinical Records (append-only con folio y hash)
  getClinicalRecords(clinicId: string, patientId?: string): Promise<ClinicalRecord[]>;
  createClinicalRecord(
    clinicId: string,
    data: Omit<ClinicalRecord, 'id' | 'clinicId' | 'folioNumber' | 'contentHash' | 'createdAt'>
  ): Promise<ClinicalRecord>;

  // WhatsApp Messages & Webhook Deduplication
  getMessages(clinicId: string, phone?: string): Promise<WhatsAppMessage[]>;
  addMessage(clinicId: string, msg: Omit<WhatsAppMessage, 'id' | 'clinicId'>): Promise<WhatsAppMessage>;
  updateMessageDeliveryStatus(
    clinicId: string,
    externalMessageId: string,
    status: WhatsAppMessage['deliveryStatus'],
    failureReason?: string
  ): Promise<boolean>;
  getLastInboundMessageTimestamp(clinicId: string, phone: string): Promise<string | null>;
  hasProcessedWebhookMessage(clinicId: string, externalMessageId: string): Promise<boolean>;
  markWebhookMessageProcessed(clinicId: string, externalMessageId: string): Promise<void>;

  // Reminder Queue
  enqueueReminderJob(
    clinicId: string,
    input: { appointmentId: string; patientPhone: string; usedTemplate: boolean; maxAttempts?: number }
  ): Promise<ReminderJob>;
  getDueReminderJobs(clinicId: string, nowIso: string): Promise<ReminderJob[]>;
  getReminderJobs(clinicId: string, limit?: number): Promise<ReminderJob[]>;
  updateReminderJob(clinicId: string, jobId: string, patch: Partial<ReminderJob>): Promise<ReminderJob | null>;

  // Audit Log Append-Only with Hash Chain
  addAuditLog(
    clinicId: string,
    entry: Omit<AuditLogEntry, 'id' | 'clinicId' | 'timestamp' | 'prevHash' | 'hash'>
  ): Promise<AuditLogEntry>;
  getAuditLogs(clinicId: string, limit?: number): Promise<AuditLogEntry[]>;
  verifyAuditChain(clinicId: string): Promise<AuditVerifyResult>;

  // Demo & Lifecycle
  resetDemoData(clinicId: string): Promise<void>;
  close(): Promise<void>;
}
