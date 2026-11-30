import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ZodSchema } from 'zod';
import { ConflictError, DataRepository } from './repository.js';
import { initializeRepository } from './dbFactory.js';
import { AISecretaryEngine } from './aiSecretary.js';
import { getAvailableSlotsForDate, hasAppointmentConflict } from './availability.js';
import { getEnvConfig, validateProductionEnv } from './env.js';
import { isFieldEncryptionEnabled } from './cryptoField.js';
import { buildTotpUri, generateTotpSecret, verifyTotpCode } from './totp.js';
import { getPrescriptionProviderStatus } from './prescriptionAdapter.js';
import { logError, logInfo, logWarn, MetricsCollector, observabilityMiddleware } from './observability.js';
import {
  AuthenticatedRequest,
  clearAuthCookies,
  createAuthMiddleware,
  createCsrfMiddleware,
  createRateLimiter,
  hashOpaqueToken,
  hashPassword,
  requireRole,
  securityHeadersMiddleware,
  setAuthCookies,
  signJwt,
  verifyPassword
} from './security.js';
import {
  changePasswordSchema,
  createAppointmentSchema,
  createClinicalRecordSchema,
  createPatientSchema,
  createUserSchema,
  loginSchema,
  mfaCodeSchema,
  requestResetSchema,
  resetPasswordSchema,
  synthesizeSoapSchema,
  updateAppointmentSchema,
  updateConfigSchema,
  updatePatientSchema,
  updateUserSchema,
  whatsappChatSchema,
  doctorReplySchema
} from './schemas.js';
import { synthesizeClinicalSoapWithAI } from './llmService.js';
import {
  extractIncomingMetaMessages,
  extractMetaStatusUpdates,
  isWhatsAppCloudConfigured,
  sendWhatsAppTextMessage,
  verifyMetaWebhookSignature
} from './whatsappCloud.js';
import { runReminder24hCheck, startReminderScheduler } from './reminderScheduler.js';
import {
  AuthUser,
  OperationalMetrics,
  StatsSummary,
  SystemCapabilities
} from '../src/types/index.js';
import { getTodayDateStr } from '../src/utils/dateTime.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const APP_VERSION = '2.0.0';

function getParamId(req: Request, key = 'id'): string {
  const val = req.params[key];
  return Array.isArray(val) ? (val[0] || '') : (val || '');
}

function parseBody<T>(schema: ZodSchema<T>, body: unknown): { ok: true; data: T } | { ok: false; error: string } {
  const parsed = schema.safeParse(body ?? {});
  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }
  const firstIssue = parsed.error.issues[0];
  return { ok: false, error: firstIssue?.message || 'Datos de entrada inválidos.' };
}

export function getSystemCapabilities(repo: DataRepository, encryptionKeyOverride?: string): SystemCapabilities {
  const env = getEnvConfig();
  return {
    aiProvider: env.llmProvider,
    whatsappCloudConfigured: isWhatsAppCloudConfigured(),
    demoMode: env.enableDemoMode,
    databaseEngine: repo.engine,
    encryptionAtRest: isFieldEncryptionEnabled(encryptionKeyOverride),
    multiTenant: true,
    prescriptionRegistered: getPrescriptionProviderStatus(env.prescriptionProvider).registeredInReNaPDiS,
    version: APP_VERSION
  };
}

export interface CreateAppOptions {
  loginMaxRequests?: number;
  aiMaxRequests?: number;
  encryptionKeyOverride?: string;
}

