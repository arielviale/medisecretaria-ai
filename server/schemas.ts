import { z } from 'zod';
import { APPOINTMENT_STATUSES } from '../src/types/index.js';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const loginSchema = z.object({
  email: z.string().email('Correo electrónico inválido.').optional(),
  password: z.string().min(1, 'Contraseña obligatoria.').optional(),
  totpCode: z.string().regex(/^\d{6}$/, 'El código 2FA debe tener 6 dígitos.').optional(),
  demoMode: z.boolean().optional(),
  demoRole: z.enum(['doctor', 'secretary']).optional()
});

export const strongPasswordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres.')
  .regex(/[A-Za-z]/, 'La contraseña debe incluir al menos una letra.')
  .regex(/\d/, 'La contraseña debe incluir al menos un número.');

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Debés ingresar tu contraseña actual.'),
  newPassword: strongPasswordSchema
});

export const requestResetSchema = z.object({
  email: z.string().email('Correo electrónico inválido.')
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16, 'Token de restablecimiento inválido.'),
  newPassword: strongPasswordSchema
});

export const mfaCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'El código 2FA debe tener exactamente 6 dígitos.')
});

export const createUserSchema = z.object({
  email: z.string().email('Correo electrónico inválido.'),
  name: z.string().trim().min(2, 'Nombre obligatorio.'),
  role: z.enum(['admin', 'doctor', 'secretary']),
  licenseNumber: z.string().trim().optional(),
  temporaryPassword: strongPasswordSchema
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).optional(),
  role: z.enum(['admin', 'doctor', 'secretary']).optional(),
  licenseNumber: z.string().trim().optional(),
  active: z.boolean().optional()
});

export const updateConfigSchema = z
  .object({
    doctorName: z.string().trim().min(2).optional(),
    specialty: z.string().trim().min(2).optional(),
    licenseNumber: z.string().trim().min(2).optional(),
    consultoryAddress: z.string().trim().min(3).optional(),
    consultoryPhone: z.string().trim().min(5).optional(),
    workDays: z.array(z.number().int().min(0).max(6)).min(1, 'Seleccioná al menos un día laboral.').optional(),
    startTime: z.string().regex(TIME_REGEX, 'Hora de inicio inválida (HH:mm).').optional(),
    endTime: z.string().regex(TIME_REGEX, 'Hora de fin inválida (HH:mm).').optional(),
    intervalMinutes: z.number().int().min(10).max(120).optional(),
    acceptedInsurances: z.array(z.string().trim().min(1)).optional(),
    consultationFee: z.number().min(0).optional(),
    aiTone: z.enum(['profesional_cálido', 'formal', 'conciso']).optional(),
    autoReminder24h: z.boolean().optional(),
    whatsappBotActive: z.boolean().optional()
  })
  .refine(
    data => !data.startTime || !data.endTime || data.startTime < data.endTime,
    { message: 'El horario de inicio debe ser anterior al de fin.' }
  );

const patientConsentSchema = z.object({
  clinicalDataAccepted: z.boolean(),
  whatsappOptIn: z.boolean(),
  consentedAt: z.string().optional(),
  channel: z.enum(['presencial', 'whatsapp', 'digital']).optional(),
  revokedAt: z.string().optional()
});

export const createPatientSchema = z.object({
  name: z.string().trim().min(2, 'Nombre del paciente obligatorio.'),
  phone: z.string().trim().min(7, 'Teléfono válido obligatorio.'),
  dni: z.string().trim().optional(),
  insuranceProvider: z.string().trim().optional(),
  insuranceNumber: z.string().trim().optional(),
  birthDate: z.string().trim().optional(),
  allergies: z.string().trim().optional(),
  medicalHistory: z.string().trim().optional(),
  consent: patientConsentSchema.optional()
});

export const updatePatientSchema = createPatientSchema.partial();

const triageSchema = z.object({
  symptoms: z.string().trim().min(1),
  duration: z.string().trim(),
  urgencyLevel: z.enum(['baja', 'media', 'alta']),
  notes: z.string().optional()
});

export const createAppointmentSchema = z.object({
  patientId: z.string().optional(),
  patientName: z.string().trim().min(2, 'Nombre del paciente obligatorio.'),
  patientPhone: z.string().trim().min(7, 'Teléfono válido obligatorio.'),
  patientDni: z.string().trim().optional(),
  insuranceProvider: z.string().trim().optional(),
  date: z.string().regex(DATE_REGEX, 'Fecha inválida (YYYY-MM-DD).'),
  time: z.string().regex(TIME_REGEX, 'Hora inválida (HH:mm).'),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  reasonForVisit: z.string().trim().optional(),
  triageSummary: triageSchema.optional(),
  doctorNotes: z.string().optional()
});

export const updateAppointmentSchema = z.object({
  date: z.string().regex(DATE_REGEX, 'Fecha inválida (YYYY-MM-DD).').optional(),
  time: z.string().regex(TIME_REGEX, 'Hora inválida (HH:mm).').optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  reasonForVisit: z.string().trim().optional(),
  triageSummary: triageSchema.optional(),
  doctorNotes: z.string().optional()
});

export const createClinicalRecordSchema = z.object({
  patientId: z.string().min(1, 'El paciente es obligatorio.'),
  appointmentId: z.string().optional(),
  amendsRecordId: z.string().optional(),
  date: z.string().regex(DATE_REGEX).optional(),
  diagnosis: z.string().trim().min(2, 'El diagnóstico es obligatorio.'),
  diagnosisCode: z.string().trim().optional(),
  subjective: z.string().optional(),
  objective: z.string().optional(),
  assessment: z.string().optional(),
  plan: z.string().optional(),
  prescriptions: z
    .array(
      z.object({
        medication: z.string().trim().min(1),
        dosage: z.string().trim().default(''),
        instructions: z.string().trim().default('')
      })
    )
    .optional(),
  labOrders: z.array(z.string().trim().min(1)).optional()
});

export const synthesizeSoapSchema = z.object({
  dictation: z.string().trim().min(3, 'El texto de dictado o notas clínicas es obligatorio.'),
  patientId: z.string().optional()
});

export const whatsappChatSchema = z.object({
  patientPhone: z.string().trim().min(7, 'Teléfono inválido.'),
  patientName: z.string().trim().optional(),
  text: z.string().trim().min(1, 'El mensaje no puede estar vacío.')
});

export const doctorReplySchema = z.object({
  patientPhone: z.string().trim().min(7, 'Teléfono inválido.'),
  text: z.string().trim().min(1, 'El mensaje no puede estar vacío.')
});
