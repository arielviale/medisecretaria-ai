export type UserRole = 'admin' | 'doctor' | 'secretary';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  licenseNumber?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userEmail: string;
  role: UserRole;
  action: string;
  resource: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
}

export interface SystemCapabilities {
  aiProvider: 'gemini' | 'openai' | 'local';
  whatsappCloudConfigured: boolean;
  demoMode: boolean;
  databaseEngine: 'json-atomic' | 'postgresql';
}

export interface Patient {
  id: string;
  name: string;
  phone: string;
  dni: string;
  insuranceProvider: string; // e.g. OSDE, Swiss Medical, Particular
  insuranceNumber: string;
  birthDate?: string;
  allergies?: string;
  medicalHistory?: string;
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
}

export interface WhatsAppMessage {
  id: string;
  patientPhone: string;
  patientName?: string;
  sender: 'patient' | 'assistant' | 'doctor';
  text: string;
  timestamp: string;
  intent?: string;
  metadata?: {
    offeredDate?: string;
    appointmentId?: string;
  };
}

export interface DoctorConfig {
  doctorName: string;
  specialty: string;
  licenseNumber: string; // Matrícula Nacional/Provincial
  consultoryAddress: string;
  consultoryPhone: string;
  workDays: number[]; // [1, 2, 3, 4, 5] (Mon-Fri)
  startTime: string; // "09:00"
  endTime: string; // "17:00"
  intervalMinutes: number; // 30
  acceptedInsurances: string[];
  consultationFee: number;
  aiTone: 'profesional_cálido' | 'formal' | 'conciso';
  autoReminder24h: boolean;
  whatsappBotActive: boolean;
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
