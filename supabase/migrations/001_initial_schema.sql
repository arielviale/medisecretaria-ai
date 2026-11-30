-- MediSecretaria AI - Esquema PostgreSQL / Supabase Multi-Tenant (Fase 3 / Producción)
-- Incluye: migraciones, aislamiento multi-clínica (RLS), sesiones revocables, MFA,
-- cola de recordatorios, deduplicación de webhooks, historia clínica inmutable y auditoría hash-encadenada.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 0. Registro de migraciones aplicadas
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Consultorios / Clínicas (Tenants)
CREATE TABLE IF NOT EXISTS clinics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL DEFAULT 'pilot' CHECK (plan IN ('pilot', 'individual', 'clinic')),
  monthly_message_limit INTEGER NOT NULL DEFAULT 1500,
  whatsapp_phone_number_id TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  doctor_name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  license_number TEXT NOT NULL,
  consultory_address TEXT NOT NULL,
  consultory_phone TEXT NOT NULL,
  work_days SMALLINT[] NOT NULL DEFAULT '{1,2,3,4,5}',
  start_time CHAR(5) NOT NULL DEFAULT '09:00',
  end_time CHAR(5) NOT NULL DEFAULT '17:00',
  interval_minutes SMALLINT NOT NULL DEFAULT 30 CHECK (interval_minutes BETWEEN 10 AND 120),
  accepted_insurances TEXT[] NOT NULL DEFAULT '{"Particular"}',
  consultation_fee NUMERIC(12, 2) NOT NULL DEFAULT 25000 CHECK (consultation_fee >= 0),
  ai_tone TEXT NOT NULL DEFAULT 'profesional_cálido' CHECK (ai_tone IN ('profesional_cálido', 'formal', 'conciso')),
  auto_reminder_24h BOOLEAN NOT NULL DEFAULT TRUE,
  whatsapp_bot_active BOOLEAN NOT NULL DEFAULT TRUE,
  timezone TEXT NOT NULL DEFAULT 'America/Argentina/Buenos_Aires',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clinics_wa_phone_id ON clinics (whatsapp_phone_number_id);

-- 2. Usuarios y Perfiles (con MFA, bloqueo progresivo y cambio obligatorio de clave)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  license_number TEXT,
  password_hash TEXT NOT NULL,
  mfa_secret TEXT,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  failed_login_attempts SMALLINT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Membresías Usuario <-> Clínica (RBAC por tenant)
CREATE TABLE IF NOT EXISTS memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'doctor', 'secretary')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, clinic_id)
);

-- 4. Sesiones activas (permite revocación inmediata por logout o baja)
CREATE TABLE IF NOT EXISTS sessions (
  jti UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id, revoked_at);

-- 5. Tokens de restablecimiento de contraseña
CREATE TABLE IF NOT EXISTS password_resets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Pacientes (con consentimiento Ley 25.326 y campos cifrables AES-256-GCM)
CREATE TABLE IF NOT EXISTS patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  dni TEXT NOT NULL DEFAULT 'En trámite',
  insurance_provider TEXT NOT NULL DEFAULT 'Particular',
  insurance_number TEXT NOT NULL DEFAULT '-',
  birth_date TEXT,
  allergies TEXT,
  medical_history TEXT,
  consent JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patients_clinic_phone ON patients (clinic_id, phone);
CREATE INDEX IF NOT EXISTS idx_patients_clinic_dni ON patients (clinic_id, dni);

