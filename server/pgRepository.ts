import crypto from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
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
import { addDaysToDateStr, normalizePhone, phonesMatch } from '../src/utils/dateTime.js';
import { decryptField, encryptField } from './cryptoField.js';
import {
  AuditVerifyResult,
  ConflictError,
  DataRepository,
  PasswordResetRecord,
  PatientExportBundle,
  SessionRecord,
  StoredUserRecord
} from './repository.js';

export interface PgQueryable {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<{ rows: T[]; rowCount: number | null }>;
}

export class PostgresRepository implements DataRepository {
  public readonly engine = 'postgresql' as const;

  constructor(
    private pool: Pool,
    private encryptionKeyOverride?: string
  ) {}

  private async withClinicTx<T>(clinicId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.clinic_id', $1, true)", [clinicId]);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  private mapClinic(row: any): Clinic {
    return {
      id: row.id,
      slug: row.slug,
      plan: row.plan,
      monthlyMessageLimit: Number(row.monthly_message_limit),
      whatsappPhoneNumberId: row.whatsapp_phone_number_id || undefined,
      active: Boolean(row.active),
      doctorName: row.doctor_name,
      specialty: row.specialty,
      licenseNumber: row.license_number,
      consultoryAddress: row.consultory_address,
      consultoryPhone: row.consultory_phone,
      workDays: Array.isArray(row.work_days) ? row.work_days.map(Number) : [1, 2, 3, 4, 5],
      startTime: String(row.start_time).slice(0, 5),
      endTime: String(row.end_time).slice(0, 5),
      intervalMinutes: Number(row.interval_minutes),
      acceptedInsurances: Array.isArray(row.accepted_insurances) ? row.accepted_insurances : ['Particular'],
      consultationFee: Number(row.consultation_fee),
      aiTone: row.ai_tone,
      autoReminder24h: Boolean(row.auto_reminder_24h),
      whatsappBotActive: Boolean(row.whatsapp_bot_active),
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString()
    };
  }

  private mapPatient(row: any): Patient {
    return {
      id: row.id,
      clinicId: row.clinic_id,
      name: row.name,
      phone: row.phone,
      dni: row.dni,
      insuranceProvider: row.insurance_provider,
      insuranceNumber: row.insurance_number,
      birthDate: row.birth_date || undefined,
      allergies: decryptField(row.allergies || undefined, this.encryptionKeyOverride),
      medicalHistory: decryptField(row.medical_history || undefined, this.encryptionKeyOverride),
      consent: row.consent || undefined,
      createdAt: new Date(row.created_at).toISOString()
    };
  }

  private mapAppointment(row: any): Appointment {
    return {
      id: row.id,
      clinicId: row.clinic_id,
      patientId: row.patient_id,
      patientName: row.patient_name || '',
      patientPhone: row.patient_phone || '',
      patientDni: row.patient_dni || undefined,
      insuranceProvider: row.insurance_provider || undefined,
      date: String(row.date).slice(0, 10),
      time: String(row.time).slice(0, 5),
      status: row.status,
      reasonForVisit: row.reason_for_visit,
      triageSummary: row.triage_summary || undefined,
      doctorNotes: row.doctor_notes || undefined,
      reminder24hSentAt: row.reminder_24h_sent_at ? new Date(row.reminder_24h_sent_at).toISOString() : undefined,
      createdAt: new Date(row.created_at).toISOString()
    };
  }

  private mapClinicalRecord(row: any): ClinicalRecord {
    return {
      id: row.id,
      clinicId: row.clinic_id,
      patientId: row.patient_id,
      appointmentId: row.appointment_id || undefined,
      folioNumber: Number(row.folio_number),
      authorUserId: row.author_user_id || undefined,
      authorName: row.author_name || undefined,
      authorLicense: row.author_license || undefined,
      amendsRecordId: row.amends_record_id || undefined,
      date: String(row.date).slice(0, 10),
      diagnosis: decryptField(row.diagnosis, this.encryptionKeyOverride) || row.diagnosis,
      diagnosisCode: row.diagnosis_code || undefined,
      subjective: decryptField(row.subjective || undefined, this.encryptionKeyOverride),
      objective: decryptField(row.objective || undefined, this.encryptionKeyOverride),
      assessment: decryptField(row.assessment || undefined, this.encryptionKeyOverride),
      plan: decryptField(row.plan || undefined, this.encryptionKeyOverride),
      prescriptions: Array.isArray(row.prescriptions) ? row.prescriptions : [],
      labOrders: Array.isArray(row.lab_orders) ? row.lab_orders : [],
      contentHash: row.content_hash || undefined,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : undefined
    };
  }

  private mapMessage(row: any): WhatsAppMessage {
    return {
      id: row.id,
      clinicId: row.clinic_id,
      patientPhone: row.patient_phone,
      patientName: row.patient_name || undefined,
      sender: row.sender,
      text: row.text,
      timestamp: new Date(row.timestamp).toISOString(),
      intent: row.intent || undefined,
      externalMessageId: row.external_message_id || undefined,
      deliveryStatus: row.delivery_status || undefined,
      failureReason: row.failure_reason || undefined,
      metadata: row.metadata || undefined
    };
  }

