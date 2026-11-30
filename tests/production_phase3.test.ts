import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { PassThrough } from 'node:stream';

import { DEFAULT_CLINIC_ID, JsonRepository } from '../server/jsonRepository.js';
import { PostgresRepository } from '../server/pgRepository.js';
import { ConflictError } from '../server/repository.js';
import { createApp } from '../server/index.js';
import { hashPassword } from '../server/security.js';
import { generateTotpCode, generateTotpSecret } from '../server/totp.js';
import { isWithin24hWindow } from '../server/whatsappCloud.js';
import { runReminder24hCheck } from '../server/reminderScheduler.js';
import { createJsonBackup } from '../scripts/backup.js';
import { restoreJsonBackup } from '../scripts/restore.js';
import { addDaysToDateStr, getTodayDateStr } from '../src/utils/dateTime.js';

const tempPaths: string[] = [];

function tempFile(prefix: string): string {
  const filePath = path.join(os.tmpdir(), `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  tempPaths.push(filePath);
  return filePath;
}

function tempDir(prefix: string): string {
  const dirPath = path.join(os.tmpdir(), `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  fs.mkdirSync(dirPath, { recursive: true });
  tempPaths.push(dirPath);
  return dirPath;
}

after(() => {
  for (const p of tempPaths) {
    try {
      if (fs.existsSync(p)) {
        fs.rmSync(p, { recursive: true, force: true });
      }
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
): Promise<{ status: number; json: any; headers: Record<string, string | string[] | undefined> }> {
  const payload = body !== undefined
    ? (typeof body === 'string' ? Buffer.from(body, 'utf-8') : Buffer.from(JSON.stringify(body), 'utf-8'))
    : undefined;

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
      resolve({ status: res.statusCode, json: parsed, headers: res.getHeaders() as any });
      return res;
    }) as any;

    (app as any)(req, res, (err?: unknown) => {
      if (err) reject(err);
    });

    if (payload) req.push(payload);
    req.push(null);
  });
}

function extractCookiesForHeader(setCookieHeader: string | string[] | undefined): string {
  const arr = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  return arr.map(c => c.split(';')[0]).join('; ');
}

