import fs from 'fs';
import path from 'path';
import { Patient, Appointment, ClinicalRecord, WhatsAppMessage, DoctorConfig } from '../src/types/index.js';

interface DatabaseSchema {
  doctorConfig: DoctorConfig;
  patients: Patient[];
  appointments: Appointment[];
  clinicalRecords: ClinicalRecord[];
  whatsappMessages: WhatsAppMessage[];
}

const DB_FILE = path.resolve(process.cwd(), 'server', 'data', 'db.json');

const defaultConfig: DoctorConfig = {
  doctorName: "Dr. Mauro González",
  specialty: "Clínica Médica, Evaluación y Tratamiento del Dolor",
  licenseNumber: "MP 10906",
  consultoryAddress: "3 de Febrero 533, E3109 Viale, Entre Ríos",
  consultoryPhone: "+54 9 343 425-7920",
  workDays: [1, 2, 3, 4, 5], // Lunes a Viernes
  startTime: "09:00",
  endTime: "17:00",
  intervalMinutes: 30,
  acceptedInsurances: ["OSDE", "Swiss Medical", "Galeno", "Medifé", "Omint", "OSER", "Particular"],
  consultationFee: 25000,
  aiTone: "profesional_cálido",
  autoReminder24h: true,
  whatsappBotActive: true
};

// Generar fecha de hoy en formato YYYY-MM-DD
const todayStr = new Date().toISOString().split('T')[0];
const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0];
const tomorrowStr = new Date(Date.now() + 86400000).toISOString().split('T')[0];

const initialPatients: Patient[] = [
  {
    id: "p1",
    name: "María Laura Gómez",
    phone: "+5491154228910",
    dni: "34.582.119",
    insuranceProvider: "OSDE 310",
    insuranceNumber: "21-394810-02",
    birthDate: "1988-04-12",
    allergies: "Penicilina",
    medicalHistory: "Hipertensión leve tratada con Enalapril 10mg",
    createdAt: new Date(Date.now() - 30 * 86400000).toISOString()
  },
  {
    id: "p2",
    name: "Roberto Fernández",
    phone: "+5491168124490",
    dni: "28.910.450",
    insuranceProvider: "Swiss Medical",
    insuranceNumber: "SM-884920",
    birthDate: "1981-09-25",
    allergies: "Ninguna conocida",
    medicalHistory: "Sin antecedentes de relevancia",
    createdAt: new Date(Date.now() - 15 * 86400000).toISOString()
  },
  {
    id: "p3",
    name: "Valeria Rossi",
    phone: "+5491133091182",
    dni: "40.129.833",
    insuranceProvider: "Galeno",
    insuranceNumber: "GAL-551928",
    birthDate: "1997-11-03",
    allergies: "Sulfa",
    medicalHistory: "Asma bronquial con salbutamol a demanda",
    createdAt: new Date(Date.now() - 5 * 86400000).toISOString()
  },
  {
    id: "p4",
    name: "Esteban Quiroga",
    phone: "+5491140992211",
    dni: "31.402.991",
    insuranceProvider: "Particular",
    insuranceNumber: "-",
    birthDate: "1985-06-18",
    allergies: "Ninguna",
    medicalHistory: "Chequeo preventivo anual",
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString()
  }
];