  private mapAuditLog(row: any): AuditLogEntry {
    return {
      id: row.id,
      clinicId: row.clinic_id,
      timestamp: new Date(row.timestamp).toISOString(),
      userId: row.user_id,
      userEmail: row.user_email,
      role: row.role,
      action: row.action,
      resource: row.resource,
      resourceId: row.resource_id || undefined,
      metadata: row.metadata || undefined,
      prevHash: row.prev_hash,
      hash: row.hash
    };
  }

  private mapReminderJob(row: any): ReminderJob {
    return {
      id: row.id,
      clinicId: row.clinic_id,
      appointmentId: row.appointment_id,
      patientPhone: row.patient_phone,
      status: row.status,
      attempts: Number(row.attempts),
      maxAttempts: Number(row.max_attempts),
      nextRetryAt: new Date(row.next_retry_at).toISOString(),
      usedTemplate: Boolean(row.used_template),
      lastError: row.last_error || undefined,
      externalMessageId: row.external_message_id || undefined,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString()
    };
  }

  // --- Clinics ---
  public async getDefaultClinicId(): Promise<string> {
    const res = await this.pool.query('SELECT id FROM clinics WHERE active = TRUE ORDER BY created_at ASC LIMIT 1');
    if (res.rows[0]?.id) return res.rows[0].id;
    return '00000000-0000-4000-8000-000000000001';
  }

  public async getClinic(clinicId: string): Promise<Clinic | undefined> {
    const res = await this.pool.query('SELECT * FROM clinics WHERE id = $1 LIMIT 1', [clinicId]);
    return res.rows[0] ? this.mapClinic(res.rows[0]) : undefined;
  }

  public async getClinicByWhatsappPhoneNumberId(phoneNumberId: string): Promise<Clinic | undefined> {
    const res = await this.pool.query(
      'SELECT * FROM clinics WHERE whatsapp_phone_number_id = $1 AND active = TRUE LIMIT 1',
      [phoneNumberId]
    );
    return res.rows[0] ? this.mapClinic(res.rows[0]) : undefined;
  }