describe('Fase 3: Multi-Tenancy, CSRF, MFA, Revocación y Bloqueo', () => {
  it('aísla estrictamente los datos entre Clínica A y Clínica B (test negativo cruzado)', async () => {
    const repo = new JsonRepository(tempFile('mt'));
    const clinicB = await repo.createClinic({
      slug: 'clinica-b',
      plan: 'clinic',
      monthlyMessageLimit: 3000,
      active: true,
      doctorName: 'Dra. Elena B',
      specialty: 'Pediatría',
      licenseNumber: 'MP 22222',
      consultoryAddress: 'Av. San Martín 100',
      consultoryPhone: '+5493434111111',
      workDays: [1, 2, 3, 4, 5],
      startTime: '08:00',
      endTime: '16:00',
      intervalMinutes: 30,
      acceptedInsurances: ['OSDE'],
      consultationFee: 30000,
      aiTone: 'formal',
      autoReminder24h: true,
      whatsappBotActive: true
    });

    await repo.createUserForClinic(clinicB.id, {
      email: 'dra.b@clinica.ai',
      name: 'Dra. Elena B',
      role: 'doctor',
      passwordHash: hashPassword('ClaveClinicaB1!')
    });

    const app = createApp(repo);

    // Login Clínica B
    const loginB = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'dra.b@clinica.ai',
      password: 'ClaveClinicaB1!'
    });
    assert.equal(loginB.status, 200);
    const headersB = { authorization: `Bearer ${loginB.json.token}` };

    // Clínica B NO ve pacientes de Clínica A
    const patientsB = await invokeExpress(app, 'GET', '/api/patients', undefined, headersB);
    assert.equal(patientsB.status, 200);
    assert.equal(patientsB.json.length, 0);

    // Clínica B recibe 404 al intentar leer o exportar paciente 'p1' de Clínica A
    const readAFromB = await invokeExpress(app, 'GET', '/api/patients/p1', undefined, headersB);
    assert.equal(readAFromB.status, 404);

    const exportAFromB = await invokeExpress(app, 'GET', '/api/patients/p1/export', undefined, headersB);
    assert.equal(exportAFromB.status, 404);
  });

  it('exige CSRF token en mutaciones autenticadas por cookie HttpOnly', async () => {
    const repo = new JsonRepository(tempFile('csrf'));
    const app = createApp(repo);

    const loginRes = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'dr.gonzalez@medisecretaria.ai',
      password: process.env.ADMIN_PASSWORD || 'MediPro2026!'
    });
    assert.equal(loginRes.status, 200);

    const cookieHeader = extractCookiesForHeader(loginRes.headers['set-cookie']);
    const csrfToken = loginRes.json.csrfToken;

    // Sin X-CSRF-Token -> 403
    const noCsrf = await invokeExpress(
      app,
      'POST',
      '/api/patients',
      { name: 'Test CSRF', phone: '+5493435001122' },
      { cookie: cookieHeader }
    );
    assert.equal(noCsrf.status, 403);

    // Con X-CSRF-Token válido -> 201
    const withCsrf = await invokeExpress(
      app,
      'POST',
      '/api/patients',
      { name: 'Test CSRF', phone: '+5493435001122' },
      { cookie: cookieHeader, 'x-csrf-token': csrfToken }
    );
    assert.equal(withCsrf.status, 201);
  });

  it('revoca sesión al desactivar usuario o cerrar sesión, y bloquea tras 5 intentos fallidos', async () => {
    const repo = new JsonRepository(tempFile('revocation'));
    const app = createApp(repo, undefined, { loginMaxRequests: 50 });

    // Login doctor y crear nuevo usuario secretaria temporal
    const docLogin = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'dr.gonzalez@medisecretaria.ai',
      password: process.env.ADMIN_PASSWORD || 'MediPro2026!'
    });
    const docHeaders = { authorization: `Bearer ${docLogin.json.token}` };

    const createRes = await invokeExpress(
      app,
      'POST',
      '/api/users',
      {
        email: 'recepcion@consultorio.ai',
        name: 'Recepción Nueva',
        role: 'secretary',
        temporaryPassword: 'TempPass2026!'
      },
      docHeaders
    );
    assert.equal(createRes.status, 201);
    const createdUser = createRes.json;

    // Login de la nueva secretaria
    const secLogin = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'recepcion@consultorio.ai',
      password: 'TempPass2026!'
    });
    assert.equal(secLogin.status, 200);
    assert.equal(secLogin.json.user.mustChangePassword, true);
    const secHeaders = { authorization: `Bearer ${secLogin.json.token}` };

    // Mientras está activa accede normalmente
    const okCheck = await invokeExpress(app, 'GET', '/api/auth/me', undefined, secHeaders);
    assert.equal(okCheck.status, 200);

    // Doctor la da de baja -> su JWT actual debe ser rechazado de inmediato (401)
    const disableRes = await invokeExpress(
      app,
      'PATCH',
      `/api/users/${createdUser.id}`,
      { active: false },
      docHeaders
    );
    assert.equal(disableRes.status, 200);

    const revokedCheck = await invokeExpress(app, 'GET', '/api/auth/me', undefined, secHeaders);
    assert.equal(revokedCheck.status, 401);

    // Bloqueo progresivo tras 5 fallos en secretaria principal
    for (let i = 0; i < 4; i++) {
      const fail = await invokeExpress(app, 'POST', '/api/auth/login', {
        email: 'secretaria@medisecretaria.ai',
        password: 'ClaveIncorrecta'
      });
      assert.equal(fail.status, 401);
    }
    const fifthFail = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'secretaria@medisecretaria.ai',
      password: 'ClaveIncorrecta'
    });
    assert.equal(fifthFail.status, 423);
  });

  it('valida MFA TOTP RFC 6238 en setup y login', async () => {
    const repo = new JsonRepository(tempFile('mfa'));
    const app = createApp(repo, undefined, { loginMaxRequests: 50 });

    const login1 = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'dr.gonzalez@medisecretaria.ai',
      password: process.env.ADMIN_PASSWORD || 'MediPro2026!'
    });
    const docHeaders = { authorization: `Bearer ${login1.json.token}` };

    const setupRes = await invokeExpress(app, 'POST', '/api/auth/mfa/setup', {}, docHeaders);
    assert.equal(setupRes.status, 200);
    const secret: string = setupRes.json.secret;
    assert.ok(secret);

    const code = generateTotpCode(secret);
    const enableRes = await invokeExpress(app, 'POST', '/api/auth/mfa/verify-enable', { code }, docHeaders);
    assert.equal(enableRes.status, 200);
    assert.equal(enableRes.json.mfaEnabled, true);

    // Login sin código -> pide mfaRequired
    const noMfaLogin = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'dr.gonzalez@medisecretaria.ai',
      password: process.env.ADMIN_PASSWORD || 'MediPro2026!'
    });
    assert.equal(noMfaLogin.status, 401);
    assert.equal(noMfaLogin.json.mfaRequired, true);

    // Login con código válido -> 200
    const okMfaLogin = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'dr.gonzalez@medisecretaria.ai',
      password: process.env.ADMIN_PASSWORD || 'MediPro2026!',
      totpCode: generateTotpCode(secret)
    });
    assert.equal(okMfaLogin.status, 200);

    // Sanity check helper totp
    assert.ok(generateTotpSecret().length >= 16);
  });
});