const initialAppointments: Appointment[] = [
  {
    id: "a1",
    patientId: "p1",
    patientName: "María Laura Gómez",
    patientPhone: "+5491154228910",
    patientDni: "34.582.119",
    insuranceProvider: "OSDE 310",
    date: todayStr,
    time: "09:30",
    status: "attended",
    reasonForVisit: "Control de presión arterial y ajuste de medicación",
    triageSummary: {
      symptoms: "Cefalea matutina leve y registros de TA 135/85",
      duration: "4 días",
      urgencyLevel: "baja",
      notes: "Candidato a chequeo de laboratorio de rutina"
    },
    doctorNotes: "Paciente lúcida, afebril. TA 130/80 mmHg. Se renueva receta de Enalapril 10mg.",
    createdAt: new Date(Date.now() - 86400000).toISOString()
  },
  {
    id: "a2",
    patientId: "p2",
    patientName: "Roberto Fernández",
    patientPhone: "+5491168124490",
    patientDni: "28.910.450",
    insuranceProvider: "Swiss Medical",
    date: todayStr,
    time: "10:30",
    status: "confirmed",
    reasonForVisit: "Cuadro gripal y tos persistente",
    triageSummary: {
      symptoms: "Fiebre 38.2°C, odinofagia (dolor de garganta) y tos seca",
      duration: "3 días",
      urgencyLevel: "media",
      notes: "Consulta si necesita ausentismo laboral"
    },
    createdAt: new Date(Date.now() - 7200000).toISOString()
  },
  {
    id: "a3",
    patientId: "p3",
    patientName: "Valeria Rossi",
    patientPhone: "+5491133091182",
    patientDni: "40.129.833",
    insuranceProvider: "Galeno",
    date: todayStr,
    time: "11:30",
    status: "confirmed",
    reasonForVisit: "Revisión de análisis de laboratorio reciente",
    triageSummary: {
      symptoms: "Trae resultados de análisis de sangre y perfil tiroideo",
      duration: "Chequeo regular",
      urgencyLevel: "baja",
      notes: "Refiere cansancio ocasional"
    },
    createdAt: new Date(Date.now() - 18000000).toISOString()
  },
  {
    id: "a4",
    patientId: "p4",
    patientName: "Esteban Quiroga",
    patientPhone: "+5491140992211",
    patientDni: "31.402.991",
    insuranceProvider: "Particular",
    date: todayStr,
    time: "15:00",
    status: "confirmed",
    reasonForVisit: "Certificado de aptitud física para gimnasio",
    triageSummary: {
      symptoms: "Evaluación clínica general",
      duration: "Sin síntomas",
      urgencyLevel: "baja"
    },
    createdAt: new Date(Date.now() - 3600000).toISOString()
  },
  {
    id: "a5",
    patientId: "p1",
    patientName: "María Laura Gómez",
    patientPhone: "+5491154228910",
    patientDni: "34.582.119",
    insuranceProvider: "OSDE 310",
    date: tomorrowStr,
    time: "10:00",
    status: "confirmed",
    reasonForVisit: "Retiro de orden médica para ergometría",
    triageSummary: {
      symptoms: "Solicitud de estudios cardiológicos",
      duration: "N/A",
      urgencyLevel: "baja"
    },
    createdAt: new Date().toISOString()
  }
];

const initialClinicalRecords: ClinicalRecord[] = [
  {
    id: "cr1",
    patientId: "p1",
    appointmentId: "a1",
    date: todayStr,
    diagnosis: "Hipertensión Arterial Primaria (I10)",
    diagnosisCode: "I10",
    subjective: "Paciente refiere episodios de cefalea occipital leve al despertar.",
    objective: "Normotensa en consultorio: TA 130/80. Auscultación R1 y R2 normofonéticos. Buena entrada de aire bilateral.",
    assessment: "HTA controlada con medicación actual.",
    plan: "Continuar Enalapril 10mg 1 comp/día. Solicitar ecocardiograma y laboratorio completo.",
    prescriptions: [
      { medication: "Enalapril 10mg (Lotrial)", dosage: "1 comprimido por la mañana", instructions: "Tomar diariamente con agua" }
    ],
    labOrders: ["Hemograma completo", "Glucemia", "Uremia", "Perfil lipídico", "Ecocardiograma doppler"]
  }
];

const initialWhatsAppMessages: WhatsAppMessage[] = [
  {
    id: "m1",
    patientPhone: "+5491168124490",
    patientName: "Roberto Fernández",
    sender: "patient",
    text: "Hola buenas tardes, quería pedir un turno con el médico por favor.",
    timestamp: new Date(Date.now() - 7500000).toISOString(),
    intent: "ask_availability"
  },
  {
    id: "m2",
    patientPhone: "+5491168124490",
    patientName: "Roberto Fernández",
    sender: "assistant",
    text: "¡Hola Roberto! 👋 Soy la Secretaria Virtual del Dr. Mauro González. Con gusto te ayudo a agendar tu turno.\n\nPara hoy tengo disponibles los siguientes horarios:\n• 10:30 hs\n• 14:00 hs\n• 16:30 hs\n\n¿Cuál te queda más conveniente?",
    timestamp: new Date(Date.now() - 7400000).toISOString(),
    intent: "offer_slots"
  },
  {
    id: "m3",
    patientPhone: "+5491168124490",
    patientName: "Roberto Fernández",
    sender: "patient",
    text: "El de las 10:30 hs me viene perfecto.",
    timestamp: new Date(Date.now() - 7300000).toISOString(),
    intent: "select_slot"
  },
  {
    id: "m4",
    patientPhone: "+5491168124490",
    patientName: "Roberto Fernández",
    sender: "assistant",
    text: "Excelente. Para completar la reserva y dejarle al Dr. González tu ficha lista, ¿podrías indicarme brevemente el motivo de tu consulta y si tenés síntomas (fiebre, dolor, etc.) y tu obra social?",
    timestamp: new Date(Date.now() - 7280000).toISOString(),
    intent: "request_triage"
  },
  {
    id: "m5",
    patientPhone: "+5491168124490",
    patientName: "Roberto Fernández",
    sender: "patient",
    text: "Tengo fiebre 38.2, dolor de garganta y tos desde hace 3 días. Mi obra social es Swiss Medical.",
    timestamp: new Date(Date.now() - 7200000).toISOString(),
    intent: "triage_answer"
  },
  {
    id: "m6",
    patientPhone: "+5491168124490",
    patientName: "Roberto Fernández",
    sender: "assistant",
    text: "¡Listo Roberto! Quedaste agendado para hoy a las 10:30 hs con el Dr. Mauro González en 3 de Febrero 533, Viale.\n\nLe informé al Dr. sobre tus síntomas para que tenga tu ficha lista al ingresar. Te esperamos 5 minutos antes.",
    timestamp: new Date(Date.now() - 7180000).toISOString(),
    intent: "confirm_booking"
  }
];