  public async createClinic(data: Omit<Clinic, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Clinic> {
    const id = data.id || crypto.randomUUID();
    const res = await this.pool.query(
      `INSERT INTO clinics (
        id, slug, plan, monthly_message_limit, whatsapp_phone_number_id, active,
        doctor_name, specialty, license_number, consultory_address, consultory_phone,
        work_days, start_time, end_time, interval_minutes, accepted_insurances,
        consultation_fee, ai_tone, auto_reminder_24h, whatsapp_bot_active
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
      RETURNING *`,
      [
        id,
        data.slug,
        data.plan,
        data.monthlyMessageLimit,
        data.whatsappPhoneNumberId || null,
        data.active,
        data.doctorName,
        data.specialty,
        data.licenseNumber,
        data.consultoryAddress,
        data.consultoryPhone,
        data.workDays,
        data.startTime,
        data.endTime,
        data.intervalMinutes,
        data.acceptedInsurances,
        data.consultationFee,
        data.aiTone,
        data.autoReminder24h,
        data.whatsappBotActive
      ]
    );
    return this.mapClinic(res.rows[0]);
  }

  public async updateClinicConfig(clinicId: string, patch: Partial<DoctorConfig>): Promise<Clinic | null> {
    const current = await this.getClinic(clinicId);
    if (!current) return null;
    const merged = { ...current, ...patch };
    const res = await this.pool.query(
      `UPDATE clinics SET
        doctor_name = $2, specialty = $3, license_number = $4,
        consultory_address = $5, consultory_phone = $6, work_days = $7,
        start_time = $8, end_time = $9, interval_minutes = $10,
        accepted_insurances = $11, consultation_fee = $12, ai_tone = $13,
        auto_reminder_24h = $14, whatsapp_bot_active = $15, updated_at = NOW()
      WHERE id = $1 RETURNING *`,
      [
        clinicId,
        merged.doctorName,
        merged.specialty,
        merged.licenseNumber,
        merged.consultoryAddress,
        merged.consultoryPhone,
        merged.workDays,
        merged.startTime,
        merged.endTime,
        merged.intervalMinutes,
        merged.acceptedInsurances,
        merged.consultationFee,
        merged.aiTone,
        merged.autoReminder24h,
        merged.whatsappBotActive
      ]
    );
    return res.rows[0] ? this.mapClinic(res.rows[0]) : null;
  }

  // --- Users, Sessions, MFA & Password Resets ---
  private mapStoredUser(row: any): StoredUserRecord {
    return {
      id: row.id,
      clinicId: row.clinic_id,
      email: row.email,
      name: row.name,
      role: row.membership_role || 'secretary',
      licenseNumber: row.license_number || undefined,
      passwordHash: row.password_hash,
      mfaSecret: row.mfa_secret || undefined,
      mfaEnabled: Boolean(row.mfa_enabled),
      mustChangePassword: Boolean(row.must_change_password),
      failedLoginAttempts: Number(row.failed_login_attempts || 0),
      lockedUntil: row.locked_until ? new Date(row.locked_until).toISOString() : undefined,
      active: Boolean(row.active && row.membership_active !== false),
      createdAt: new Date(row.created_at).toISOString()
    };
  }

  public async getUserByEmail(email: string): Promise<StoredUserRecord | undefined> {
    const res = await this.pool.query(
      `SELECT u.*, m.clinic_id, m.role AS membership_role, m.active AS membership_active
       FROM users u
       JOIN memberships m ON m.user_id = u.id
       WHERE LOWER(u.email) = LOWER($1)
       ORDER BY m.created_at ASC LIMIT 1`,
      [email.trim()]
    );
    return res.rows[0] ? this.mapStoredUser(res.rows[0]) : undefined;
  }

  public async getUserById(id: string): Promise<StoredUserRecord | undefined> {
    const res = await this.pool.query(
      `SELECT u.*, m.clinic_id, m.role AS membership_role, m.active AS membership_active
       FROM users u
       JOIN memberships m ON m.user_id = u.id
       WHERE u.id = $1
       ORDER BY m.created_at ASC LIMIT 1`,
      [id]
    );
    return res.rows[0] ? this.mapStoredUser(res.rows[0]) : undefined;
  }

  public async getUsersForClinic(clinicId: string): Promise<AuthUser[]> {
    const res = await this.pool.query(
      `SELECT u.id, m.clinic_id, u.email, u.name, m.role, u.license_number,
              u.mfa_enabled, u.must_change_password, (u.active AND m.active) AS active
       FROM memberships m
       JOIN users u ON u.id = m.user_id
       WHERE m.clinic_id = $1
       ORDER BY u.created_at ASC`,
      [clinicId]
    );
    return res.rows.map(r => ({
      id: r.id,
      clinicId: r.clinic_id,
      email: r.email,
      name: r.name,
      role: r.role,
      licenseNumber: r.license_number || undefined,
      mfaEnabled: Boolean(r.mfa_enabled),
      mustChangePassword: Boolean(r.must_change_password),
      active: Boolean(r.active)
    }));
  }

  public async createUserForClinic(
    clinicId: string,
    input: {
      email: string;
      name: string;
      role: UserRole;
      licenseNumber?: string;
      passwordHash: string;
      mustChangePassword?: boolean;
    }
  ): Promise<AuthUser> {
    const userId = crypto.randomUUID();
    try {
      await this.pool.query(
        `INSERT INTO users (id, email, name, license_number, password_hash, must_change_password)
         VALUES ($1, LOWER($2), $3, $4, $5, $6)`,
        [userId, input.email.trim(), input.name.trim(), input.licenseNumber || null, input.passwordHash, Boolean(input.mustChangePassword)]
      );
      await this.pool.query(
        `INSERT INTO memberships (id, user_id, clinic_id, role, active)
         VALUES ($1, $2, $3, $4, TRUE)`,
        [crypto.randomUUID(), userId, clinicId, input.role]
      );
    } catch (err: any) {
      if (err?.code === '23505') {
        throw new ConflictError('Ya existe un usuario registrado con ese correo electrónico.');
      }
      throw err;
    }

    return {
      id: userId,
      clinicId,
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      role: input.role,
      licenseNumber: input.licenseNumber,
      mfaEnabled: false,
      mustChangePassword: Boolean(input.mustChangePassword),
      active: true
    };
  }

  public async updateUserInClinic(
    clinicId: string,
    userId: string,
    patch: Partial<Pick<StoredUserRecord, 'name' | 'role' | 'licenseNumber' | 'active'>>
  ): Promise<AuthUser | null> {
    if (patch.name !== undefined || patch.licenseNumber !== undefined || patch.active !== undefined) {
      await this.pool.query(
        `UPDATE users SET
          name = COALESCE($2, name),
          license_number = COALESCE($3, license_number),
          active = COALESCE($4, active)
        WHERE id = $1`,
        [userId, patch.name ?? null, patch.licenseNumber ?? null, patch.active ?? null]
      );
    }
    if (patch.role !== undefined || patch.active !== undefined) {
      await this.pool.query(
        `UPDATE memberships SET
          role = COALESCE($3, role),
          active = COALESCE($4, active)
        WHERE clinic_id = $1 AND user_id = $2`,
        [clinicId, userId, patch.role ?? null, patch.active ?? null]
      );
    }
    if (patch.active === false) {
      await this.revokeAllUserSessions(userId);
    }

    const users = await this.getUsersForClinic(clinicId);
    return users.find(u => u.id === userId) || null;
  }

  public async updateUserPassword(userId: string, newHash: string, clearMustChange = true): Promise<void> {
    await this.pool.query(
      `UPDATE users SET password_hash = $2,
        must_change_password = CASE WHEN $3 THEN FALSE ELSE must_change_password END,
        failed_login_attempts = 0,
        locked_until = NULL
      WHERE id = $1`,
      [userId, newHash, clearMustChange]
    );
  }

  public async recordLoginFailure(
    userId: string,
    maxAttempts = 5,
    lockMinutes = 15
  ): Promise<{ attempts: number; lockedUntil?: string }> {
    const res = await this.pool.query(
      `UPDATE users SET
        failed_login_attempts = failed_login_attempts + 1,
        locked_until = CASE
          WHEN failed_login_attempts + 1 >= $2 THEN NOW() + ($3 || ' minutes')::INTERVAL
          ELSE locked_until
        END
      WHERE id = $1
      RETURNING failed_login_attempts, locked_until`,
      [userId, maxAttempts, String(lockMinutes)]
    );
    const row = res.rows[0];
    return {
      attempts: Number(row?.failed_login_attempts || 0),
      lockedUntil: row?.locked_until ? new Date(row.locked_until).toISOString() : undefined
    };
  }

  public async resetLoginFailures(userId: string): Promise<void> {
    await this.pool.query(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1',
      [userId]
    );
  }

  public async setUserMfa(userId: string, secret: string | null, enabled: boolean): Promise<void> {
    await this.pool.query(
      'UPDATE users SET mfa_secret = $2, mfa_enabled = $3 WHERE id = $1',
      [userId, secret, enabled]
    );
  }

  public async createSession(session: SessionRecord): Promise<void> {
    await this.pool.query(
      'INSERT INTO sessions (jti, user_id, clinic_id, expires_at) VALUES ($1, $2, $3, $4)',
      [session.jti, session.userId, session.clinicId, session.expiresAt]
    );
  }

  public async isSessionValid(jti: string, userId: string, clinicId: string): Promise<boolean> {
    const res = await this.pool.query(
      `SELECT 1
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN memberships m ON m.user_id = s.user_id AND m.clinic_id = s.clinic_id
       WHERE s.jti = $1 AND s.user_id = $2 AND s.clinic_id = $3
         AND s.revoked_at IS NULL AND s.expires_at > NOW()
         AND u.active = TRUE AND m.active = TRUE
       LIMIT 1`,
      [jti, userId, clinicId]
    );
    return (res.rowCount || 0) > 0;
  }

  public async revokeSession(jti: string): Promise<void> {
    await this.pool.query('UPDATE sessions SET revoked_at = NOW() WHERE jti = $1 AND revoked_at IS NULL', [jti]);
  }

  public async revokeAllUserSessions(userId: string, exceptJti?: string): Promise<void> {
    if (exceptJti) {
      await this.pool.query(
        'UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND jti <> $2 AND revoked_at IS NULL',
        [userId, exceptJti]
      );
    } else {
      await this.pool.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
    }
  }

  public async createPasswordResetToken(userId: string, tokenHash: string, expiresAt: string): Promise<PasswordResetRecord> {
    const id = crypto.randomUUID();
    const res = await this.pool.query(
      'INSERT INTO password_resets (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4) RETURNING *',
      [id, userId, tokenHash, expiresAt]
    );
    const row = res.rows[0];
    return {
      id: row.id,
      userId: row.user_id,
      tokenHash: row.token_hash,
      expiresAt: new Date(row.expires_at).toISOString(),
      createdAt: new Date(row.created_at).toISOString()
    };
  }

  public async consumePasswordResetToken(tokenHash: string): Promise<PasswordResetRecord | null> {
    const res = await this.pool.query(
      `UPDATE password_resets SET used_at = NOW()
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
       RETURNING *`,
      [tokenHash]
    );
    if (!res.rows[0]) return null;
    const row = res.rows[0];
    return {
      id: row.id,
      userId: row.user_id,
      tokenHash: row.token_hash,
      expiresAt: new Date(row.expires_at).toISOString(),
      usedAt: new Date(row.used_at).toISOString(),
      createdAt: new Date(row.created_at).toISOString()
    };
  }

  // --- Patients ---
  public async getPatients(clinicId: string): Promise<Patient[]> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query('SELECT * FROM patients WHERE clinic_id = $1 ORDER BY created_at DESC', [clinicId]);
      return res.rows.map(r => this.mapPatient(r));
    });
  }

  public async getPatientById(clinicId: string, id: string): Promise<Patient | undefined> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query('SELECT * FROM patients WHERE clinic_id = $1 AND id = $2 LIMIT 1', [clinicId, id]);
      return res.rows[0] ? this.mapPatient(res.rows[0]) : undefined;
    });
  }

  public async getPatientByPhone(clinicId: string, phone: string): Promise<Patient | undefined> {
    const patients = await this.getPatients(clinicId);
    return patients.find(p => phonesMatch(p.phone, phone));
  }

  public async findOrCreatePatient(
    clinicId: string,
    input: { patientId?: string; name: string; phone: string; dni?: string; insuranceProvider?: string }
  ): Promise<Patient> {
    if (input.patientId) {
      const byId = await this.getPatientById(clinicId, input.patientId);
      if (byId) return byId;
    }
    if (input.phone) {
      const byPhone = await this.getPatientByPhone(clinicId, input.phone);
      if (byPhone) return byPhone;
    }

    return this.createPatient(clinicId, {
      name: input.name.trim(),
      phone: normalizePhone(input.phone) || input.phone,
      dni: input.dni?.trim() || 'En trámite',
      insuranceProvider: input.insuranceProvider?.trim() || 'Particular',
      insuranceNumber: '-',
      consent: {
        clinicalDataAccepted: true,
        whatsappOptIn: true,
        consentedAt: new Date().toISOString(),
        channel: 'presencial'
      }
    });
  }

  public async createPatient(clinicId: string, data: Omit<Patient, 'id' | 'clinicId' | 'createdAt'>): Promise<Patient> {
    const id = crypto.randomUUID();
    const phone = normalizePhone(data.phone) || data.phone;
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        `INSERT INTO patients (
          id, clinic_id, name, phone, dni, insurance_provider, insurance_number,
          birth_date, allergies, medical_history, consent
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [
          id,
          clinicId,
          data.name,
          phone,
          data.dni || 'En trámite',
          data.insuranceProvider || 'Particular',
          data.insuranceNumber || '-',
          data.birthDate || null,
          encryptField(data.allergies, this.encryptionKeyOverride) || null,
          encryptField(data.medicalHistory, this.encryptionKeyOverride) || null,
          data.consent ? JSON.stringify(data.consent) : null
        ]
      );
      return this.mapPatient(res.rows[0]);
    });
  }

  public async updatePatient(clinicId: string, id: string, patch: Partial<Patient>): Promise<Patient | null> {
    const existing = await this.getPatientById(clinicId, id);
    if (!existing) return null;
    const merged = { ...existing, ...patch };
    const phone = normalizePhone(merged.phone) || merged.phone;

    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        `UPDATE patients SET
          name = $3, phone = $4, dni = $5, insurance_provider = $6,
          insurance_number = $7, birth_date = $8, allergies = $9,
          medical_history = $10, consent = $11
        WHERE clinic_id = $1 AND id = $2 RETURNING *`,
        [
          clinicId,
          id,
          merged.name,
          phone,
          merged.dni,
          merged.insuranceProvider,
          merged.insuranceNumber,
          merged.birthDate || null,
          encryptField(merged.allergies, this.encryptionKeyOverride) || null,
          encryptField(merged.medicalHistory, this.encryptionKeyOverride) || null,
          merged.consent ? JSON.stringify(merged.consent) : null
        ]
      );
      return res.rows[0] ? this.mapPatient(res.rows[0]) : null;
    });
  }

  public async exportPatientData(clinicId: string, id: string): Promise<PatientExportBundle | null> {
    const clinic = await this.getClinic(clinicId);
    const patient = await this.getPatientById(clinicId, id);
    if (!clinic || !patient) return null;

    const appointments = (await this.getAppointments(clinicId)).filter(a => a.patientId === patient.id);
    const clinicalRecords = await this.getClinicalRecords(clinicId, patient.id);
    const whatsappMessages = await this.getMessages(clinicId, patient.phone);

    return {
      exportedAt: new Date().toISOString(),
      clinic: {
        id: clinic.id,
        doctorName: clinic.doctorName,
        specialty: clinic.specialty,
        licenseNumber: clinic.licenseNumber,
        consultoryAddress: clinic.consultoryAddress
      },
      patient,
      appointments,
      clinicalRecords,
      whatsappMessages
    };
  }

  // --- Appointments ---
  public async getAppointments(clinicId: string): Promise<Appointment[]> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        `SELECT a.*, p.name AS patient_name, p.phone AS patient_phone, p.dni AS patient_dni,
                p.insurance_provider
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         WHERE a.clinic_id = $1
         ORDER BY a.date ASC, a.time ASC`,
        [clinicId]
      );
      return res.rows.map(r => this.mapAppointment(r));
    });
  }

  public async getAppointmentById(clinicId: string, id: string): Promise<Appointment | undefined> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        `SELECT a.*, p.name AS patient_name, p.phone AS patient_phone, p.dni AS patient_dni,
                p.insurance_provider
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         WHERE a.clinic_id = $1 AND a.id = $2 LIMIT 1`,
        [clinicId, id]
      );
      return res.rows[0] ? this.mapAppointment(res.rows[0]) : undefined;
    });
  }

  public async getAppointmentsDueFor24hReminder(clinicId: string, todayStr: string): Promise<Appointment[]> {
    const targetDate = addDaysToDateStr(todayStr, 1);
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        `SELECT a.*, p.name AS patient_name, p.phone AS patient_phone, p.dni AS patient_dni,
                p.insurance_provider
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         WHERE a.clinic_id = $1 AND a.date = $2 AND a.status = 'confirmed' AND a.reminder_24h_sent_at IS NULL
         ORDER BY a.time ASC`,
        [clinicId, targetDate]
      );
      return res.rows.map(r => this.mapAppointment(r));
    });
  }

  public async createAppointment(
    clinicId: string,
    data: Omit<Appointment, 'id' | 'clinicId' | 'createdAt'>
  ): Promise<Appointment> {
    const id = crypto.randomUUID();
    try {
      const inserted = await this.withClinicTx(clinicId, async client => {
        const res = await client.query(
          `INSERT INTO appointments (
            id, clinic_id, patient_id, date, time, status, reason_for_visit, triage_summary, doctor_notes
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
          [
            id,
            clinicId,
            data.patientId,
            data.date,
            data.time,
            data.status,
            data.reasonForVisit,
            data.triageSummary ? JSON.stringify(data.triageSummary) : null,
            data.doctorNotes || null
          ]
        );
        return res.rows[0];
      });
      return {
        ...this.mapAppointment(inserted),
        patientName: data.patientName,
        patientPhone: normalizePhone(data.patientPhone) || data.patientPhone,
        patientDni: data.patientDni,
        insuranceProvider: data.insuranceProvider
      };
    } catch (err: any) {
      if (err?.code === '23505') {
        throw new ConflictError(`Ya existe un turno agendado el ${data.date} a las ${data.time} hs.`);
      }
      throw err;
    }
  }

  public async updateAppointment(clinicId: string, id: string, patch: Partial<Appointment>): Promise<Appointment | null> {
    const existing = await this.getAppointmentById(clinicId, id);
    if (!existing) return null;
    const merged = { ...existing, ...patch };
    try {
      await this.withClinicTx(clinicId, async client => {
        await client.query(
          `UPDATE appointments SET
            date = $3, time = $4, status = $5, reason_for_visit = $6,
            triage_summary = $7, doctor_notes = $8, reminder_24h_sent_at = $9
          WHERE clinic_id = $1 AND id = $2`,
          [
            clinicId,
            id,
            merged.date,
            merged.time,
            merged.status,
            merged.reasonForVisit,
            merged.triageSummary ? JSON.stringify(merged.triageSummary) : null,
            merged.doctorNotes || null,
            merged.reminder24hSentAt || null
          ]
        );
      });
      return this.getAppointmentById(clinicId, id).then(r => r || null);
    } catch (err: any) {
      if (err?.code === '23505') {
        throw new ConflictError(`Conflicto de horario: ya existe un turno el ${merged.date} a las ${merged.time} hs.`);
      }
      throw err;
    }
  }

  public async deleteAppointment(clinicId: string, id: string): Promise<boolean> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query('DELETE FROM appointments WHERE clinic_id = $1 AND id = $2', [clinicId, id]);
      return (res.rowCount || 0) > 0;
    });
  }

  // --- Clinical Records (Append-Only) ---
  public async getClinicalRecords(clinicId: string, patientId?: string): Promise<ClinicalRecord[]> {
    return this.withClinicTx(clinicId, async client => {
      const res = patientId
        ? await client.query(
            'SELECT * FROM clinical_records WHERE clinic_id = $1 AND patient_id = $2 ORDER BY date DESC, folio_number DESC',
            [clinicId, patientId]
          )
        : await client.query(
            'SELECT * FROM clinical_records WHERE clinic_id = $1 ORDER BY date DESC, folio_number DESC',
            [clinicId]
          );
      return res.rows.map(r => this.mapClinicalRecord(r));
    });
  }

  public async createClinicalRecord(
    clinicId: string,
    data: Omit<ClinicalRecord, 'id' | 'clinicId' | 'folioNumber' | 'contentHash' | 'createdAt'>
  ): Promise<ClinicalRecord> {
    return this.withClinicTx(clinicId, async client => {
      const countRes = await client.query(
        'SELECT COALESCE(MAX(folio_number), 0) AS max_folio FROM clinical_records WHERE clinic_id = $1 AND patient_id = $2',
        [clinicId, data.patientId]
      );
      const folioNumber = Number(countRes.rows[0]?.max_folio || 0) + 1;
      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      const contentHash = crypto
        .createHash('sha256')
        .update(JSON.stringify({ id, clinicId, patientId: data.patientId, folioNumber, date: data.date, diagnosis: data.diagnosis, createdAt }))
        .digest('hex');

      const res = await client.query(
        `INSERT INTO clinical_records (
          id, clinic_id, patient_id, appointment_id, folio_number,
          author_user_id, author_name, author_license, amends_record_id,
          date, diagnosis, diagnosis_code, subjective, objective, assessment, plan,
          prescriptions, lab_orders, content_hash, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
        [
          id,
          clinicId,
          data.patientId,
          data.appointmentId || null,
          folioNumber,
          data.authorUserId || null,
          data.authorName || null,
          data.authorLicense || null,
          data.amendsRecordId || null,
          data.date,
          encryptField(data.diagnosis, this.encryptionKeyOverride) || data.diagnosis,
          data.diagnosisCode || null,
          encryptField(data.subjective, this.encryptionKeyOverride) || null,
          encryptField(data.objective, this.encryptionKeyOverride) || null,
          encryptField(data.assessment, this.encryptionKeyOverride) || null,
          encryptField(data.plan, this.encryptionKeyOverride) || null,
          JSON.stringify(data.prescriptions || []),
          data.labOrders || [],
          contentHash,
          createdAt
        ]
      );
      return this.mapClinicalRecord(res.rows[0]);
    });
  }

  // --- WhatsApp Messages & Webhook Deduplication ---
  public async getMessages(clinicId: string, phone?: string): Promise<WhatsAppMessage[]> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        'SELECT * FROM whatsapp_messages WHERE clinic_id = $1 ORDER BY timestamp ASC',
        [clinicId]
      );
      const all = res.rows.map(r => this.mapMessage(r));
      return phone ? all.filter(m => phonesMatch(m.patientPhone, phone)) : all;
    });
  }

  public async addMessage(
    clinicId: string,
    msg: Omit<WhatsAppMessage, 'id' | 'clinicId'>
  ): Promise<WhatsAppMessage> {
    const id = crypto.randomUUID();
    const phone = normalizePhone(msg.patientPhone) || msg.patientPhone;
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        `INSERT INTO whatsapp_messages (
          id, clinic_id, patient_phone, patient_name, sender, text, intent,
          external_message_id, delivery_status, failure_reason, metadata, timestamp
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [
          id,
          clinicId,
          phone,
          msg.patientName || null,
          msg.sender,
          msg.text,
          msg.intent || null,
          msg.externalMessageId || null,
          msg.deliveryStatus || null,
          msg.failureReason || null,
          msg.metadata ? JSON.stringify(msg.metadata) : null,
          msg.timestamp || new Date().toISOString()
        ]
      );
      return this.mapMessage(res.rows[0]);
    });
  }

  public async updateMessageDeliveryStatus(
    clinicId: string,
    externalMessageId: string,
    status: WhatsAppMessage['deliveryStatus'],
    failureReason?: string
  ): Promise<boolean> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        `UPDATE whatsapp_messages SET delivery_status = $3, failure_reason = COALESCE($4, failure_reason)
         WHERE clinic_id = $1 AND external_message_id = $2`,
        [clinicId, externalMessageId, status || null, failureReason || null]
      );
      return (res.rowCount || 0) > 0;
    });
  }

  public async getLastInboundMessageTimestamp(clinicId: string, phone: string): Promise<string | null> {
    const msgs = await this.getMessages(clinicId, phone);
    const inbound = msgs.filter(m => m.sender === 'patient');
    return inbound.length > 0 ? inbound[inbound.length - 1].timestamp : null;
  }

  public async hasProcessedWebhookMessage(clinicId: string, externalMessageId: string): Promise<boolean> {
    const res = await this.pool.query(
      'SELECT 1 FROM webhook_events WHERE clinic_id = $1 AND external_message_id = $2 LIMIT 1',
      [clinicId, externalMessageId]
    );
    return (res.rowCount || 0) > 0;
  }

  public async markWebhookMessageProcessed(clinicId: string, externalMessageId: string): Promise<void> {
    await this.pool.query(
      'INSERT INTO webhook_events (clinic_id, external_message_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [clinicId, externalMessageId]
    );
  }

  // --- Reminder Jobs Queue ---
  public async enqueueReminderJob(
    clinicId: string,
    input: { appointmentId: string; patientPhone: string; usedTemplate: boolean; maxAttempts?: number }
  ): Promise<ReminderJob> {
    return this.withClinicTx(clinicId, async client => {
      const existing = await client.query(
        `SELECT * FROM reminder_jobs WHERE clinic_id = $1 AND appointment_id = $2 AND status <> 'dead_letter' LIMIT 1`,
        [clinicId, input.appointmentId]
      );
      if (existing.rows[0]) return this.mapReminderJob(existing.rows[0]);

      const id = crypto.randomUUID();
      const res = await client.query(
        `INSERT INTO reminder_jobs (id, clinic_id, appointment_id, patient_phone, used_template, max_attempts)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [id, clinicId, input.appointmentId, normalizePhone(input.patientPhone) || input.patientPhone, input.usedTemplate, input.maxAttempts ?? 3]
      );
      return this.mapReminderJob(res.rows[0]);
    });
  }

  public async getDueReminderJobs(clinicId: string, nowIso: string): Promise<ReminderJob[]> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        `SELECT * FROM reminder_jobs
         WHERE clinic_id = $1 AND status IN ('pending', 'failed') AND next_retry_at <= $2
         ORDER BY created_at ASC`,
        [clinicId, nowIso]
      );
      return res.rows.map(r => this.mapReminderJob(r));
    });
  }

  public async getReminderJobs(clinicId: string, limit = 50): Promise<ReminderJob[]> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        'SELECT * FROM reminder_jobs WHERE clinic_id = $1 ORDER BY updated_at DESC LIMIT $2',
        [clinicId, limit]
      );
      return res.rows.map(r => this.mapReminderJob(r));
    });
  }

  public async updateReminderJob(clinicId: string, jobId: string, patch: Partial<ReminderJob>): Promise<ReminderJob | null> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        `UPDATE reminder_jobs SET
          status = COALESCE($3, status),
          attempts = COALESCE($4, attempts),
          next_retry_at = COALESCE($5, next_retry_at),
          used_template = COALESCE($6, used_template),
          last_error = COALESCE($7, last_error),
          external_message_id = COALESCE($8, external_message_id),
          updated_at = NOW()
        WHERE clinic_id = $1 AND id = $2 RETURNING *`,
        [
          clinicId,
          jobId,
          patch.status ?? null,
          patch.attempts ?? null,
          patch.nextRetryAt ?? null,
          patch.usedTemplate ?? null,
          patch.lastError ?? null,
          patch.externalMessageId ?? null
        ]
      );
      return res.rows[0] ? this.mapReminderJob(res.rows[0]) : null;
    });
  }

  // --- Audit Log Append-Only with Hash Chain ---
  public async addAuditLog(
    clinicId: string,
    entry: Omit<AuditLogEntry, 'id' | 'clinicId' | 'timestamp' | 'prevHash' | 'hash'>
  ): Promise<AuditLogEntry> {
    return this.withClinicTx(clinicId, async client => {
      const lastRes = await client.query(
        'SELECT hash FROM audit_logs WHERE clinic_id = $1 ORDER BY timestamp DESC, id DESC LIMIT 1',
        [clinicId]
      );
      const prevHash = lastRes.rows[0]?.hash || 'GENESIS';
      const id = crypto.randomUUID();
      const timestamp = new Date().toISOString();
      const canonical = JSON.stringify({
        id,
        clinicId,
        timestamp,
        userId: entry.userId,
        userEmail: entry.userEmail,
        role: entry.role,
        action: entry.action,
        resource: entry.resource,
        resourceId: entry.resourceId || null,
        metadata: entry.metadata || null,
        prevHash
      });
      const hash = crypto.createHash('sha256').update(canonical).digest('hex');

      const res = await client.query(
        `INSERT INTO audit_logs (id, clinic_id, user_id, user_email, role, action, resource, resource_id, metadata, prev_hash, hash, timestamp)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [
          id,
          clinicId,
          entry.userId,
          entry.userEmail,
          entry.role,
          entry.action,
          entry.resource,
          entry.resourceId || null,
          entry.metadata ? JSON.stringify(entry.metadata) : null,
          prevHash,
          hash,
          timestamp
        ]
      );
      return this.mapAuditLog(res.rows[0]);
    });
  }

  public async getAuditLogs(clinicId: string, limit = 50): Promise<AuditLogEntry[]> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        'SELECT * FROM audit_logs WHERE clinic_id = $1 ORDER BY timestamp DESC LIMIT $2',
        [clinicId, Math.max(1, Math.min(limit, 500))]
      );
      return res.rows.map(r => this.mapAuditLog(r));
    });
  }

  public async verifyAuditChain(clinicId: string): Promise<AuditVerifyResult> {
    return this.withClinicTx(clinicId, async client => {
      const res = await client.query(
        'SELECT * FROM audit_logs WHERE clinic_id = $1 ORDER BY timestamp ASC, id ASC',
        [clinicId]
      );
      let expectedPrev = 'GENESIS';
      for (const row of res.rows) {
        const log = this.mapAuditLog(row);
        if (log.prevHash !== expectedPrev) {
          return { valid: false, total: res.rows.length, brokenAtId: log.id };
        }
        const canonical = JSON.stringify({
          id: log.id,
          clinicId: log.clinicId,
          timestamp: log.timestamp,
          userId: log.userId,
          userEmail: log.userEmail,
          role: log.role,
          action: log.action,
          resource: log.resource,
          resourceId: log.resourceId || null,
          metadata: log.metadata || null,
          prevHash: expectedPrev
        });
        const recomputed = crypto.createHash('sha256').update(canonical).digest('hex');
        if (log.hash !== recomputed) {
          return { valid: false, total: res.rows.length, brokenAtId: log.id };
        }
        expectedPrev = log.hash;
      }
      return { valid: true, total: res.rows.length };
    });
  }

  public async resetDemoData(clinicId: string): Promise<void> {
    await this.withClinicTx(clinicId, async client => {
      await client.query('DELETE FROM reminder_jobs WHERE clinic_id = $1', [clinicId]);
      await client.query('DELETE FROM appointments WHERE clinic_id = $1', [clinicId]);
      await client.query('DELETE FROM whatsapp_messages WHERE clinic_id = $1', [clinicId]);
      await client.query('DELETE FROM patients WHERE clinic_id = $1', [clinicId]);
    });
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}
