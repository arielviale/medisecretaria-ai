import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { PassThrough } from 'node:stream';

import {
  addDaysToDateStr,
  formatLicenseNumber,
  getDayOfWeekFromDateStr,
  getTodayDateStr,
  phonesMatch
} from '../src/utils/dateTime.js';
import { synthesizeClinicalSoap } from '../src/utils/clinicalParser.js';
import { generateTimeSlots, getAvailableSlotsForDate, getNextAvailableDays } from '../server/availability.js';
import { DEFAULT_CLINIC_ID, JsonRepository } from '../server/jsonRepository.js';
import { AISecretaryEngine } from '../server/aiSecretary.js';
import { createApp } from '../server/index.js';
import type { Appointment, DoctorConfig, Patient } from '../src/types/index.js';

const tempFiles: string[] = [];

function createTempRepo(): JsonRepository {
  const filePath = path.join(os.tmpdir(), `medisecretaria-core-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  tempFiles.push(filePath);
  return new JsonRepository(filePath);
}

after(() => {
  for (const file of tempFiles) {
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch {
      // ignore
    }
  }
});

async function invokeExpress(
  app: ReturnType<typeof createApp>,
  method: string,
  url: string,
  body?: unknown,
  extraHeaders: Record<string, string> = {}
): Promise<{ status: number; json: any }> {
  const payload = body !== undefined ? Buffer.from(JSON.stringify(body), 'utf-8') : undefined;
  const socket = new Socket();
  const req = new IncomingMessage(socket);
  req.method = method;
  req.url = url;
  req.headers = {
    ...(payload
      ? {
          'content-type': 'application/json',
          'content-length': String(payload.byteLength)
        }
      : {}),
    ...extraHeaders
  };

  const resStream = new PassThrough();
  const res = new ServerResponse(req);
  const chunks: Buffer[] = [];
  res.write = ((chunk: any) => {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    return true;
  }) as any;

  return new Promise((resolve, reject) => {
    res.end = ((chunk?: any) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const raw = Buffer.concat(chunks).toString('utf-8');
      let parsed: any = null;
      try {
        parsed = raw ? JSON.parse(raw) : null;
      } catch {
        parsed = raw;
      }
      resStream.destroy();
      socket.destroy();
      resolve({ status: res.statusCode, json: parsed });
      return res;
    }) as any;

    (app as any)(req, res, (err?: unknown) => {
      if (err) reject(err);
    });

    if (payload) req.push(payload);
    req.push(null);
  });
}

describe('Utilidades de fecha, teléfono y matrícula', () => {
  it('calcula fecha de Argentina aunque en UTC ya sea el día siguiente', () => {
    const utcLateNight = new Date('2026-11-28T01:30:00.000Z');
    const arDate = getTodayDateStr('America/Argentina/Buenos_Aires', utcLateNight);
    assert.equal(arDate, '2026-11-27');
  });

  it('suma días cruzando fin de mes y fin de año sin desvíos', () => {
    assert.equal(addDaysToDateStr('2026-11-30', 1), '2026-12-01');
    assert.equal(addDaysToDateStr('2026-12-31', 1), '2027-01-01');
    assert.equal(addDaysToDateStr('2026-03-01', -1), '2026-02-28');
  });

  it('valida coincidencia de teléfonos de forma segura sin colisiones cortas', () => {
    assert.equal(phonesMatch('+5491168124490', '54 9 11 6812-4490'), true);
    assert.equal(phonesMatch('+5491168124490', '1168124490'), true);
    assert.equal(phonesMatch('+5491168124490', ''), false);
    assert.equal(phonesMatch('+5491168124490', '123'), false);
    assert.equal(phonesMatch('+5491168124490', '+5491154228910'), false);
  });

  it('formatea matrículas evitando prefijos duplicados como M.N. MP', () => {
    assert.equal(formatLicenseNumber('MP 10906'), 'MP 10906');
    assert.equal(formatLicenseNumber('10906'), 'MN 10906');
  });
});

describe('Motor de disponibilidad real', () => {
  const sampleConfig: DoctorConfig = {
    doctorName: 'Dr. Test',
    specialty: 'Clínica Médica',
    licenseNumber: 'MP 10906',
    consultoryAddress: 'Calle Falsa 123',
    consultoryPhone: '+5493434000000',
    workDays: [1, 2, 3, 4, 5],
    startTime: '09:00',
    endTime: '11:00',
    intervalMinutes: 60,
    acceptedInsurances: ['OSDE', 'Particular'],
    consultationFee: 25000,
    aiTone: 'profesional_cálido',
    autoReminder24h: true,
    whatsappBotActive: true
  };

  it('genera slots desde startTime, endTime e intervalMinutes', () => {
    assert.deepEqual(generateTimeSlots('09:00', '11:00', 60), ['09:00', '10:00']);
    assert.deepEqual(generateTimeSlots('09:00', '10:30', 30), ['09:00', '09:30', '10:00']);
  });

  it('devuelve vacío (cero overbooking) cuando todos los horarios están ocupados o no es día laboral', () => {
    assert.equal(getDayOfWeekFromDateStr('2026-11-27'), 5);
    assert.equal(getDayOfWeekFromDateStr('2026-11-29'), 0);

    const occupied: Appointment[] = [
      {
        id: 'a1',
        clinicId: DEFAULT_CLINIC_ID,
        patientId: 'p1',
        patientName: 'Paciente 1',
        patientPhone: '+5491100000001',
        date: '2026-11-27',
        time: '09:00',
        status: 'confirmed',
        reasonForVisit: 'Control',
        createdAt: new Date().toISOString()
      },
      {
        id: 'a2',
        clinicId: DEFAULT_CLINIC_ID,
        patientId: 'p2',
        patientName: 'Paciente 2',
        patientPhone: '+5491100000002',
        date: '2026-11-27',
        time: '10:00',
        status: 'confirmed',
        reasonForVisit: 'Control',
        createdAt: new Date().toISOString()
      }
    ];

    const fullDay = getAvailableSlotsForDate('2026-11-27', sampleConfig, occupied);
    assert.equal(fullDay.isWorkDay, true);
    assert.deepEqual(fullDay.slots, []);

    const sunday = getAvailableSlotsForDate('2026-11-29', sampleConfig, []);
    assert.equal(sunday.isWorkDay, false);
    assert.deepEqual(sunday.slots, []);

    const nextDays = getNextAvailableDays(sampleConfig, occupied, 5, '2026-11-27');
    assert.ok(nextDays.length > 0);
    assert.equal(nextDays[0].date, '2026-11-30');
  });
});

describe('Parser clínico SOAP y detección de alergias', () => {
  it('clasifica hipertensión como I10 y extrae signos vitales reales', () => {
    const patient: Patient = {
      id: 'p1',
      clinicId: DEFAULT_CLINIC_ID,
      name: 'María Laura Gómez',
      phone: '+5491154228910',
      dni: '34.582.119',
      insuranceProvider: 'OSDE 310',
      insuranceNumber: '21-394810-02',
      allergies: 'Penicilina',
      createdAt: new Date().toISOString()
    };

    const soap = synthesizeClinicalSoap(
      'Paciente consulta por cefalea de 48 hs. TA en consultorio 140/90. Ajusto Enalapril a 20mg diarios.',
      patient
    );

    assert.ok(soap.icd10.startsWith('I10'));
    assert.ok(soap.extractedVitals.some(v => v.includes('140/90')));
    assert.equal(soap.allergyWarnings.length, 0);
  });

  it('alerta si se menciona amoxicilina en paciente alérgico a Penicilina', () => {
    const patient: Patient = {
      id: 'p1',
      clinicId: DEFAULT_CLINIC_ID,
      name: 'María Laura Gómez',
      phone: '+5491154228910',
      dni: '34.582.119',
      insuranceProvider: 'OSDE 310',
      insuranceNumber: '21-394810-02',
      allergies: 'Penicilina',
      createdAt: new Date().toISOString()
    };

    const soap = synthesizeClinicalSoap(
      'Faringitis con exudado faríngeo. Indico Amoxicilina 875mg cada 12 horas.',
      patient
    );

    assert.ok(soap.icd10.startsWith('J02.9'));
    assert.ok(soap.allergyWarnings.length > 0);
  });
});

describe('Repositorio, Secretaria IA y API Express', () => {
  it('resetDemoData no conserva mutaciones previas', async () => {
    const repo = createTempRepo();
    await repo.createPatient(DEFAULT_CLINIC_ID, {
      name: 'Paciente Temporal',
      phone: '+5493435112233',
      dni: '99.999.999',
      insuranceProvider: 'Particular',
      insuranceNumber: '-'
    });
    assert.equal((await repo.getPatients(DEFAULT_CLINIC_ID)).length, 5);

    await repo.resetDemoData(DEFAULT_CLINIC_ID);
    assert.equal((await repo.getPatients(DEFAULT_CLINIC_ID)).length, 4);
  });

  it('parsea "14 y media" como 14:30, respeta bot pausado y preserva obra social en triaje', async () => {
    const repo = createTempRepo();
    const secretary = new AISecretaryEngine(repo);

    assert.equal(secretary.extractRequestedTime('el de las 14 y media')?.timeStr, '14:30');
    assert.equal(secretary.extractRequestedTime('Mi DNI es 35892110'), null);

    await repo.updateClinicConfig(DEFAULT_CLINIC_ID, { whatsappBotActive: false });
    const pausedReply = await secretary.processPatientMessage(
      DEFAULT_CLINIC_ID,
      '+5491154228910',
      'María Laura Gómez',
      'Hola'
    );
    assert.equal(pausedReply, null);

    await repo.updateClinicConfig(DEFAULT_CLINIC_ID, { whatsappBotActive: true });
    await repo.createAppointment(DEFAULT_CLINIC_ID, {
      patientId: 'p1',
      patientName: 'María Laura Gómez',
      patientPhone: '+5491154228910',
      patientDni: '34.582.119',
      insuranceProvider: 'OSDE 310',
      date: addDaysToDateStr(getTodayDateStr(), 2),
      time: '11:00',
      status: 'pending_triage',
      reasonForVisit: 'Consulta médica general'
    });

    const reply = await secretary.processPatientMessage(
      DEFAULT_CLINIC_ID,
      '+5491154228910',
      'María Laura Gómez',
      'Tengo dolor de cabeza desde ayer'
    );
    assert.ok(reply);
    const updatedPatient = await repo.getPatientById(DEFAULT_CLINIC_ID, 'p1');
    assert.equal(updatedPatient?.insuranceProvider, 'OSDE 310');
  });

  it('API crea/vincula patientId, bloquea doble reserva con 409 y gestiona pacientes', async () => {
    const repo = createTempRepo();
    const app = createApp(repo);

    const loginRes = await invokeExpress(app, 'POST', '/api/auth/login', {
      demoMode: true,
      demoRole: 'doctor'
    });
    assert.equal(loginRes.status, 200);
    const authHeaders = { authorization: `Bearer ${loginRes.json.token}` };

    const createPatRes = await invokeExpress(
      app,
      'POST',
      '/api/patients',
      {
        name: 'Sofía Martínez',
        phone: '+5493435998877',
        dni: '36.111.222',
        insuranceProvider: 'OSER'
      },
      authHeaders
    );
    assert.equal(createPatRes.status, 201);
    const createdPatient = createPatRes.json;
    assert.ok(createdPatient.id);

    const futureDate = addDaysToDateStr(getTodayDateStr(), 4);
    const createApptRes = await invokeExpress(
      app,
      'POST',
      '/api/appointments',
      {
        patientName: 'Sofía Martínez',
        patientPhone: '+5493435998877',
        date: futureDate,
        time: '10:00',
        reasonForVisit: 'Control clínico'
      },
      authHeaders
    );
    assert.equal(createApptRes.status, 201);
    const createdAppt = createApptRes.json;
    assert.equal(createdAppt.patientId, createdPatient.id);

    const conflictRes = await invokeExpress(
      app,
      'POST',
      '/api/appointments',
      {
        patientName: 'Otro Paciente',
        patientPhone: '+5493435000011',
        date: futureDate,
        time: '10:00'
      },
      authHeaders
    );
    assert.equal(conflictRes.status, 409);

    const availRes = await invokeExpress(app, 'GET', `/api/availability?date=${futureDate}`, undefined, authHeaders);
    assert.equal(availRes.status, 200);
    assert.equal(availRes.json.date, futureDate);
    assert.equal(availRes.json.slots.includes('10:00'), false);

    const statsRes = await invokeExpress(app, 'GET', '/api/stats', undefined, authHeaders);
    assert.equal(statsRes.status, 200);
    assert.equal(typeof statsRes.json.attendanceRate, 'number');
    assert.equal(typeof statsRes.json.particularRevenue, 'number');
  });
});