class Database {
  private db: DatabaseSchema;

  constructor() {
    this.ensureDir();
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        this.db = JSON.parse(raw);
      } catch (err) {
        console.error("Error reading DB file, re-initializing:", err);
        this.db = this.getDefaultData();
        this.save();
      }
    } else {
      this.db = this.getDefaultData();
      this.save();
    }
  }

  private ensureDir() {
    const dir = path.dirname(DB_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private getDefaultData(): DatabaseSchema {
    return {
      doctorConfig: defaultConfig,
      patients: initialPatients,
      appointments: initialAppointments,
      clinicalRecords: initialClinicalRecords,
      whatsappMessages: initialWhatsAppMessages
    };
  }

  public save() {
    fs.writeFileSync(DB_FILE, JSON.stringify(this.db, null, 2), 'utf-8');
  }

  public resetData(): DatabaseSchema {
    this.db = this.getDefaultData();
    this.save();
    return this.db;
  }

  // Getters
  public getConfig(): DoctorConfig {
    return this.db.doctorConfig;
  }

  public updateConfig(config: Partial<DoctorConfig>): DoctorConfig {
    this.db.doctorConfig = { ...this.db.doctorConfig, ...config };
    this.save();
    return this.db.doctorConfig;
  }

  public getPatients(): Patient[] {
    return this.db.patients;
  }

  public getPatientById(id: string): Patient | undefined {
    return this.db.patients.find(p => p.id === id);
  }

  public getPatientByPhone(phone: string): Patient | undefined {
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    return this.db.patients.find(p => p.phone.replace(/[^0-9]/g, '').includes(cleanPhone) || cleanPhone.includes(p.phone.replace(/[^0-9]/g, '')));
  }

  public createPatient(patientData: Omit<Patient, 'id' | 'createdAt'>): Patient {
    const newPatient: Patient = {
      ...patientData,
      id: "p_" + Date.now(),
      createdAt: new Date().toISOString()
    };
    this.db.patients.push(newPatient);
    this.save();
    return newPatient;
  }

  public updatePatient(id: string, patientData: Partial<Patient>): Patient | null {
    const idx = this.db.patients.findIndex(p => p.id === id);
    if (idx === -1) return null;
    this.db.patients[idx] = { ...this.db.patients[idx], ...patientData };
    this.save();
    return this.db.patients[idx];
  }

  public getAppointments(): Appointment[] {
    return this.db.appointments.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }

  public getAppointmentById(id: string): Appointment | undefined {
    return this.db.appointments.find(a => a.id === id);
  }

  public createAppointment(apptData: Omit<Appointment, 'id' | 'createdAt'>): Appointment {
    const newAppt: Appointment = {
      ...apptData,
      id: "a_" + Date.now(),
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
    this.save();
    return this.db.appointments.length < initialLen;
  }

  public getClinicalRecords(patientId?: string): ClinicalRecord[] {
    if (patientId) {
      return this.db.clinicalRecords.filter(cr => cr.patientId === patientId);
    }
    return this.db.clinicalRecords;
  }

  public createClinicalRecord(recordData: Omit<ClinicalRecord, 'id'>): ClinicalRecord {
    const newRecord: ClinicalRecord = {
      ...recordData,
      id: "cr_" + Date.now()
    };
    this.db.clinicalRecords.push(newRecord);
    this.save();
    return newRecord;
  }

  public getMessages(phone?: string): WhatsAppMessage[] {
    if (phone) {
      const cleanPhone = phone.replace(/[^0-9]/g, '');
      return this.db.whatsappMessages.filter(m => m.patientPhone.replace(/[^0-9]/g, '').includes(cleanPhone));
    }
    return this.db.whatsappMessages.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  public addMessage(msg: Omit<WhatsAppMessage, 'id'>): WhatsAppMessage {
    const newMsg: WhatsAppMessage = {
      ...msg,
      id: "m_" + Date.now()
    };
    this.db.whatsappMessages.push(newMsg);
    this.save();
    return newMsg;
  }
}

export const db = new Database();
