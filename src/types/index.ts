export type UserRole = 'admin' | 'doctor' | 'secretary';

export interface AuthUser {
  id: string;
  clinicId: string;
  email: string;
  name: string;
  role: UserRole;
  licenseNumber?: string;
  mfaEnabled: boolean;
  mustChangePassword?: boolean;
  active: boolean;
}

export interface AuditLogEntry {
  id: string;
  clinicId: string;
  timestamp: string;
  userId: string;
  userEmail: string;
  role: UserRole;
  action: string;
  resource: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

export interface SystemCapabilities {
  aiProvider: 'gemini' | 'openai' | 'local';
  whatsappCloudConfigured: boolean;
  demoMode: boolean;
  databaseEngine: 'postgresql' | 'json-atomic';
  encryptionAtRest: boolean;
  multiTenant: true;
  prescriptionRegistered: boolean;
  version: string;
}

export interface OperationalMetrics {
  uptimeSeconds: number;
  totalRequests: number;
  errors4xx: number;
  errors5xx: number;
  latencyP50Ms: number;
  latencyP95Ms: number;
  whatsappSent: number;
  whatsappFailed: number;
  reminderJobsPending: number;
  reminderJobsDeadLetter: number;
  auditChainValid: boolean;
}

export interface PatientConsent {
  clinicalDataAccepted: boolean;
  whatsappOptIn: boolean;
  consentedAt?: string;
  channel?: 'presencial' | 'whatsapp' | 'digital';
  revokedAt?: string;
}

export interface Patient {
  id: string;
  clinicId: string;
  name: string;
  phone: string;
  dni: string;
  insuranceProvider: string;
  insuranceNumber: string;
  birthDate?: string;
  allergies?: string;
  medicalHistory?: string;
  consent?: PatientConsent;
  createdAt: string;
}

export const APPOINTMENT_STATUSES = [
  'confirmed',
  'attended',
  'cancelled',
  'pending_triage',
  'no_show'
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export interface TriageSummary {
  symptoms: string;
  duration: string;
  urgencyLevel: 'baja' | 'media' | 'alta';
  notes?: string;
}

export interface Appointment {
  id: string;
  clinicId: string;
  patientId: string;
  patientName: string;
  patientPhone: string;
  patientDni?: string;
  insuranceProvider?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  status: AppointmentStatus;
  reasonForVisit: string;
  triageSummary?: TriageSummary;
  doctorNotes?: string;
  reminder24hSentAt?: string;
  createdAt: string;
}

export interface Prescription {
  medication: string;
  dosage: string;
  instructions: string;
}

export interface ClinicalRecord {
  id: string;
  clinicId: string;
  patientId: string;
  appointmentId?: string;
  date: string;
  diagnosis: string;
  diagnosisCode?: string;
  subjective?: string;
  objective?: string;
  assessment?: string;
  plan?: string;
  prescriptions: Prescription[];
  labOrders: string[];
  folioNumber?: number;
  authorUserId?: string;
  authorName?: string;
  authorLicense?: string;
  amendsRecordId?: string;
  contentHash?: string;
  createdAt?: string;
}

export interface WhatsAppMessage {
  id: string;
  clinicId: string;
  patientPhone: string;
  patientName?: string;
  sender: 'patient' | 'assistant' | 'doctor';
  text: string;
  timestamp: string;
  intent?: string;
  externalMessageId?: string;
  deliveryStatus?: 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'simulated';
  failureReason?: string;
  metadata?: {
    offeredDate?: string;
    appointmentId?: string;
    usedTemplate?: boolean;
  };
}

export interface DoctorConfig {
  doctorName: string;
  specialty: string;
  licenseNumber: string;
  consultoryAddress: string;
  consultoryPhone: string;
  workDays: number[];
  startTime: string;
  endTime: string;
  intervalMinutes: number;
  acceptedInsurances: string[];
  consultationFee: number;
  aiTone: 'profesional_cálido' | 'formal' | 'conciso';
  autoReminder24h: boolean;
  whatsappBotActive: boolean;
}

export interface Clinic extends DoctorConfig {
  id: string;
  slug: string;
  plan: 'pilot' | 'individual' | 'clinic';
  monthlyMessageLimit: number;
  whatsappPhoneNumberId?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderJob {
  id: string;
  clinicId: string;
  appointmentId: string;
  patientPhone: string;
  status: 'pending' | 'sent' | 'failed' | 'dead_letter';
  attempts: number;
  maxAttempts: number;
  nextRetryAt: string;
  usedTemplate: boolean;
  lastError?: string;
  externalMessageId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StatsSummary {
  totalPatients: number;
  newPatientsLast30d: number;
  todayApptsCount: number;
  totalAttended: number;
  totalConfirmed: number;
  totalCancelled: number;
  totalNoShow: number;
  totalPendingTriage: number;
  triagesCompleted: number;
  attendanceRate: number;
  particularRevenue: number;
  insuredVisitsCount: number;
  insuranceData: { name: string; value: number }[];
}