export function createApp(
  repo: DataRepository,
  secretary: AISecretaryEngine = new AISecretaryEngine(repo),
  options: CreateAppOptions = {}
) {
  const app = express();
  const env = getEnvConfig();
  const metrics = new MetricsCollector();

  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware(env.nodeEnv === 'production'));
  app.use(observabilityMiddleware(metrics));

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (env.allowedOrigins.length === 0) return callback(null, true);
        if (env.allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error('Origen no autorizado por CORS'));
      },
      credentials: true
    })
  );

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as AuthenticatedRequest).rawBody = buf;
      }
    })
  );

  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: options.loginMaxRequests ?? 20
  });

  const aiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: options.aiMaxRequests ?? 40
  });

  const requireAuth = createAuthMiddleware(
    () => getEnvConfig().jwtSecret,
    (jti, userId, clinicId) => repo.isSessionValid(jti, userId, clinicId)
  );
  const csrfMiddleware = createCsrfMiddleware();

  const audit = async (
    req: AuthenticatedRequest,
    action: string,
    resource: string,
    resourceId?: string,
    metadata?: Record<string, unknown>
  ) => {
    if (!req.authUser) return;
    await repo.addAuditLog(req.authUser.clinicId, {
      userId: req.authUser.sub,
      userEmail: req.authUser.email,
      role: req.authUser.role,
      action,
      resource,
      resourceId,
      metadata
    });
  };

  // --- RUTAS PÚBLICAS ---

  app.get('/api/health', (_req, res) => {
    const caps = getSystemCapabilities(repo, options.encryptionKeyOverride);
    res.status(200).json({
      status: 'ok',
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      ...caps
    });
  });

  app.post('/api/auth/login', loginLimiter, async (req, res, next) => {
    try {
      const currentEnv = getEnvConfig();
      const parsed = parseBody(loginSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const { email, password, totpCode, demoMode, demoRole } = parsed.data;
      let matchedUser;

      if (demoMode === true) {
        if (!currentEnv.enableDemoMode) {
          return res.status(403).json({ error: 'El modo demostración está deshabilitado en este servidor.' });
        }
        const targetEmail =
          demoRole === 'secretary' ? 'secretaria@medisecretaria.ai' : (currentEnv.adminEmail || 'dr.gonzalez@medisecretaria.ai');
        matchedUser = await repo.getUserByEmail(targetEmail);
      } else {
        if (!email || !password) {
          return res.status(400).json({ error: 'Ingresá correo electrónico y contraseña.' });
        }

        const candidate = await repo.getUserByEmail(email);
        if (!candidate || !candidate.active) {
          return res.status(401).json({ error: 'Credenciales inválidas. Verificá tu correo y contraseña.' });
        }

        if (candidate.lockedUntil && new Date(candidate.lockedUntil).getTime() > Date.now()) {
          return res.status(423).json({
            error: 'Cuenta bloqueada temporalmente por múltiples intentos fallidos. Intentá nuevamente en unos minutos.'
          });
        }

        if (!verifyPassword(password, candidate.passwordHash)) {
          const failure = await repo.recordLoginFailure(candidate.id, 5, 15);
          await repo.addAuditLog(candidate.clinicId, {
            userId: candidate.id,
            userEmail: candidate.email,
            role: candidate.role,
            action: 'auth.login_failed',
            resource: 'session',
            metadata: { attempts: failure.attempts, locked: Boolean(failure.lockedUntil) }
          });
          if (failure.lockedUntil) {
            return res.status(423).json({
              error: 'Cuenta bloqueada temporalmente por 15 minutos tras múltiples intentos fallidos.'
            });
          }
          return res.status(401).json({ error: 'Credenciales inválidas. Verificá tu correo y contraseña.' });
        }

        if (candidate.mfaEnabled) {
          if (!totpCode) {
            return res.status(401).json({ error: 'Ingresá el código de 6 dígitos de tu autenticador (2FA).', mfaRequired: true });
          }
          if (!candidate.mfaSecret || !verifyTotpCode(candidate.mfaSecret, totpCode)) {
            return res.status(401).json({ error: 'Código 2FA inválido o expirado.', mfaRequired: true });
          }
        }

        await repo.resetLoginFailures(candidate.id);
        matchedUser = candidate;
      }

      if (!matchedUser || !matchedUser.active) {
        return res.status(401).json({ error: 'Usuario no habilitado.' });
      }

      const jti = crypto.randomUUID();
      const csrfToken = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + currentEnv.jwtTtlSeconds * 1000).toISOString();

      await repo.createSession({
        jti,
        userId: matchedUser.id,
        clinicId: matchedUser.clinicId,
        expiresAt,
        createdAt: new Date().toISOString()
      });

      const token = signJwt(
        {
          jti,
          sub: matchedUser.id,
          clinicId: matchedUser.clinicId,
          email: matchedUser.email,
          name: matchedUser.name,
          role: matchedUser.role,
          licenseNumber: matchedUser.licenseNumber
        },
        currentEnv.jwtSecret,
        currentEnv.jwtTtlSeconds
      );

      setAuthCookies(res, token, csrfToken, currentEnv.jwtTtlSeconds);

      await repo.addAuditLog(matchedUser.clinicId, {
        userId: matchedUser.id,
        userEmail: matchedUser.email,
        role: matchedUser.role,
        action: demoMode === true ? 'auth.login_demo' : 'auth.login',
        resource: 'session',
        resourceId: jti
      });

      const publicUser: AuthUser = {
        id: matchedUser.id,
        clinicId: matchedUser.clinicId,
        email: matchedUser.email,
        name: matchedUser.name,
        role: matchedUser.role,
        licenseNumber: matchedUser.licenseNumber,
        mfaEnabled: matchedUser.mfaEnabled,
        mustChangePassword: matchedUser.mustChangePassword,
        active: matchedUser.active
      };

      return res.json({
        success: true,
        token,
        csrfToken,
        user: publicUser,
        system: getSystemCapabilities(repo, options.encryptionKeyOverride)
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/request-reset', loginLimiter, async (req, res, next) => {
    try {
      const parsed = parseBody(requestResetSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const user = await repo.getUserByEmail(parsed.data.email);
      let devResetToken: string | undefined;

      if (user && user.active) {
        const rawToken = crypto.randomBytes(24).toString('hex');
        const tokenHash = hashOpaqueToken(rawToken);
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
        await repo.createPasswordResetToken(user.id, tokenHash, expiresAt);
        await repo.addAuditLog(user.clinicId, {
          userId: user.id,
          userEmail: user.email,
          role: user.role,
          action: 'auth.password_reset_requested',
          resource: 'users',
          resourceId: user.id
        });
        if (getEnvConfig().nodeEnv !== 'production') {
          devResetToken = rawToken;
        }
      }

      return res.json({
        success: true,
        message: 'Si el correo existe en el sistema, se generó la solicitud de restablecimiento.',
        ...(devResetToken ? { devResetToken } : {})
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/reset-password', loginLimiter, async (req, res, next) => {
    try {
      const parsed = parseBody(resetPasswordSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const tokenHash = hashOpaqueToken(parsed.data.token);
      const record = await repo.consumePasswordResetToken(tokenHash);
      if (!record) {
        return res.status(400).json({ error: 'El token de restablecimiento es inválido o ya expiró.' });
      }

      await repo.updateUserPassword(record.userId, hashPassword(parsed.data.newPassword), true);
      await repo.revokeAllUserSessions(record.userId);

      const user = await repo.getUserById(record.userId);
      if (user) {
        await repo.addAuditLog(user.clinicId, {
          userId: user.id,
          userEmail: user.email,
          role: user.role,
          action: 'auth.password_reset_completed',
          resource: 'users',
          resourceId: user.id
        });
      }

      return res.json({ success: true, message: 'Contraseña actualizada. Ya podés iniciar sesión.' });
    } catch (err) {
      return next(err);
    }
  });

  // Meta WhatsApp Webhook (público, protegido por verify_token y HMAC-SHA256)
  app.get('/api/webhooks/whatsapp', (req, res) => {
    const currentEnv = getEnvConfig();
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (
      mode === 'subscribe' &&
      currentEnv.whatsappVerifyToken &&
      token === currentEnv.whatsappVerifyToken &&
      typeof challenge === 'string'
    ) {
      return res.status(200).send(challenge);
    }
    return res.status(403).json({ error: 'Token de verificación de webhook inválido.' });
  });

  app.post('/api/webhooks/whatsapp', async (req: AuthenticatedRequest, res, next) => {
    try {
      const currentEnv = getEnvConfig();
      if (currentEnv.whatsappAppSecret) {
        const sigHeader = req.headers['x-hub-signature-256'];
        const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
        const raw = req.rawBody ?? Buffer.from(JSON.stringify(req.body || {}), 'utf-8');
        if (!verifyMetaWebhookSignature(raw, signature, currentEnv.whatsappAppSecret)) {
          return res.status(401).json({ error: 'Firma HMAC de Meta Webhook inválida.' });
        }
      }

      const defaultClinicId = await repo.getDefaultClinicId();
      const incoming = extractIncomingMetaMessages(req.body);
      const statusUpdates = extractMetaStatusUpdates(req.body);

      let processed = 0;
      let deduplicated = 0;

      for (const msg of incoming) {
        const clinic = msg.phoneNumberId
          ? (await repo.getClinicByWhatsappPhoneNumberId(msg.phoneNumberId)) || (await repo.getClinic(defaultClinicId))
          : await repo.getClinic(defaultClinicId);
        const clinicId = clinic?.id || defaultClinicId;

        if (msg.messageId && (await repo.hasProcessedWebhookMessage(clinicId, msg.messageId))) {
          deduplicated += 1;
          continue;
        }

        const reply = await secretary.processPatientMessage(clinicId, msg.from, msg.name, msg.text, msg.messageId);
        if (reply) {
          const delivery = await sendWhatsAppTextMessage(msg.from, reply.text, clinic?.whatsappPhoneNumberId);
          if (delivery.messageId) {
            await repo.updateMessageDeliveryStatus(clinicId, delivery.messageId, 'sent');
          }
        }
        processed += 1;
      }

      for (const st of statusUpdates) {
        const clinic = st.phoneNumberId
          ? (await repo.getClinicByWhatsappPhoneNumberId(st.phoneNumberId)) || (await repo.getClinic(defaultClinicId))
          : await repo.getClinic(defaultClinicId);
        const clinicId = clinic?.id || defaultClinicId;
        await repo.updateMessageDeliveryStatus(clinicId, st.externalMessageId, st.status, st.failureReason);
      }

      return res.status(200).json({ received: processed, deduplicated, statusesUpdated: statusUpdates.length });
    } catch (err) {
      return next(err);
    }
  });

  // --- RUTAS AUTENTICADAS + CSRF ---
  app.use('/api', requireAuth);
  app.use('/api', csrfMiddleware);

  app.post('/api/auth/logout', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (req.authUser) {
        await repo.revokeSession(req.authUser.jti);
        await audit(req, 'auth.logout', 'session', req.authUser.jti);
      }
      clearAuthCookies(res);
      return res.json({ success: true });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/auth/me', async (req: AuthenticatedRequest, res, next) => {
    try {
      const auth = req.authUser!;
      const userRecord = await repo.getUserById(auth.sub);
      const user: AuthUser = {
        id: auth.sub,
        clinicId: auth.clinicId,
        email: auth.email,
        name: userRecord?.name || auth.name,
        role: auth.role,
        licenseNumber: userRecord?.licenseNumber || auth.licenseNumber,
        mfaEnabled: Boolean(userRecord?.mfaEnabled),
        mustChangePassword: Boolean(userRecord?.mustChangePassword),
        active: userRecord ? userRecord.active : true
      };
      return res.json({ user, system: getSystemCapabilities(repo, options.encryptionKeyOverride) });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/change-password', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = parseBody(changePasswordSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const user = await repo.getUserById(req.authUser!.sub);
      if (!user || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
        return res.status(401).json({ error: 'La contraseña actual es incorrecta.' });
      }

      await repo.updateUserPassword(user.id, hashPassword(parsed.data.newPassword), true);
      await repo.revokeAllUserSessions(user.id, req.authUser!.jti);
      await audit(req, 'auth.password_changed', 'users', user.id);

      return res.json({ success: true, message: 'Contraseña actualizada correctamente.' });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/mfa/setup', async (req: AuthenticatedRequest, res, next) => {
    try {
      const user = await repo.getUserById(req.authUser!.sub);
      if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });

      const secret = generateTotpSecret();
      await repo.setUserMfa(user.id, secret, false);
      return res.json({
        secret,
        otpauthUri: buildTotpUri(secret, user.email)
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/mfa/verify-enable', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = parseBody(mfaCodeSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const user = await repo.getUserById(req.authUser!.sub);
      if (!user?.mfaSecret) {
        return res.status(400).json({ error: 'Primero debés iniciar la configuración 2FA.' });
      }
      if (!verifyTotpCode(user.mfaSecret, parsed.data.code)) {
        return res.status(400).json({ error: 'Código TOTP inválido. Verificá la hora de tu dispositivo.' });
      }

      await repo.setUserMfa(user.id, user.mfaSecret, true);
      await audit(req, 'auth.mfa_enabled', 'users', user.id);
      return res.json({ success: true, mfaEnabled: true });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/mfa/disable', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = parseBody(mfaCodeSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const user = await repo.getUserById(req.authUser!.sub);
      if (!user?.mfaEnabled || !user.mfaSecret) {
        return res.status(400).json({ error: '2FA no está activo.' });
      }
      if (!verifyTotpCode(user.mfaSecret, parsed.data.code)) {
        return res.status(401).json({ error: 'Código 2FA inválido.' });
      }

      await repo.setUserMfa(user.id, null, false);
      await audit(req, 'auth.mfa_disabled', 'users', user.id);
      return res.json({ success: true, mfaEnabled: false });
    } catch (err) {
      return next(err);
    }
  });

  // --- GESTIÓN DE USUARIOS DE LA CLÍNICA ---
  app.get('/api/users', requireRole('admin', 'doctor'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const users = await repo.getUsersForClinic(req.authUser!.clinicId);
      return res.json(users);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/users', requireRole('admin', 'doctor'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = parseBody(createUserSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const created = await repo.createUserForClinic(req.authUser!.clinicId, {
        email: parsed.data.email,
        name: parsed.data.name,
        role: parsed.data.role,
        licenseNumber: parsed.data.licenseNumber,
        passwordHash: hashPassword(parsed.data.temporaryPassword),
        mustChangePassword: true
      });
      await audit(req, 'user.create', 'users', created.id, { role: created.role });
      return res.status(201).json(created);
    } catch (err) {
      return next(err);
    }
  });

  app.patch('/api/users/:id', requireRole('admin', 'doctor'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const userId = getParamId(req);
      const parsed = parseBody(updateUserSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      if (userId === req.authUser!.sub && parsed.data.active === false) {
        return res.status(400).json({ error: 'No podés desactivar tu propia cuenta.' });
      }

      const updated = await repo.updateUserInClinic(req.authUser!.clinicId, userId, parsed.data);
      if (!updated) return res.status(404).json({ error: 'Usuario no encontrado en este consultorio.' });

      await audit(req, 'user.update', 'users', userId, { active: updated.active, role: updated.role });
      return res.json(updated);
    } catch (err) {
      return next(err);
    }
  });

  // --- AUDITORÍA & OBSERVABILIDAD ---
  app.get('/api/audit-logs', requireRole('admin', 'doctor'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const limit = Number(req.query.limit) || 50;
      const logs = await repo.getAuditLogs(req.authUser!.clinicId, limit);
      return res.json(logs);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/audit-logs/verify', requireRole('admin', 'doctor'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await repo.verifyAuditChain(req.authUser!.clinicId);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/metrics', requireRole('admin', 'doctor'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const clinicId = req.authUser!.clinicId;
      const [messages, jobs, chain] = await Promise.all([
        repo.getMessages(clinicId),
        repo.getReminderJobs(clinicId, 200),
        repo.verifyAuditChain(clinicId)
      ]);

      const httpSnap = metrics.snapshot();
      const payload: OperationalMetrics = {
        ...httpSnap,
        whatsappSent: messages.filter(m => m.deliveryStatus === 'sent' || m.deliveryStatus === 'delivered' || m.deliveryStatus === 'read').length,
        whatsappFailed: messages.filter(m => m.deliveryStatus === 'failed').length,
        reminderJobsPending: jobs.filter(j => j.status === 'pending' || j.status === 'failed').length,
        reminderJobsDeadLetter: jobs.filter(j => j.status === 'dead_letter').length,
        auditChainValid: chain.valid
      };

      return res.json(payload);
    } catch (err) {
      return next(err);
    }
  });

  // --- AI CLINICAL ASSISTANT ---
  app.post('/api/ai/synthesize-soap', requireRole('admin', 'doctor'), aiLimiter, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = parseBody(synthesizeSoapSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const patient = parsed.data.patientId
        ? await repo.getPatientById(req.authUser!.clinicId, parsed.data.patientId)
        : undefined;

      const result = await synthesizeClinicalSoapWithAI(parsed.data.dictation, patient);

      await audit(req, 'ai.synthesize_soap', 'clinical_assistant', patient?.id, {
        source: result.source,
        allergyWarningsCount: result.allergyWarnings.length
      });

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  // --- RECORDATORIOS 24H ---
  app.get('/api/reminders/jobs', async (req: AuthenticatedRequest, res, next) => {
    try {
      const jobs = await repo.getReminderJobs(req.authUser!.clinicId, 50);
      return res.json(jobs);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/reminders/run', requireRole('admin', 'doctor', 'secretary'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const auth = req.authUser!;
      const summary = await runReminder24hCheck(repo, auth.clinicId, getTodayDateStr(), {
        id: auth.sub,
        email: auth.email,
        role: auth.role
      });
      return res.json(summary);
    } catch (err) {
      return next(err);
    }
  });

  // --- DOCTOR / CLINIC CONFIG ---
  app.get('/api/config', async (req: AuthenticatedRequest, res, next) => {
    try {
      const clinic = await repo.getClinic(req.authUser!.clinicId);
      if (!clinic) return res.status(404).json({ error: 'Consultorio no encontrado.' });
      return res.json(clinic);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/config', requireRole('admin', 'doctor'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = parseBody(updateConfigSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const current = await repo.getClinic(req.authUser!.clinicId);
      if (!current) return res.status(404).json({ error: 'Consultorio no encontrado.' });

      const nextStart = parsed.data.startTime ?? current.startTime;
      const nextEnd = parsed.data.endTime ?? current.endTime;
      if (nextStart >= nextEnd) {
        return res.status(400).json({ error: 'El horario de inicio debe ser anterior al de fin.' });
      }

      const updated = await repo.updateClinicConfig(req.authUser!.clinicId, parsed.data);
      await audit(req, 'config.update', 'clinics', req.authUser!.clinicId);
      return res.json(updated);
    } catch (err) {
      return next(err);
    }
  });

  // --- AVAILABILITY ---
  app.get('/api/availability', async (req: AuthenticatedRequest, res, next) => {
    try {
      const dateParam = typeof req.query.date === 'string' && DATE_REGEX.test(req.query.date)
        ? req.query.date
        : getTodayDateStr();

      const clinic = await repo.getClinic(req.authUser!.clinicId);
      if (!clinic) return res.status(404).json({ error: 'Consultorio no encontrado.' });
      const appointments = await repo.getAppointments(req.authUser!.clinicId);
      const result = getAvailableSlotsForDate(dateParam, clinic, appointments, {
        excludePastIfToday: dateParam === getTodayDateStr()
      });
      return res.json({ date: dateParam, ...result });
    } catch (err) {
      return next(err);
    }
  });

  // --- RESET DEMO ---
  app.post('/api/reset-demo', requireRole('admin', 'doctor'), async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!getEnvConfig().enableDemoMode) {
        return res.status(403).json({ error: 'Reinicio de demo deshabilitado en entorno de producción.' });
      }
      await repo.resetDemoData(req.authUser!.clinicId);
      await audit(req, 'demo.reset', 'database', req.authUser!.clinicId);
      return res.json({ success: true, message: 'Datos de demo reiniciados exitosamente.' });
    } catch (err) {
      return next(err);
    }
  });

  // --- PATIENTS ---
  app.get('/api/patients', async (req: AuthenticatedRequest, res, next) => {
    try {
      const patients = await repo.getPatients(req.authUser!.clinicId);
      return res.json(patients);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/patients/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const patient = await repo.getPatientById(req.authUser!.clinicId, getParamId(req));
      if (!patient) return res.status(404).json({ error: 'Paciente no encontrado' });
      return res.json(patient);
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/patients/:id/export', async (req: AuthenticatedRequest, res, next) => {
    try {
      const patientId = getParamId(req);
      const bundle = await repo.exportPatientData(req.authUser!.clinicId, patientId);
      if (!bundle) return res.status(404).json({ error: 'Paciente no encontrado' });
      await audit(req, 'patient.export', 'patients', patientId);
      return res.json(bundle);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/patients', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = parseBody(createPatientSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const newPatient = await repo.createPatient(req.authUser!.clinicId, {
        name: parsed.data.name,
        phone: parsed.data.phone,
        dni: parsed.data.dni || 'En trámite',
        insuranceProvider: parsed.data.insuranceProvider || 'Particular',
        insuranceNumber: parsed.data.insuranceNumber || '-',
        birthDate: parsed.data.birthDate,
        allergies: parsed.data.allergies,
        medicalHistory: parsed.data.medicalHistory,
        consent: parsed.data.consent || {
          clinicalDataAccepted: true,
          whatsappOptIn: true,
          consentedAt: new Date().toISOString(),
          channel: 'presencial'
        }
      });

      await audit(req, 'patient.create', 'patients', newPatient.id);
      return res.status(201).json(newPatient);
    } catch (err) {
      return next(err);
    }
  });

  app.put('/api/patients/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const patientId = getParamId(req);
      const parsed = parseBody(updatePatientSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const updated = await repo.updatePatient(req.authUser!.clinicId, patientId, parsed.data);
      if (!updated) return res.status(404).json({ error: 'Paciente no encontrado' });

      await audit(req, 'patient.update', 'patients', patientId);
      return res.json(updated);
    } catch (err) {
      return next(err);
    }
  });

  // --- APPOINTMENTS ---
  app.get('/api/appointments', async (req: AuthenticatedRequest, res, next) => {
    try {
      const appts = await repo.getAppointments(req.authUser!.clinicId);
      return res.json(appts);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/appointments', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = parseBody(createAppointmentSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const clinicId = req.authUser!.clinicId;
      const existingAppts = await repo.getAppointments(clinicId);
      if (hasAppointmentConflict(parsed.data.date, parsed.data.time, existingAppts)) {
        return res.status(409).json({
          error: `Ya existe un turno agendado el ${parsed.data.date} a las ${parsed.data.time} hs.`
        });
      }

      const patient = await repo.findOrCreatePatient(clinicId, {
        patientId: parsed.data.patientId,
        name: parsed.data.patientName,
        phone: parsed.data.patientPhone,
        dni: parsed.data.patientDni,
        insuranceProvider: parsed.data.insuranceProvider
      });

      const newAppt = await repo.createAppointment(clinicId, {
        patientId: patient.id,
        patientName: patient.name,
        patientPhone: patient.phone,
        patientDni: patient.dni,
        insuranceProvider: parsed.data.insuranceProvider || patient.insuranceProvider,
        date: parsed.data.date,
        time: parsed.data.time,
        status: parsed.data.status || 'confirmed',
        reasonForVisit: parsed.data.reasonForVisit || 'Consulta médica general',
        triageSummary: parsed.data.triageSummary,
        doctorNotes: parsed.data.doctorNotes
      });

      await audit(req, 'appointment.create', 'appointments', newAppt.id, { date: newAppt.date, time: newAppt.time });
      return res.status(201).json(newAppt);
    } catch (err) {
      return next(err);
    }
  });

  app.put('/api/appointments/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const clinicId = req.authUser!.clinicId;
      const apptId = getParamId(req);
      const existing = await repo.getAppointmentById(clinicId, apptId);
      if (!existing) return res.status(404).json({ error: 'Turno no encontrado' });

      const parsed = parseBody(updateAppointmentSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const nextDate = parsed.data.date ?? existing.date;
      const nextTime = parsed.data.time ?? existing.time;
      const nextStatus = parsed.data.status ?? existing.status;

      if (
        nextStatus !== 'cancelled' &&
        nextStatus !== 'no_show' &&
        hasAppointmentConflict(nextDate, nextTime, await repo.getAppointments(clinicId), existing.id)
      ) {
        return res.status(409).json({
          error: `Conflicto de horario: ya existe un turno el ${nextDate} a las ${nextTime} hs.`
        });
      }

      const updated = await repo.updateAppointment(clinicId, apptId, parsed.data);
      await audit(req, 'appointment.update', 'appointments', apptId, { status: nextStatus });
      return res.json(updated);
    } catch (err) {
      return next(err);
    }
  });

  app.delete('/api/appointments/:id', async (req: AuthenticatedRequest, res, next) => {
    try {
      const apptId = getParamId(req);
      const success = await repo.deleteAppointment(req.authUser!.clinicId, apptId);
      if (!success) return res.status(404).json({ error: 'Turno no encontrado' });
      await audit(req, 'appointment.delete', 'appointments', apptId);
      return res.json({ success: true });
    } catch (err) {
      return next(err);
    }
  });

  // --- CLINICAL RECORDS (Append-Only) ---
  app.get('/api/clinical-records', async (req: AuthenticatedRequest, res, next) => {
    try {
      const patientId = req.query.patientId as string | undefined;
      const records = await repo.getClinicalRecords(req.authUser!.clinicId, patientId);
      return res.json(records);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/clinical-records', requireRole('admin', 'doctor'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = parseBody(createClinicalRecordSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const clinicId = req.authUser!.clinicId;
      const patient = await repo.getPatientById(clinicId, parsed.data.patientId);
      if (!patient) return res.status(404).json({ error: 'Paciente asociado no encontrado.' });

      const record = await repo.createClinicalRecord(clinicId, {
        patientId: patient.id,
        appointmentId: parsed.data.appointmentId,
        amendsRecordId: parsed.data.amendsRecordId,
        authorUserId: req.authUser!.sub,
        authorName: req.authUser!.name,
        authorLicense: req.authUser!.licenseNumber,
        date: parsed.data.date || getTodayDateStr(),
        diagnosis: parsed.data.diagnosis,
        diagnosisCode: parsed.data.diagnosisCode,
        subjective: parsed.data.subjective,
        objective: parsed.data.objective,
        assessment: parsed.data.assessment,
        plan: parsed.data.plan,
        prescriptions: parsed.data.prescriptions || [],
        labOrders: parsed.data.labOrders || []
      });

      await audit(req, 'clinical_record.create', 'clinical_records', record.id, {
        patientId: patient.id,
        folioNumber: record.folioNumber
      });
      return res.status(201).json(record);
    } catch (err) {
      return next(err);
    }
  });

  // --- WHATSAPP SIMULATOR & MANUAL REPLY ---
  app.get('/api/whatsapp/messages', async (req: AuthenticatedRequest, res, next) => {
    try {
      const phone = req.query.phone as string | undefined;
      const messages = await repo.getMessages(req.authUser!.clinicId, phone);
      return res.json(messages);
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/whatsapp/chat', aiLimiter, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = parseBody(whatsappChatSchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const clinicId = req.authUser!.clinicId;
      const clinic = await repo.getClinic(clinicId);

      const aiMessage = await secretary.processPatientMessage(
        clinicId,
        parsed.data.patientPhone,
        parsed.data.patientName || 'Paciente',
        parsed.data.text
      );
      const updatedMessages = await repo.getMessages(clinicId, parsed.data.patientPhone);
      const updatedAppointments = await repo.getAppointments(clinicId);

      await audit(req, 'whatsapp.simulate', 'whatsapp_messages', undefined, { phone: parsed.data.patientPhone });

      return res.json({
        reply: aiMessage,
        botActive: Boolean(clinic?.whatsappBotActive),
        messages: updatedMessages,
        appointments: updatedAppointments
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/whatsapp/doctor-reply', async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = parseBody(doctorReplySchema, req.body);
      if (!parsed.ok) return res.status(400).json({ error: parsed.error });

      const clinicId = req.authUser!.clinicId;
      const clinic = await repo.getClinic(clinicId);
      const cloudDelivery = await sendWhatsAppTextMessage(
        parsed.data.patientPhone,
        parsed.data.text,
        clinic?.whatsappPhoneNumberId
      );

      const msg = await repo.addMessage(clinicId, {
        patientPhone: parsed.data.patientPhone,
        sender: 'doctor',
        text: parsed.data.text,
        timestamp: new Date().toISOString(),
        externalMessageId: cloudDelivery.messageId,
        deliveryStatus: cloudDelivery.simulated ? 'simulated' : cloudDelivery.sent ? 'sent' : 'failed',
        failureReason: cloudDelivery.error
      });

      await audit(req, 'whatsapp.manual_reply', 'whatsapp_messages', msg.id, {
        simulated: cloudDelivery.simulated,
        sent: cloudDelivery.sent
      });

      const messages = await repo.getMessages(clinicId, parsed.data.patientPhone);
      return res.json({ msg, messages, cloudDelivery });
    } catch (err) {
      return next(err);
    }
  });

  // --- STATS ---
  app.get('/api/stats', async (req: AuthenticatedRequest, res, next) => {
    try {
      const clinicId = req.authUser!.clinicId;
      const [appointments, patients, clinic] = await Promise.all([
        repo.getAppointments(clinicId),
        repo.getPatients(clinicId),
        repo.getClinic(clinicId)
      ]);
      const fee = clinic?.consultationFee ?? 25000;
      const todayStr = getTodayDateStr();
      const thirtyDaysAgoMs = Date.now() - 30 * 86400000;

      const newPatientsLast30d = patients.filter(p => new Date(p.createdAt).getTime() >= thirtyDaysAgoMs).length;
      const todayApptsCount = appointments.filter(a => a.date === todayStr && a.status !== 'cancelled').length;
      const totalAttended = appointments.filter(a => a.status === 'attended').length;
      const totalConfirmed = appointments.filter(a => a.status === 'confirmed').length;
      const totalCancelled = appointments.filter(a => a.status === 'cancelled').length;
      const totalNoShow = appointments.filter(a => a.status === 'no_show').length;
      const totalPendingTriage = appointments.filter(a => a.status === 'pending_triage').length;

      const triagesCompleted = appointments.filter(
        a => a.triageSummary && a.triageSummary.symptoms !== 'Pendiente de triaje en conversación'
      ).length;

      const completedDenominator = totalAttended + totalNoShow;
      const attendanceRate = completedDenominator > 0
        ? Math.round((totalAttended / completedDenominator) * 100)
        : (appointments.length > 0 ? Math.round((totalAttended / appointments.length) * 100) : 0);

      const attendedOrConfirmed = appointments.filter(a => a.status === 'attended' || a.status === 'confirmed');
      const particularVisits = attendedOrConfirmed.filter(
        a => !a.insuranceProvider || a.insuranceProvider.toLowerCase() === 'particular'
      );
      const particularRevenue = particularVisits.length * fee;
      const insuredVisitsCount = attendedOrConfirmed.length - particularVisits.length;

      const insuranceCount: Record<string, number> = {};
      patients.forEach(p => {
        const provider = p.insuranceProvider || 'Particular';
        insuranceCount[provider] = (insuranceCount[provider] || 0) + 1;
      });

      const insuranceData = Object.keys(insuranceCount).map(key => ({
        name: key,
        value: insuranceCount[key]
      }));

      const summary: StatsSummary = {
        totalPatients: patients.length,
        newPatientsLast30d,
        todayApptsCount,
        totalAttended,
        totalConfirmed,
        totalCancelled,
        totalNoShow,
        totalPendingTriage,
        triagesCompleted,
        attendanceRate,
        particularRevenue,
        insuredVisitsCount,
        insuranceData
      };

      return res.json(summary);
    } catch (err) {
      return next(err);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint de API no encontrado' });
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
    app.get('/', (_req, res) => {
      res.json({
        status: 'ok',
        message: '⚡ MediSecretaria AI Server API running',
        appUrl: 'http://localhost:5173'
      });
    });
  }

  app.use((err: Error, req: AuthenticatedRequest, res: Response, _next: NextFunction) => {
    if (err instanceof ConflictError) {
      return res.status(409).json({ error: err.message });
    }
    if (err.message.includes('CORS')) {
      return res.status(403).json({ error: err.message });
    }
    logError('unhandled_api_error', {
      requestId: req.requestId,
      error: err.message
    });
    return res.status(500).json({ error: 'Error interno del servidor.' });
  });

  return app;
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isEntrypoint) {
  (async () => {
    const env = getEnvConfig();
    validateProductionEnv(env);

    const repo = await initializeRepository();
    const app = createApp(repo);
    const server = app.listen(env.port, () => {
      logInfo('server_started', {
        port: env.port,
        engine: repo.engine,
        aiProvider: env.llmProvider,
        demoMode: env.enableDemoMode,
        encryptionAtRest: isFieldEncryptionEnabled()
      });

      startReminderScheduler(repo);

      const targetUrl =
        process.env.RENDER_EXTERNAL_URL ||
        process.env.APP_URL ||
        (process.env.NODE_ENV === 'production' ? 'https://medisecretaria-viale.onrender.com' : null);

      if (targetUrl) {
        const PING_INTERVAL_MS = 10 * 60 * 1000;
        const cleanUrl = targetUrl.replace(/\/$/, '');
        const interval = setInterval(async () => {
          try {
            const response = await fetch(`${cleanUrl}/api/health`);
            logInfo('keep_alive_ping', { status: response.status });
          } catch (err: unknown) {
            logWarn('keep_alive_failed', { error: err instanceof Error ? err.message : String(err) });
          }
        }, PING_INTERVAL_MS);
        interval.unref();
      }
    });

    const shutdown = (signal: string) => {
      logInfo('server_shutting_down', { signal });
      server.close(() => {
        repo.close().finally(() => process.exit(0));
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  })().catch(err => {
    console.error('❌ Error fatal al iniciar servidor:', err);
    process.exit(1);
  });
}