describe('Fase 3: Cifrado AES-256-GCM, Auditoría Encadenada, PostgreSQL y Backup/Restore', () => {
  it('cifra datos clínicos en disco con AES-256-GCM y verifica cadena de auditoría SHA-256', async () => {
    const keyHex = crypto.randomBytes(32).toString('hex');
    const filePath = tempFile('aes');
    const repo = new JsonRepository(filePath, keyHex);
    const app = createApp(repo, undefined, { encryptionKeyOverride: keyHex });

    // Health reporta encryptionAtRest: true y engine real 'json-atomic' (incluso si DATABASE_URL estuviera presente)
    const prevDbUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgres://fake:fake@localhost:5432/fake';
    try {
      const healthRes = await invokeExpress(app, 'GET', '/api/health');
      assert.equal(healthRes.status, 200);
      assert.equal(healthRes.json.databaseEngine, 'json-atomic');
      assert.equal(healthRes.json.encryptionAtRest, true);
      assert.equal(healthRes.json.prescriptionRegistered, false);
    } finally {
      if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDbUrl;
    }

    const loginRes = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'dr.gonzalez@medisecretaria.ai',
      password: process.env.ADMIN_PASSWORD || 'MediPro2026!'
    });
    const docHeaders = { authorization: `Bearer ${loginRes.json.token}` };

    const secretAllergy = 'AlergiaSeveraSulfamidasXYZ';
    const patRes = await invokeExpress(
      app,
      'POST',
      '/api/patients',
      {
        name: 'Paciente Cifrado',
        phone: '+5493435778899',
        allergies: secretAllergy,
        medicalHistory: 'AntecedenteUltraConfidencial999'
      },
      docHeaders
    );
    assert.equal(patRes.status, 201);
    assert.equal(patRes.json.allergies, secretAllergy);

    // El archivo crudo en disco NO contiene el texto plano
    const rawDisk = fs.readFileSync(filePath, 'utf-8');
    assert.equal(rawDisk.includes(secretAllergy), false);
    assert.equal(rawDisk.includes('AntecedenteUltraConfidencial999'), false);
    assert.ok(rawDisk.includes('enc:v1:'));

    // Exportación JSON completa del paciente
    const exportRes = await invokeExpress(app, 'GET', `/api/patients/${patRes.json.id}/export`, undefined, docHeaders);
    assert.equal(exportRes.status, 200);
    assert.equal(exportRes.json.patient.allergies, secretAllergy);

    // Verificación de cadena de auditoría SHA-256
    const verifyRes = await invokeExpress(app, 'GET', '/api/audit-logs/verify', undefined, docHeaders);
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.json.valid, true);
    assert.ok(verifyRes.json.total >= 2);

    // Manipular un registro de auditoría en memoria/disco debe romper la verificación
    const logs = await repo.getAuditLogs(DEFAULT_CLINIC_ID, 5);
    logs[0].action = 'tampered.action';
    const chainCheck = await repo.verifyAuditChain(DEFAULT_CLINIC_ID);
    assert.equal(chainCheck.valid, false);
  });

  it('PostgresRepository usa SQL parametrizado con clinic_id y mapea error 23505 a ConflictError', async () => {
    const executedQueries: Array<{ sql: string; params: unknown[] | undefined }> = [];
    const mockClient = {
      query: async (sql: string, params?: unknown[]) => {
        executedQueries.push({ sql, params });
        if (sql.includes('INSERT INTO appointments')) {
          const err: any = new Error('duplicate key value violates unique constraint');
          err.code = '23505';
          throw err;
        }
        if (sql.includes('SELECT * FROM patients')) {
          return {
            rows: [
              {
                id: 'p_pg_1',
                clinic_id: DEFAULT_CLINIC_ID,
                name: 'Paciente PG',
                phone: '+5493435112233',
                dni: '30.111.222',
                insurance_provider: 'OSDE',
                insurance_number: '123',
                created_at: new Date().toISOString()
              }
            ],
            rowCount: 1
          };
        }
        return { rows: [], rowCount: 0 };
      },
      release: () => {}
    };

    const mockPool = {
      connect: async () => mockClient,
      query: mockClient.query,
      end: async () => {}
    } as any;

    const pgRepo = new PostgresRepository(mockPool);
    assert.equal(pgRepo.engine, 'postgresql');

    const patients = await pgRepo.getPatients(DEFAULT_CLINIC_ID);
    assert.equal(patients.length, 1);
    assert.equal(patients[0].name, 'Paciente PG');
    assert.ok(executedQueries.some(q => q.sql.includes("set_config('app.clinic_id'")));

    await assert.rejects(
      () =>
        pgRepo.createAppointment(DEFAULT_CLINIC_ID, {
          patientId: 'p_pg_1',
          patientName: 'Paciente PG',
          patientPhone: '+5493435112233',
          date: '2026-12-05',
          time: '10:00',
          status: 'confirmed',
          reasonForVisit: 'Control'
        }),
      ConflictError
    );
  });

  it('WhatsApp deduplica wamid, usa plantillas fuera de ventana 24h y cola maneja reintentos/dead_letter', async () => {
    const prevSecret = process.env.WHATSAPP_APP_SECRET;
    process.env.WHATSAPP_APP_SECRET = 'secret_meta_p3';
    try {
      const repo = new JsonRepository(tempFile('wa-p3'));
      const app = createApp(repo);

      const bodyStr = JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  contacts: [{ wa_id: '5493435009988', profile: { name: 'Lucía' } }],
                  messages: [{ id: 'wamid.dup.1', from: '5493435009988', type: 'text', text: { body: 'Hola' } }]
                }
              }
            ]
          }
        ]
      });
      const sig = `sha256=${crypto.createHmac('sha256', 'secret_meta_p3').update(bodyStr).digest('hex')}`;

      const first = await invokeExpress(app, 'POST', '/api/webhooks/whatsapp', bodyStr, { 'x-hub-signature-256': sig });
      assert.equal(first.status, 200);
      assert.equal(first.json.received, 1);
      assert.equal(first.json.deduplicated, 0);

      // Reintento del mismo wamid -> deduplicado!
      const dup = await invokeExpress(app, 'POST', '/api/webhooks/whatsapp', bodyStr, { 'x-hub-signature-256': sig });
      assert.equal(dup.status, 200);
      assert.equal(dup.json.received, 0);
      assert.equal(dup.json.deduplicated, 1);

      // Ventana 24h
      assert.equal(isWithin24hWindow(null), false);
      assert.equal(isWithin24hWindow(new Date(Date.now() - 25 * 3600 * 1000).toISOString()), false);
      assert.equal(isWithin24hWindow(new Date(Date.now() - 2 * 3600 * 1000).toISOString()), true);

      // Cola con fallo simulado -> marca failed con retry y luego dead_letter
      const repoQueue = new JsonRepository(tempFile('queue-p3'));
      const todayStr = getTodayDateStr();
      const failRun = await runReminder24hCheck(
        repoQueue,
        DEFAULT_CLINIC_ID,
        todayStr,
        undefined,
        async () => ({ sent: false, simulated: false, usedTemplate: true, error: 'Meta timeout' })
      );
      assert.equal(failRun.processed, 0);
      assert.deepEqual(failRun.failedIds, ['a5']);

      const jobs = await repoQueue.getReminderJobs(DEFAULT_CLINIC_ID);
      assert.equal(jobs[0].status, 'failed');
      assert.equal(jobs[0].attempts, 1);
      assert.equal(jobs[0].usedTemplate, true);

      // Forzar nextRetryAt al pasado y maxAttempts = 2 para verificar transición a dead_letter
      await repoQueue.updateReminderJob(DEFAULT_CLINIC_ID, jobs[0].id, {
        maxAttempts: 2,
        nextRetryAt: addDaysToDateStr(todayStr, -1) + 'T00:00:00.000Z'
      });
      const deadRun = await runReminder24hCheck(
        repoQueue,
        DEFAULT_CLINIC_ID,
        todayStr,
        undefined,
        async () => ({ sent: false, simulated: false, usedTemplate: true, error: 'Meta permanent failure' })
      );
      assert.deepEqual(deadRun.deadLetterIds, ['a5']);
    } finally {
      if (prevSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
      else process.env.WHATSAPP_APP_SECRET = prevSecret;
    }
  });

  it('ejecuta backup y restore verificando checksum SHA-256', () => {
    const sourceFile = tempFile('backup-src');
    const bkpDir = tempDir('backup-dir');
    new JsonRepository(sourceFile);

    const backup = createJsonBackup(sourceFile, bkpDir);
    assert.ok(fs.existsSync(backup.backupFile));
    assert.ok(fs.existsSync(backup.checksumFile));

    const restoreTarget = tempFile('restore-dst');
    const restored = restoreJsonBackup(backup.backupFile, restoreTarget);
    assert.equal(restored.sha256, backup.sha256);
    assert.ok(fs.existsSync(restoreTarget));

    // Corromper backup debe hacer fallar restoreJsonBackup por checksum SHA-256
    fs.appendFileSync(backup.backupFile, ' ');
    assert.throws(() => restoreJsonBackup(backup.backupFile, restoreTarget), /SHA-256/);
  });
});