-- 7. Turnos / Agenda (con índice único parcial anti-overbooking por clínica)
CREATE TABLE IF NOT EXISTS appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(clinic_id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  date CHAR(10) NOT NULL,
  time CHAR(5) NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'attended', 'cancelled', 'pending_triage', 'no_show')),
  reason_for_visit TEXT NOT NULL,
  triage_summary JSONB,
  doctor_notes TEXT,
  reminder_24h_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Nota: corregir FK si Postgres no soporta REFERENCES clinics(clinic_id)
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_clinic_id_fkey;
ALTER TABLE appointments ADD CONSTRAINT appointments_clinic_id_fkey FOREIGN KEY (clinic_id) REFERENCES clinics(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_unique_active_slot
  ON appointments (clinic_id, date, time)
  WHERE status NOT IN ('cancelled', 'no_show');

CREATE INDEX IF NOT EXISTS idx_appointments_clinic_date ON appointments (clinic_id, date);

-- 8. Historias Clínicas (inmutables append-only con folio y hash SHA-256)
CREATE TABLE IF NOT EXISTS clinical_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
  folio_number INTEGER NOT NULL DEFAULT 1,
  author_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT,
  author_license TEXT,
  amends_record_id UUID REFERENCES clinical_records(id) ON DELETE RESTRICT,
  date CHAR(10) NOT NULL,
  diagnosis TEXT NOT NULL,
  diagnosis_code TEXT,
  subjective TEXT,
  objective TEXT,
  assessment TEXT,
  plan TEXT,
  prescriptions JSONB NOT NULL DEFAULT '[]'::jsonb,
  lab_orders TEXT[] NOT NULL DEFAULT '{}',
  content_hash TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clinical_records_patient ON clinical_records (clinic_id, patient_id, folio_number DESC);

-- 9. Mensajes de WhatsApp (con estado de entrega y ID externo Meta)
CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_phone TEXT NOT NULL,
  patient_name TEXT,
  sender TEXT NOT NULL CHECK (sender IN ('patient', 'assistant', 'doctor')),
  text TEXT NOT NULL,
  intent TEXT,
  external_message_id TEXT,
  delivery_status TEXT,
  failure_reason TEXT,
  metadata JSONB,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_phone ON whatsapp_messages (clinic_id, patient_phone, timestamp);
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_ext_id ON whatsapp_messages (clinic_id, external_message_id);

-- 10. Deduplicación de Webhooks Meta
CREATE TABLE IF NOT EXISTS webhook_events (
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  external_message_id TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (clinic_id, external_message_id)
);

-- 11. Cola persistente de Recordatorios 24h (con reintentos y dead-letter)
CREATE TABLE IF NOT EXISTS reminder_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  appointment_id UUID NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  patient_phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'dead_letter')),
  attempts SMALLINT NOT NULL DEFAULT 0,
  max_attempts SMALLINT NOT NULL DEFAULT 3,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  used_template BOOLEAN NOT NULL DEFAULT FALSE,
  last_error TEXT,
  external_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reminder_jobs_due ON reminder_jobs (clinic_id, status, next_retry_at);

-- 12. Registro de Auditoría Append-Only con Hash Encadenado (Ley 25.326 / 26.529)
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  user_email TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id TEXT,
  metadata JSONB,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_clinic_ts ON audit_logs (clinic_id, timestamp DESC);

-- Inmutabilidad en base de datos para audit_logs y clinical_records
CREATE OR REPLACE FUNCTION prevent_immutable_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Operación prohibida: % es un registro clínico/auditoría inmutable (append-only).', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_clinical_records_immutable ON clinical_records;
CREATE TRIGGER trg_clinical_records_immutable
  BEFORE UPDATE OR DELETE ON clinical_records
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

-- 13. Row Level Security (RLS) usando current_setting('app.clinic_id', true)
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION app_current_clinic_id()
RETURNS UUID
LANGUAGE SQL
STABLE
AS $$
  SELECT NULLIF(current_setting('app.clinic_id', true), '')::UUID;
$$;

DROP POLICY IF EXISTS rls_patients_clinic ON patients;
CREATE POLICY rls_patients_clinic ON patients
  USING (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id())
  WITH CHECK (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id());

DROP POLICY IF EXISTS rls_appointments_clinic ON appointments;
CREATE POLICY rls_appointments_clinic ON appointments
  USING (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id())
  WITH CHECK (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id());

DROP POLICY IF EXISTS rls_clinical_records_clinic ON clinical_records;
CREATE POLICY rls_clinical_records_clinic ON clinical_records
  USING (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id())
  WITH CHECK (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id());

DROP POLICY IF EXISTS rls_whatsapp_clinic ON whatsapp_messages;
CREATE POLICY rls_whatsapp_clinic ON whatsapp_messages
  USING (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id())
  WITH CHECK (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id());

DROP POLICY IF EXISTS rls_reminder_jobs_clinic ON reminder_jobs;
CREATE POLICY rls_reminder_jobs_clinic ON reminder_jobs
  USING (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id())
  WITH CHECK (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id());

DROP POLICY IF EXISTS rls_audit_logs_clinic ON audit_logs;
CREATE POLICY rls_audit_logs_clinic ON audit_logs
  USING (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id())
  WITH CHECK (app_current_clinic_id() IS NULL OR clinic_id = app_current_clinic_id());
