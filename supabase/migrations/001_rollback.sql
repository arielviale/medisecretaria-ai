-- Rollback de 001_initial_schema.sql
DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
DROP TRIGGER IF EXISTS trg_clinical_records_immutable ON clinical_records;
DROP FUNCTION IF EXISTS prevent_immutable_mutation();
DROP FUNCTION IF EXISTS app_current_clinic_id();

DROP TABLE IF EXISTS audit_logs CASCADE;
DROP TABLE IF EXISTS reminder_jobs CASCADE;
DROP TABLE IF EXISTS webhook_events CASCADE;
DROP TABLE IF EXISTS whatsapp_messages CASCADE;
DROP TABLE IF EXISTS clinical_records CASCADE;
DROP TABLE IF EXISTS appointments CASCADE;
DROP TABLE IF EXISTS patients CASCADE;
DROP TABLE IF EXISTS password_resets CASCADE;
DROP TABLE IF EXISTS sessions CASCADE;
DROP TABLE IF EXISTS memberships CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS clinics CASCADE;
DROP TABLE IF EXISTS schema_migrations CASCADE;
