import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './db.js';
import { aiSecretary } from './aiSecretary.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Logging middleware
app.use((req, res, next) => {
  console.log(`[API] ${req.method} ${req.url}`);
  next();
});

// Healthcheck endpoint (para monitoreo y keep-alive de Render)
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// Authentication
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  // En este demo aceptamos las credenciales o cualquier intento de login médico
  const doctor = db.getConfig();
  res.json({
    success: true,
    token: 'medisecretaria_token_secure_aes256',
    doctorName: doctor.doctorName,
    licenseNumber: doctor.licenseNumber
  });
});

// Doctor Config
app.get('/api/config', (req, res) => {
  res.json(db.getConfig());
});

app.post('/api/config', (req, res) => {
  const updated = db.updateConfig(req.body);
  res.json(updated);
});

// Reset Demo Data
app.post('/api/reset-demo', (req, res) => {
  const resetDb = db.resetData();
  res.json({ success: true, message: "Datos de demo reiniciados exitosamente.", data: resetDb });
});

// Patients
app.get('/api/patients', (req, res) => {
  res.json(db.getPatients());
});

app.get('/api/patients/:id', (req, res) => {
  const patient = db.getPatientById(req.params.id);
  if (!patient) return res.status(404).json({ error: "Paciente no encontrado" });
  res.json(patient);
});

app.post('/api/patients', (req, res) => {
  const newPatient = db.createPatient(req.body);
  res.json(newPatient);
});

app.put('/api/patients/:id', (req, res) => {
  const updated = db.updatePatient(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: "Paciente no encontrado" });
  res.json(updated);
});

// Appointments
app.get('/api/appointments', (req, res) => {
  res.json(db.getAppointments());
});

app.post('/api/appointments', (req, res) => {
  const newAppt = db.createAppointment(req.body);
  res.json(newAppt);
});

app.put('/api/appointments/:id', (req, res) => {
  const updated = db.updateAppointment(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: "Turno no encontrado" });
  res.json(updated);
});

app.delete('/api/appointments/:id', (req, res) => {
  const success = db.deleteAppointment(req.params.id);
  res.json({ success });
});

// Clinical Records
app.get('/api/clinical-records', (req, res) => {
  const patientId = req.query.patientId as string | undefined;
  res.json(db.getClinicalRecords(patientId));
});

app.post('/api/clinical-records', (req, res) => {
  const record = db.createClinicalRecord(req.body);
  res.json(record);
});

// WhatsApp Chat & AI Secretary
app.get('/api/whatsapp/messages', (req, res) => {
  const phone = req.query.phone as string | undefined;
  res.json(db.getMessages(phone));
});

app.post('/api/whatsapp/chat', async (req, res) => {
  try {
    const { patientPhone, patientName, text } = req.body;
    if (!patientPhone || !text) {
      return res.status(400).json({ error: "Faltan parámetros requeridos: patientPhone, text" });
    }

    const aiMessage = await aiSecretary.processPatientMessage(patientPhone, patientName, text);
    const updatedMessages = db.getMessages(patientPhone);
    const updatedAppointments = db.getAppointments();

    res.json({
      reply: aiMessage,
      messages: updatedMessages,
      appointments: updatedAppointments
    });
  } catch (error: any) {
    console.error("Error al procesar mensaje de WhatsApp:", error);
    res.status(500).json({ error: "Error en el servidor de IA de WhatsApp" });
  }
});

// Mensaje manual enviado por el médico directamente al WhatsApp del paciente
app.post('/api/whatsapp/doctor-reply', (req, res) => {
  const { patientPhone, text } = req.body;
  const msg = db.addMessage({
    patientPhone,
    sender: 'doctor',
    text,
    timestamp: new Date().toISOString()
  });
  res.json({ msg, messages: db.getMessages(patientPhone) });
});

// Stats & Dashboard Metrics
app.get('/api/stats', (req, res) => {
  const appointments = db.getAppointments();
  const patients = db.getPatients();
  const todayStr = new Date().toISOString().split('T')[0];

  const todayAppts = appointments.filter(a => a.date === todayStr);
  const totalAttended = appointments.filter(a => a.status === 'attended').length;
  const totalConfirmed = appointments.filter(a => a.status === 'confirmed').length;
  const totalCancelled = appointments.filter(a => a.status === 'cancelled').length;

  const triagesCompleted = appointments.filter(a => a.triageSummary && a.triageSummary.symptoms !== 'Pendiente de triaje en conversación').length;

  // Distribución por obras sociales
  const insuranceCount: Record<string, number> = {};
  patients.forEach(p => {
    const provider = p.insuranceProvider || "Particular";
    insuranceCount[provider] = (insuranceCount[provider] || 0) + 1;
  });

  const insuranceData = Object.keys(insuranceCount).map(key => ({
    name: key,
    value: insuranceCount[key]
  }));

  res.json({
    totalPatients: patients.length,
    todayApptsCount: todayAppts.length,
    totalAttended,
    totalConfirmed,
    totalCancelled,
    triagesCompleted,
    insuranceData
  });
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
  app.get('/', (req, res) => {
    res.json({
      status: 'ok',
      message: '⚡ MediSecretaria AI Server API running',
      appUrl: 'http://localhost:5173'
    });
  });
}

app.listen(PORT, () => {
  console.log(`⚡ [MediSecretaria AI Server] corriendo exitosamente en el puerto ${PORT}`);

  // Keep-Alive automático para Render (evita que el servidor gratuito se duerma tras 15 min)
  const targetUrl =
    process.env.RENDER_EXTERNAL_URL ||
    process.env.APP_URL ||
    (process.env.NODE_ENV === 'production' ? 'https://medisecretaria-viale.onrender.com' : null);

  if (targetUrl) {
    const PING_INTERVAL_MS = 10 * 60 * 1000; // Cada 10 minutos (Render duerme a los 15)
    const cleanUrl = targetUrl.replace(/\/$/, '');
    console.log(`📡 [Keep-Alive] Activado auto-ping preventivo cada 10 min a: ${cleanUrl}/api/health`);

    setInterval(async () => {
      try {
        const pingUrl = `${cleanUrl}/api/health`;
        const response = await fetch(pingUrl);
        console.log(`💓 [Keep-Alive] Ping exitoso a Render (${response.status}) - ${new Date().toLocaleTimeString()}`);
      } catch (err: any) {
        console.warn(`⚠️ [Keep-Alive] No se pudo completar el ping:`, err.message);
      }
    }, PING_INTERVAL_MS);
  }
});
