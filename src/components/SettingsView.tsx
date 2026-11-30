import React, { useState, useEffect, useCallback } from 'react';
import {
  Save,
  CheckCircle2,
  Bot,
  Clock,
  DollarSign,
  Building,
  AlertCircle,
  ShieldCheck,
  Bell,
  RefreshCw,
  Database,
  Lock,
  Users,
  KeyRound,
  UserPlus,
  Activity
} from 'lucide-react';
import {
  AuditLogEntry,
  AuthUser,
  DoctorConfig,
  OperationalMetrics,
  ReminderJob,
  SystemCapabilities,
  UserRole
} from '../types';
import { apiFetch } from '../utils/api';
import type { ToastType } from './ToastContainer';

interface SettingsViewProps {
  config: DoctorConfig;
  authUser?: AuthUser | null;
  systemInfo?: SystemCapabilities | null;
  onSaveConfig: (updated: DoctorConfig) => Promise<boolean>;
  onOpenQrModal?: () => void;
  onResetDemo?: () => void;
  onNotify?: (type: ToastType, message: string) => void;
  onDataRefresh?: () => Promise<void>;
}

const WEEK_DAYS = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mié' },
  { value: 4, label: 'Jue' },
  { value: 5, label: 'Vie' },
  { value: 6, label: 'Sáb' },
  { value: 0, label: 'Dom' }
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  config,
  authUser,
  systemInfo,
  onSaveConfig,
  onOpenQrModal,
  onResetDemo,
  onNotify,
  onDataRefresh
}) => {
  const [formData, setFormData] = useState<DoctorConfig>(config);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [newInsurance, setNewInsurance] = useState('');

  // Observabilidad, Auditoría y Cola
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditChainStatus, setAuditChainStatus] = useState<{ valid: boolean; total: number } | null>(null);
  const [metrics, setMetrics] = useState<OperationalMetrics | null>(null);
  const [reminderJobs, setReminderJobs] = useState<ReminderJob[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [runningReminders, setRunningReminders] = useState(false);

  // Gestión de usuarios (RBAC)
  const [teamUsers, setTeamUsers] = useState<AuthUser[]>([]);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('secretary');
  const [newUserLicense, setNewUserLicense] = useState('');
  const [newUserPass, setNewUserPass] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);

  // Seguridad propia (Cambio de clave + MFA TOTP)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [mfaEnabled, setMfaEnabled] = useState<boolean>(Boolean(authUser?.mfaEnabled));
  const [mfaSetupSecret, setMfaSetupSecret] = useState<string | null>(null);
  const [mfaSetupUri, setMfaSetupUri] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const isDoctorOrAdmin = authUser?.role !== 'secretary';

  useEffect(() => {
    setFormData(config);
  }, [config]);

  useEffect(() => {
    setMfaEnabled(Boolean(authUser?.mfaEnabled));
  }, [authUser?.mfaEnabled]);

  const loadOperationalData = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const jobsRes = await apiFetch('/api/reminders/jobs');
      if (jobsRes.ok) {
        setReminderJobs(await jobsRes.json());
      }

      if (isDoctorOrAdmin) {
        const [logsRes, usersRes, metricsRes] = await Promise.all([
          apiFetch('/api/audit-logs?limit=25'),
          apiFetch('/api/users'),
          apiFetch('/api/metrics')
        ]);
        if (logsRes.ok) setAuditLogs(await logsRes.json());
        if (usersRes.ok) setTeamUsers(await usersRes.json());
        if (metricsRes.ok) setMetrics(await metricsRes.json());
      }
    } catch {
      // ignore
    } finally {
      setLoadingLogs(false);
    }
  }, [isDoctorOrAdmin]);

  useEffect(() => {
    loadOperationalData();
  }, [loadOperationalData]);

  const handleVerifyAuditChain = async () => {
    const res = await apiFetch('/api/audit-logs/verify');
    if (res.ok) {
      const data = await res.json();
      setAuditChainStatus(data);
      onNotify?.(
        data.valid ? 'success' : 'error',
        data.valid
          ? `Cadena SHA-256 íntegra (${data.total} registros verificados).`
          : `Se detectó alteración en la cadena de auditoría.`
      );
    }
  };

  const handleRunReminders = async () => {
    setRunningReminders(true);
    try {
      const res = await apiFetch('/api/reminders/run', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify?.('error', data?.error || 'No se pudieron ejecutar los recordatorios.');
        return;
      }
      if (data.skippedReason) {
        onNotify?.('warning', data.skippedReason);
      } else if (data.processed === 0 && (data.failedIds?.length || 0) === 0) {
        onNotify?.('info', 'No hay turnos pendientes de recordatorio para mañana.');
      } else {
        onNotify?.(
          'success',
          `Recordatorios despachados: ${data.processed}. Fallidos: ${data.failedIds?.length || 0}.`
        );
        await onDataRefresh?.();
        await loadOperationalData();
      }
    } catch {
      onNotify?.('error', 'Error de red al ejecutar recordatorios.');
    } finally {
      setRunningReminders(false);
    }
  };

  const handleCreateTeamUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    try {
      const res = await apiFetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: newUserEmail,
          name: newUserName,
          role: newUserRole,
          licenseNumber: newUserLicense || undefined,
          temporaryPassword: newUserPass
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify?.('error', data?.error || 'No se pudo crear el usuario.');
        return;
      }
      onNotify?.('success', `Usuario ${data.email} creado (deberá cambiar su contraseña temporal).`);
      setNewUserEmail('');
      setNewUserName('');
      setNewUserLicense('');
      setNewUserPass('');
      await loadOperationalData();
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleUserActive = async (u: AuthUser) => {
    const res = await apiFetch(`/api/users/${u.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !u.active })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      onNotify?.('error', data?.error || 'No se pudo actualizar el usuario.');
      return;
    }
    onNotify?.('success', u.active ? `Usuario ${u.email} desactivado y sesiones revocadas.` : `Usuario ${u.email} reactivado.`);
    await loadOperationalData();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      onNotify?.('error', data?.error || 'No se pudo cambiar la contraseña.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    onNotify?.('success', 'Contraseña actualizada con éxito.');
  };

  const handleSetupMfa = async () => {
    const res = await apiFetch('/api/auth/mfa/setup', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      onNotify?.('error', data?.error || 'Error iniciando configuración 2FA.');
      return;
    }
    setMfaSetupSecret(data.secret);
    setMfaSetupUri(data.otpauthUri);
  };

  const handleVerifyEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/auth/mfa/verify-enable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: mfaCode })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      onNotify?.('error', data?.error || 'Código 2FA inválido.');
      return;
    }
    setMfaEnabled(true);
    setMfaSetupSecret(null);
    setMfaSetupUri(null);
    setMfaCode('');
    onNotify?.('success', 'Autenticación de dos factores (2FA) activada.');
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/auth/mfa/disable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: mfaCode })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      onNotify?.('error', data?.error || 'Código 2FA inválido.');
      return;
    }
    setMfaEnabled(false);
    setMfaCode('');
    onNotify?.('info', 'Autenticación de dos factores desactivada.');
  };

  const toggleWorkDay = (day: number) => {
    if (!isDoctorOrAdmin) return;
    const exists = formData.workDays.includes(day);
    const nextDays = exists
      ? formData.workDays.filter(d => d !== day)
      : [...formData.workDays, day].sort((a, b) => a - b);
    setFormData({ ...formData, workDays: nextDays });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDoctorOrAdmin) return;
    setFormError(null);

    if (formData.workDays.length === 0) {
      setFormError('Debés seleccionar al menos un día de atención.');
      return;
    }
    if (formData.startTime >= formData.endTime) {
      setFormError('La hora de inicio de jornada debe ser anterior a la hora de fin.');
      return;
    }

    setSaving(true);
    try {
      const ok = await onSaveConfig(formData);
      if (ok) {
        setSaved(true);
        await loadOperationalData();
        setTimeout(() => setSaved(false), 3000);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddInsurance = () => {
    if (!isDoctorOrAdmin) return;
    const trimmed = newInsurance.trim();
    if (!trimmed) return;
    if (!formData.acceptedInsurances.includes(trimmed)) {
      setFormData({
        ...formData,
        acceptedInsurances: [...formData.acceptedInsurances, trimmed]
      });
    }
    setNewInsurance('');
  };

  const handleRemoveInsurance = (ins: string) => {
    if (!isDoctorOrAdmin) return;
    setFormData({
      ...formData,
      acceptedInsurances: formData.acceptedInsurances.filter(i => i !== ins)
    });
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto text-xs">
      {!isDoctorOrAdmin && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 font-semibold flex items-center gap-3">
          <Lock className="w-5 h-5 text-amber-400 shrink-0" />
          <span>
            Perfil <strong>Secretaría</strong>: la configuración del consultorio está en modo solo lectura. Podés disparar recordatorios 24h y cambiar tu contraseña.
          </span>
        </div>
      )}

      {saved && (
        <div role="status" className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          <span>¡Configuración del Consultorio y Secretaria IA guardada con éxito!</span>
        </div>
      )}

      {formError && (
        <div role="alert" className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-300 font-bold flex items-center gap-2">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      {/* Formulario principal del Consultorio */}
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
            <Building className="w-4 h-4 text-teal-400" /> Perfil del Médico y Consultorio
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Nombre Completo del Médico</label>
              <input
                type="text"
                required
                disabled={!isDoctorOrAdmin}
                value={formData.doctorName}
                onChange={(e) => setFormData({ ...formData, doctorName: e.target.value })}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl font-medium focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Especialidad Médica</label>
              <input
                type="text"
                required
                disabled={!isDoctorOrAdmin}
                value={formData.specialty}
                onChange={(e) => setFormData({ ...formData, specialty: e.target.value })}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl font-medium focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Matrícula (Nacional / Provincial)</label>
              <input
                type="text"
                required
                disabled={!isDoctorOrAdmin}
                value={formData.licenseNumber}
                onChange={(e) => setFormData({ ...formData, licenseNumber: e.target.value })}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl font-medium focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Teléfono de Contacto Consultorio</label>
              <input
                type="text"
                required
                disabled={!isDoctorOrAdmin}
                value={formData.consultoryPhone}
                onChange={(e) => setFormData({ ...formData, consultoryPhone: e.target.value })}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl font-medium focus:outline-none disabled:opacity-60"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-300 mb-1">Dirección del Consultorio</label>
              <input
                type="text"
                required
                disabled={!isDoctorOrAdmin}
                value={formData.consultoryAddress}
                onChange={(e) => setFormData({ ...formData, consultoryAddress: e.target.value })}
                className="glass-input w-full px-3.5 py-2.5 rounded-xl font-medium focus:outline-none disabled:opacity-60"
              />
            </div>
          </div>
        </div>

        <div className="glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
            <Clock className="w-4 h-4 text-teal-400" /> Días, Horarios de Atención y Duración de Turnos
          </h3>

          <div>
            <label className="block font-semibold text-slate-300 mb-2">Días Laborables de Atención</label>
            <div className="flex items-center gap-2 flex-wrap">
              {WEEK_DAYS.map(day => {
                const active = formData.workDays.includes(day.value);
                return (
                  <button
                    type="button"
                    key={day.value}
                    disabled={!isDoctorOrAdmin}
                    onClick={() => toggleWorkDay(day.value)}
                    className={`px-3.5 py-2 rounded-xl font-bold border transition-all disabled:opacity-60 ${
                      active
                        ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                        : 'bg-slate-900/60 text-slate-500 border-slate-800 hover:text-slate-300'
                    }`}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Hora Inicio Jornada</label>
              <input
                type="time"
                disabled={!isDoctorOrAdmin}
                value={formData.startTime}
                onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Hora Fin Jornada</label>
              <input
                type="time"
                disabled={!isDoctorOrAdmin}
                value={formData.endTime}
                onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Duración por Turno (minutos)</label>
              <select
                disabled={!isDoctorOrAdmin}
                value={formData.intervalMinutes}
                onChange={(e) => setFormData({ ...formData, intervalMinutes: Number(e.target.value) })}
                className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none disabled:opacity-60"
              >
                <option value={15}>15 minutos</option>
                <option value={20}>20 minutos</option>
                <option value={30}>30 minutos (Recomendado)</option>
                <option value={45}>45 minutos</option>
                <option value={60}>60 minutos</option>
              </select>
            </div>
          </div>
        </div>

        <div className="glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
            <DollarSign className="w-4 h-4 text-teal-400" /> Coberturas Médicas Aceptadas y Arancel
          </h3>

          <div>
            <label className="block font-semibold text-slate-300 mb-1">Valor Consulta Particular ($ ARS)</label>
            <input
              type="number"
              min={0}
              disabled={!isDoctorOrAdmin}
              value={formData.consultationFee}
              onChange={(e) => setFormData({ ...formData, consultationFee: Number(e.target.value) })}
              className="glass-input w-full max-w-xs px-3.5 py-2 rounded-xl font-bold text-emerald-400 focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="space-y-2 pt-2">
            <label className="block font-semibold text-slate-300">Obras Sociales / Prepagas Habilitadas:</label>
            <div className="flex items-center gap-2 flex-wrap">
              {formData.acceptedInsurances.map((ins, i) => (
                <span key={i} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-900 border border-slate-700 text-teal-300 font-bold">
                  {ins}
                  {isDoctorOrAdmin && (
                    <button
                      type="button"
                      aria-label={`Quitar ${ins}`}
                      onClick={() => handleRemoveInsurance(ins)}
                      className="text-slate-400 hover:text-rose-400 font-bold ml-1"
                    >
                      ✕
                    </button>
                  )}
                </span>
              ))}
            </div>

            {isDoctorOrAdmin && (
              <div className="flex items-center gap-2 max-w-sm pt-2">
                <input
                  type="text"
                  placeholder="Agregar nueva obra social..."
                  value={newInsurance}
                  onChange={(e) => setNewInsurance(e.target.value)}
                  className="glass-input flex-1 px-3 py-1.5 rounded-xl"
                />
                <button
                  type="button"
                  onClick={handleAddInsurance}
                  className="px-3 py-1.5 rounded-xl bg-teal-500 text-slate-950 font-bold hover:bg-teal-400"
                >
                  Agregar
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
            <Bot className="w-4 h-4 text-emerald-400" /> Parámetros de la Secretaria Virtual (WhatsApp)
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-900 border border-slate-800">
              <div>
                <span className="font-bold text-white block">Bot de WhatsApp Activo</span>
                <span className="text-[11px] text-slate-400">Responde chats y agenda turnos según disponibilidad real.</span>
              </div>
              <input
                type="checkbox"
                disabled={!isDoctorOrAdmin}
                checked={formData.whatsappBotActive}
                onChange={(e) => setFormData({ ...formData, whatsappBotActive: e.target.checked })}
                className="w-5 h-5 accent-teal-500 cursor-pointer disabled:opacity-60"
              />
            </div>

            <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-900 border border-slate-800">
              <div>
                <span className="font-bold text-white block">Recordatorio Automático (24 hs antes)</span>
                <span className="text-[11px] text-slate-400">Cola persistente con plantilla Meta fuera de ventana 24h.</span>
              </div>
              <input
                type="checkbox"
                disabled={!isDoctorOrAdmin}
                checked={formData.autoReminder24h}
                onChange={(e) => setFormData({ ...formData, autoReminder24h: e.target.checked })}
                className="w-5 h-5 accent-teal-500 cursor-pointer disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Tono Conversacional de la Secretaria</label>
              <select
                disabled={!isDoctorOrAdmin}
                value={formData.aiTone}
                onChange={(e) => setFormData({ ...formData, aiTone: e.target.value as DoctorConfig['aiTone'] })}
                className="glass-input w-full max-w-sm px-3.5 py-2 rounded-xl focus:outline-none disabled:opacity-60"
              >
                <option value="profesional_cálido">Profesional y Cálido (Recomendado)</option>
                <option value="formal">Formal y Protocolar</option>
                <option value="conciso">Conciso y Directo</option>
              </select>
            </div>

            <button
              type="button"
              disabled={runningReminders}
              onClick={handleRunReminders}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 border border-amber-500/30 font-bold transition-all disabled:opacity-60"
            >
              <Bell className="w-4 h-4" />
              {runningReminders ? 'Procesando cola...' : 'Procesar Cola Recordatorios 24h'}
            </button>
          </div>

          <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-emerald-950/20 border-emerald-500/20">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <span className="font-bold text-white block">Canal WhatsApp Business</span>
                <span className="text-[11px] text-slate-400">Generá el código QR directo hacia la línea del consultorio.</span>
              </div>
            </div>
            {onOpenQrModal && (
              <button
                type="button"
                onClick={onOpenQrModal}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-bold text-xs shadow-md shadow-emerald-500/20 transition-all shrink-0"
              >
                Ver Código QR del Canal
              </button>
            )}
          </div>
        </div>

        {isDoctorOrAdmin && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-extrabold text-xs shadow-lg shadow-teal-500/20 hover:from-teal-400 hover:to-emerald-400 transition-all disabled:opacity-60"
            >
              <Save className="w-4 h-4 stroke-[3]" /> {saving ? 'Guardando...' : 'Guardar Cambios de Consultorio'}
            </button>
          </div>
        )}
      </form>

      {/* Seguridad de Mi Cuenta: Contraseña y 2FA TOTP */}
      <div className="glass-panel p-6 rounded-3xl border border-slate-800 space-y-5">
        <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
          <KeyRound className="w-4 h-4 text-teal-400" /> Seguridad de Mi Cuenta (Contraseña y 2FA / MFA)
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <form onSubmit={handleChangePassword} className="space-y-3 p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
            <p className="font-bold text-white">Cambiar Contraseña</p>
            <input
              type="password"
              required
              placeholder="Contraseña actual"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="glass-input w-full px-3 py-2 rounded-xl"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Nueva contraseña (mín. 8 chars, letras y números)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="glass-input w-full px-3 py-2 rounded-xl"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold"
            >
              Actualizar Contraseña
            </button>
          </form>

          <div className="space-y-3 p-4 rounded-2xl bg-slate-900/70 border border-slate-800">
            <div className="flex items-center justify-between">
              <p className="font-bold text-white">Autenticación 2FA (TOTP)</p>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                mfaEnabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
              }`}>
                {mfaEnabled ? '2FA Activo' : 'Desactivado'}
              </span>
            </div>

            {!mfaEnabled && !mfaSetupSecret && (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-400">
                  Protegé tu cuenta médica con códigos de 6 dígitos (Google Authenticator / Authy).
                </p>
                <button
                  type="button"
                  onClick={handleSetupMfa}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-teal-300 border border-teal-500/30 font-bold"
                >
                  Configurar 2FA
                </button>
              </div>
            )}

            {!mfaEnabled && mfaSetupSecret && (
              <form onSubmit={handleVerifyEnableMfa} className="space-y-2">
                <p className="text-[11px] text-slate-300">
                  Clave secreta TOTP (agregala en tu app autenticadora):
                </p>
                <code className="block p-2 rounded-lg bg-slate-950 text-teal-300 font-mono break-all text-[11px]">
                  {mfaSetupSecret}
                </code>
                {mfaSetupUri && (
                  <p className="text-[10px] text-slate-500 break-all">URI: {mfaSetupUri}</p>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="Código 6 dígitos"
                    className="glass-input flex-1 px-3 py-1.5 rounded-xl"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-bold"
                  >
                    Activar
                  </button>
                </div>
              </form>
            )}

            {mfaEnabled && (
              <form onSubmit={handleDisableMfa} className="space-y-2">
                <p className="text-[11px] text-slate-400">Ingresá un código vigente de tu app para desactivar 2FA:</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="Código 6 dígitos"
                    className="glass-input flex-1 px-3 py-1.5 rounded-xl"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold"
                  >
                    Desactivar
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Gestión de Equipo y Usuarios (RBAC) */}
      {isDoctorOrAdmin && (
        <div className="glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
            <Users className="w-4 h-4 text-teal-400" /> Gestión de Equipo y Accesos (RBAC)
          </h3>

          <div className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-950/50">
            {teamUsers.map(u => (
              <div key={u.id} className="p-3 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <p className="font-bold text-white">
                    {u.name} <span className="text-slate-400 font-normal">({u.email})</span>
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Rol: <strong className="text-teal-300 uppercase">{u.role}</strong> • {u.mfaEnabled ? '2FA Activo' : 'Sin 2FA'} • {u.active ? 'Activo' : 'Desactivado'}
                  </p>
                </div>
                {u.id !== authUser?.id && (
                  <button
                    type="button"
                    onClick={() => handleToggleUserActive(u)}
                    className={`px-3 py-1.5 rounded-xl font-bold text-[11px] border ${
                      u.active
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    {u.active ? 'Dar de baja y revocar sesión' : 'Reactivar'}
                  </button>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handleCreateTeamUser} className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
            <p className="font-bold text-teal-300 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4" /> Dar de alta nuevo usuario en la clínica
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Nombre completo"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                className="glass-input px-3 py-2 rounded-xl"
              />
              <input
                type="email"
                required
                placeholder="correo@consultorio.com"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                className="glass-input px-3 py-2 rounded-xl"
              />
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                className="glass-input px-3 py-2 rounded-xl"
              >
                <option value="secretary">Secretaría (Agenda/Turnos/WhatsApp)</option>
                <option value="doctor">Médico (Acceso clínico completo)</option>
              </select>
              <input
                type="password"
                required
                minLength={8}
                placeholder="Contraseña temporal (mín. 8, letras+números)"
                value={newUserPass}
                onChange={(e) => setNewUserPass(e.target.value)}
                className="glass-input px-3 py-2 rounded-xl"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <input
                type="text"
                placeholder="Matrícula (solo si es médico)"
                value={newUserLicense}
                onChange={(e) => setNewUserLicense(e.target.value)}
                className="glass-input px-3 py-2 rounded-xl max-w-xs"
              />
              <button
                type="submit"
                disabled={creatingUser}
                className="px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold disabled:opacity-60"
              >
                {creatingUser ? 'Creando...' : 'Crear Usuario'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Integraciones, Observabilidad & Auditoría Clínica */}
      <div className="glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-400" /> Observabilidad, Persistencia Real &amp; Auditoría Inmutable
          </h3>
          <div className="flex items-center gap-3">
            {isDoctorOrAdmin && (
              <button
                type="button"
                onClick={handleVerifyAuditChain}
                className="text-[11px] font-bold px-3 py-1 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
              >
                Verificar Cadena SHA-256
              </button>
            )}
            <button
              type="button"
              onClick={loadOperationalData}
              disabled={loadingLogs}
              className="flex items-center gap-1.5 text-[11px] font-semibold text-teal-400 hover:text-teal-300"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} /> Actualizar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
            <Database className={`w-5 h-5 ${systemInfo?.databaseEngine === 'postgresql' ? 'text-emerald-400' : 'text-amber-400'}`} />
            <div>
              <p className="text-[11px] text-slate-400">Motor Runtime Real</p>
              <p className="font-bold text-white">
                {systemInfo?.databaseEngine === 'postgresql' ? 'PostgreSQL Activo' : 'JSON Atómico Local'}
              </p>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
            <Lock className={`w-5 h-5 ${systemInfo?.encryptionAtRest ? 'text-emerald-400' : 'text-slate-400'}`} />
            <div>
              <p className="text-[11px] text-slate-400">Cifrado en Reposo</p>
              <p className="font-bold text-white">
                {systemInfo?.encryptionAtRest ? 'AES-256-GCM Activo' : 'Sin DATA_ENCRYPTION_KEY'}
              </p>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
            <Bot className={`w-5 h-5 ${systemInfo?.whatsappCloudConfigured ? 'text-emerald-400' : 'text-amber-400'}`} />
            <div>
              <p className="text-[11px] text-slate-400">WhatsApp Cloud API</p>
              <p className="font-bold text-white">
                {systemInfo?.whatsappCloudConfigured ? 'Meta Conectado' : 'Modo Simulador'}
              </p>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
            <Activity className="w-5 h-5 text-teal-400" />
            <div>
              <p className="text-[11px] text-slate-400">Latencia p95 / 5xx</p>
              <p className="font-bold text-white">
                {metrics ? `${metrics.latencyP95Ms} ms • ${metrics.errors5xx} err` : 'Activo'}
              </p>
            </div>
          </div>
        </div>

        {auditChainStatus && (
          <div className={`p-3 rounded-xl border text-[11px] font-bold ${
            auditChainStatus.valid
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}>
            {auditChainStatus.valid
              ? `✅ Cadena de auditoría append-only verificada (${auditChainStatus.total} registros sin alteraciones).`
              : `⚠️ Integridad de cadena comprometida en registro ${auditChainStatus.total}.`}
          </div>
        )}

        {reminderJobs.length > 0 && (
          <div className="space-y-1.5">
            <p className="font-semibold text-slate-300">Cola de Recordatorios 24h ({reminderJobs.length}):</p>
            <div className="max-h-36 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950/60 divide-y divide-slate-800/80">
              {reminderJobs.map(job => (
                <div key={job.id} className="px-3.5 py-2 flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">
                    {job.patientPhone} • {job.usedTemplate ? 'Plantilla Meta' : 'Ventana 24h'} (intentos: {job.attempts})
                  </span>
                  <span className={`font-bold uppercase ${
                    job.status === 'sent' ? 'text-emerald-400' : job.status === 'dead_letter' ? 'text-rose-400' : 'text-amber-400'
                  }`}>
                    {job.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {isDoctorOrAdmin && (
          <div className="space-y-2">
            <p className="font-semibold text-slate-300">Últimos eventos auditados ({auditLogs.length}):</p>
            {auditLogs.length === 0 ? (
              <p className="text-slate-500 italic">Sin eventos registrados todavía.</p>
            ) : (
              <div className="max-h-56 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950/60 divide-y divide-slate-800/80">
                {auditLogs.map(log => (
                  <div key={log.id} className="px-3.5 py-2 flex items-center justify-between gap-3 text-[11px]">
                    <div className="min-w-0">
                      <span className="font-bold text-teal-300">{log.action}</span>
                      <span className="text-slate-500 mx-1.5">•</span>
                      <span className="text-slate-300">{log.userEmail}</span>
                      <span className="text-slate-500 ml-1.5">({log.resource})</span>
                    </div>
                    <span className="text-slate-500 shrink-0 font-mono">
                      #{log.hash.slice(0, 8)} • {new Date(log.timestamp).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {onResetDemo && isDoctorOrAdmin && (
        <div className="glass-panel p-6 rounded-3xl border border-rose-500/30 bg-rose-950/10 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-rose-300 flex items-center gap-2">
                ⚠️ Entorno de Demostración &amp; Pruebas
              </h3>
              <p className="text-[11px] text-slate-400 mt-1">
                Restablece todos los turnos agendados, conversaciones de WhatsApp e historias clínicas al estado inicial limpio.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetDemo}
              className="px-4 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 hover:border-rose-500 font-bold text-xs transition-all shrink-0 cursor-pointer"
            >
              🗑️ Restablecer Todos los Datos de Prueba
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
