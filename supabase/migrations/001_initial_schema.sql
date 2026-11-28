-- MediSecretaria AI - Esquema PostgreSQL / Supabase (Fase 2)
-- Incluye integridad referencial, índice anti-overbooking, auditoría Ley 25.326 y RLS.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Consultorios / Clínicas (soporte multi-consultorio)
CREATE TABLE IF NOT EXISTS clinics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  license_number TEXT NOT NULL,
  consultory_address TEXT NOT NULL,
  consultory_phone TEXT NOT NULL,
  work_days SMALLINT[] NOT NULL DEFAULT '{1,2,3,4,5}',
  start_time TIME NOT NULL DEFAULT '09:00',
  end_time TIME NOT NULL DEFAULT '17:00',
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

-- 2. Perfiles y Roles (RBAC) vinculados a auth.users en Supabase
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'doctor', 'secretary')),
  license_number TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Pacientes
CREATE TABLE IF NOT EXISTS patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  dni TEXT NOT NULL DEFAULT 'En trámite',
  insurance_provider TEXT NOT NULL DEFAULT 'Particular',
  insurance_number TEXT NOT NULL DEFAULT '-',
  birth_date DATE,
  allergies TEXT,
  medical_history TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patients_clinic_phone ON patients (clinic_id, phone);
CREATE INDEX IF NOT EXISTS idx_patients_clinic_dni ON patients (clinic_id, dni);

-- 4. Turnos / Agenda (con restricción única parcial anti-overbooking)
CREATE TABLE IF NOT EXISTS appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  date DATE NOT NULL,
  time CHAR(5) NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'attended', 'cancelled', 'pending_triage', 'no_show')),
  reason_for_visit TEXT NOT NULL,
  triage_summary JSONB,
  doctor_notes TEXT,
  reminder_24h_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_unique_active_slot
  ON appointments (clinic_id, date, time)
  WHERE status NOT IN ('cancelled', 'no_show');

CREATE INDEX IF NOT EXISTS idx_appointments_clinic_date ON appointments (clinic_id, date);

-- 5. Historias Clínicas / Evoluciones SOAP
CREATE TABLE IF NOT EXISTS clinical_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
  author_user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  diagnosis TEXT NOT NULL,
  diagnosis_code TEXT,
  subjective TEXT,
  objective TEXT,
  assessment TEXT,
  plan TEXT,
  prescriptions JSONB NOT NULL DEFAULT '[]'::jsonb,
  lab_orders TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clinical_records_patient ON clinical_records (clinic_id, patient_id, date DESC);

-- 6. Mensajes de WhatsApp
CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_phone TEXT NOT NULL,
  patient_name TEXT,
  sender TEXT NOT NULL CHECK (sender IN ('patient', 'assistant', 'doctor')),
  text TEXT NOT NULL,
  intent TEXT,
  metadata JSONB,
  external_message_id TEXT,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_phone ON whatsapp_messages (clinic_id, patient_phone, timestamp);

-- 7. Registro de Auditoría (Trazabilidad Ley 25.326 / Ley 26.529)
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  user_id UUID,
  user_email TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_clinic_created ON audit_logs (clinic_id, created_at DESC);

-- 8. Row Level Security (RLS)
ALTER TABLE clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Función auxiliar para obtener clinic_id del usuario autenticado en Supabase
CREATE OR REPLACE FUNCTION current_user_clinic_id()
RETURNS UUID
LANGUAGE SQL
STABLE
AS $$
  SELECT clinic_id FROM profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION current_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
AS $$
  SELECT role FROM profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- Políticas de aislamiento por clínica y control RBAC
CREATE POLICY clinic_isolation_patients ON patients
  FOR ALL USING (clinic_id = current_user_clinic_id());

CREATE POLICY clinic_isolation_appointments ON appointments
  FOR ALL USING (clinic_id = current_user_clinic_id());

CREATE POLICY clinic_isolation_whatsapp ON whatsapp_messages
  FOR ALL USING (clinic_id = current_user_clinic_id());

-- Historias clínicas: solo médicos/admin pueden crear/modificar; lectura dentro de la clínica
CREATE POLICY clinical_records_select ON clinical_records
  FOR SELECT USING (clinic_id = current_user_clinic_id());

CREATE POLICY clinical_records_write_doctors ON clinical_records
  FOR INSERT WITH CHECK (
    clinic_id = current_user_clinic_id()
    AND current_user_role() IN ('admin', 'doctor')
  );

-- Auditoría: solo médicos/admin pueden leer logs de su clínica
CREATE POLICY audit_logs_select_doctors ON audit_logs
  FOR SELECT USING (
    clinic_id = current_user_clinic_id()
    AND current_user_role() IN ('admin', 'doctor')
  );
