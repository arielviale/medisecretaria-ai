import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { PassThrough } from 'node:stream';

import { hashPassword, verifyPassword, signJwt, verifyJwt } from '../server/security.js';
import { Database } from '../server/db.js';
import { AISecretaryEngine } from '../server/aiSecretary.js';
import { createApp } from '../server/index.js';
import { runReminder24hCheck } from '../server/reminderScheduler.js';
import { addDaysToDateStr, getTodayDateStr } from '../src/utils/dateTime.js';

const tempFiles: string[] = [];

function createTempDb(): Database {
  const filePath = path.join(os.tmpdir(), `medisecretaria-p2-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  tempFiles.push(filePath);
  return new Database(filePath);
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
): Promise<{ status: number; json: any; text: string }> {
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
      resolve({ status: res.statusCode, json: parsed, text: raw });
      return res;
    }) as any;

    (app as any)(req, res, (err?: unknown) => {
      if (err) reject(err);
    });

    if (payload) req.push(payload);
    req.push(null);
  });
}

describe('Fase 2: Criptografía Scrypt & JWT', () => {
  it('hashea y verifica contraseñas con scrypt rechazando claves incorrectas', () => {
    const hash = hashPassword('ClaveSegura2026!');
    assert.ok(hash.startsWith('scrypt$'));
    assert.equal(verifyPassword('ClaveSegura2026!', hash), true);
    assert.equal(verifyPassword('ClaveErronea', hash), false);
    assert.equal(verifyPassword('ClaveSegura2026!', 'formato-invalido'), false);
  });

  it('firma y verifica JWT HS256 detectando manipulación o expiración', () => {
    const secret = 'test-secret-key-medisecretaria';
    const token = signJwt(
      { sub: 'u1', email: 'doc@test.ai', name: 'Dr. Test', role: 'doctor' },
      secret,
      3600
    );

    const decoded = verifyJwt(token, secret);
    assert.ok(decoded);
    assert.equal(decoded.sub, 'u1');
    assert.equal(decoded.role, 'doctor');

    // Token manipulado
    const tampered = `${token.slice(0, -3)}xxx`;
    assert.equal(verifyJwt(tampered, secret), null);

    // Token expirado
    const expired = signJwt(
      { sub: 'u1', email: 'doc@test.ai', name: 'Dr. Test', role: 'doctor' },
      secret,
      -10
    );
    assert.equal(verifyJwt(expired, secret), null);
  });
});

describe('Fase 2: Auth, RBAC, Rate Limit y Auditoría', () => {
  it('protege endpoints con 401 sin token y aplica RBAC 403 para rol secretary', async () => {
    const testDb = createTempDb();
    const app = createApp(testDb, new AISecretaryEngine(testDb));

    // Sin token -> 401
    const unauthPatients = await invokeExpress(app, 'GET', '/api/patients');
    assert.equal(unauthPatients.status, 401);

    // Login real con contraseña inválida -> 401
    const badLogin = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'dr.gonzalez@medisecretaria.ai',
      password: 'wrong'
    });
    assert.equal(badLogin.status, 401);

    // Login como Secretaría -> puede leer pacientes (200) pero recibe 403 en historia clínica, config y audit-logs
    const secLogin = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'secretaria@medisecretaria.ai',
      password: process.env.SECRETARY_PASSWORD || 'Secre2026!'
    });
    assert.equal(secLogin.status, 200);
    const secHeaders = { authorization: `Bearer ${secLogin.json.token}` };

    const secPatients = await invokeExpress(app, 'GET', '/api/patients', undefined, secHeaders);
    assert.equal(secPatients.status, 200);

    const secClinicalWrite = await invokeExpress(
      app,
      'POST',
      '/api/clinical-records',
      { patientId: 'p1', diagnosis: 'Prueba' },
      secHeaders
    );
    assert.equal(secClinicalWrite.status, 403);

    const secConfigWrite = await invokeExpress(
      app,
      'POST',
      '/api/config',
      { doctorName: 'Cambio no autorizado' },
      secHeaders
    );
    assert.equal(secConfigWrite.status, 403);

    const secAudit = await invokeExpress(app, 'GET', '/api/audit-logs', undefined, secHeaders);
    assert.equal(secAudit.status, 403);

    // Login como Doctor -> accede a AI SOAP y Audit Logs
    const docLogin = await invokeExpress(app, 'POST', '/api/auth/login', {
      email: 'dr.gonzalez@medisecretaria.ai',
      password: process.env.ADMIN_PASSWORD || 'MediPro2026!'
    });
    assert.equal(docLogin.status, 200);
    const docHeaders = { authorization: `Bearer ${docLogin.json.token}` };

    const soapRes = await invokeExpress(
      app,
      'POST',
      '/api/ai/synthesize-soap',
      {
        patientId: 'p1',
        dictation: 'Faringitis aguda con exudado. Indico Amoxicilina 875mg cada 12h.'
      },
      docHeaders
    );
    assert.equal(soapRes.status, 200);
    assert.equal(soapRes.json.source, 'local');
    assert.ok(soapRes.json.allergyWarnings.length > 0);
    assert.ok(soapRes.json.disclaimer.includes('Borrador asistido por IA'));

    const auditRes = await invokeExpress(app, 'GET', '/api/audit-logs?limit=10', undefined, docHeaders);
    assert.equal(auditRes.status, 200);
    assert.ok(Array.isArray(auditRes.json));
    assert.ok(auditRes.json.some((log: any) => log.action === 'ai.synthesize_soap'));
  });

  it('aplica rate limiting (429) al superar el máximo de intentos en login', async () => {
    const testDb = createTempDb();
    const app = createApp(testDb, new AISecretaryEngine(testDb), { loginMaxRequests: 2 });

    const r1 = await invokeExpress(app, 'POST', '/api/auth/login', { email: 'a@b.com', password: '123' });
    const r2 = await invokeExpress(app, 'POST', '/api/auth/login', { email: 'a@b.com', password: '123' });
    const r3 = await invokeExpress(app, 'POST', '/api/auth/login', { email: 'a@b.com', password: '123' });

    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 429);
  });
});

describe('Fase 2: Meta WhatsApp Webhook & Scheduler 24h', () => {
  it('verifica challenge GET y firma HMAC-SHA256 en POST /api/webhooks/whatsapp', async () => {
    const prevVerify = process.env.WHATSAPP_VERIFY_TOKEN;
    const prevSecret = process.env.WHATSAPP_APP_SECRET;
    process.env.WHATSAPP_VERIFY_TOKEN = 'mi_token_verificacion';
    process.env.WHATSAPP_APP_SECRET = 'mi_secreto_app_meta';

    try {
      const testDb = createTempDb();
      const app = createApp(testDb, new AISecretaryEngine(testDb));

      // Challenge válido -> 200
      const okGet = await invokeExpress(
        app,
        'GET',
        '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=mi_token_verificacion&hub.challenge=123456'
      );
      assert.equal(okGet.status, 200);
      assert.equal(okGet.text, '123456');

      // Challenge inválido -> 403
      const badGet = await invokeExpress(
        app,
        'GET',
        '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=incorrecto&hub.challenge=123456'
      );
      assert.equal(badGet.status, 403);

      const webhookBody = JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  contacts: [{ wa_id: '5493435001122', profile: { name: 'Carlos Prueba' } }],
                  messages: [{ id: 'wamid.1', from: '5493435001122', type: 'text', text: { body: 'Hola quiero turno' } }]
                }
              }
            ]
          }
        ]
      });

      // Sin firma válida -> 401
      const badPost = await invokeExpress(app, 'POST', '/api/webhooks/whatsapp', webhookBody, {
        'x-hub-signature-256': 'sha256=invalida'
      });
      assert.equal(badPost.status, 401);

      // Con firma HMAC-SHA256 válida -> 200 y guarda respuesta de Secretaria IA
      const validSig = `sha256=${crypto.createHmac('sha256', 'mi_secreto_app_meta').update(webhookBody).digest('hex')}`;
      const okPost = await invokeExpress(app, 'POST', '/api/webhooks/whatsapp', webhookBody, {
        'x-hub-signature-256': validSig
      });
      assert.equal(okPost.status, 200);
      assert.equal(okPost.json.received, 1);
      const msgs = testDb.getMessages('+5493435001122');
      assert.equal(msgs.length, 2); // patient + assistant
    } finally {
      if (prevVerify === undefined) delete process.env.WHATSAPP_VERIFY_TOKEN;
      else process.env.WHATSAPP_VERIFY_TOKEN = prevVerify;
      if (prevSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
      else process.env.WHATSAPP_APP_SECRET = prevSecret;
    }
  });

  it('despacha recordatorios 24h de forma idempotente sin duplicar envíos', async () => {
    const testDb = createTempDb();
    const todayStr = getTodayDateStr();

    // En seed inicial existe a5 para mañana confirmado sin reminder24hSentAt
    const firstRun = await runReminder24hCheck(testDb, todayStr);
    assert.equal(firstRun.processed, 1);
    assert.deepEqual(firstRun.sentIds, ['a5']);

    const secondRun = await runReminder24hCheck(testDb, todayStr);
    assert.equal(secondRun.processed, 0);
    assert.deepEqual(secondRun.sentIds, []);

    const appt = testDb.getAppointmentById('a5');
    assert.ok(appt?.reminder24hSentAt);
    assert.equal(addDaysToDateStr(todayStr, 1), appt?.date);
  });
});
