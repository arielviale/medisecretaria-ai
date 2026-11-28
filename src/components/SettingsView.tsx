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
  Lock
} from 'lucide-react';
import { AuditLogEntry, AuthUser, DoctorConfig, SystemCapabilities } from '../types';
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

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [runningReminders, setRunningReminders] = useState(false);

  const isDoctorOrAdmin = authUser?.role !== 'secretary';

  useEffect(() => {
    setFormData(config);
  }, [config]);

  const loadAuditLogs = useCallback(async () => {
    if (!isDoctorOrAdmin) return;
    setLoadingLogs(true);
    try {
      const res = await apiFetch('/api/audit-logs?limit=25');
      if (res.ok) {
        const data = await res.json();
        setAuditLogs(Array.isArray(data) ? data : []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingLogs(false);
    }
  }, [isDoctorOrAdmin]);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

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
      } else if (data.processed === 0) {
        onNotify?.('info', 'No hay turnos pendientes de recordatorio para mañana.');
      } else {
        onNotify?.('success', `Se despacharon ${data.processed} recordatorio(s) de 24h.`);
        await onDataRefresh?.();
        await loadAuditLogs();
      }
    } catch {
      onNotify?.('error', 'Error de red al ejecutar recordatorios.');
    } finally {
      setRunningReminders(false);
    }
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
        await loadAuditLogs();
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
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl mx-auto text-xs">
      {!isDoctorOrAdmin && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 font-semibold flex items-center gap-3">
          <Lock className="w-5 h-5 text-amber-400 shrink-0" />
          <span>
            Perfil <strong>Secretaría</strong>: la configuración del consultorio está en modo solo lectura. Podés disparar recordatorios 24h manualmente.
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

      {/* Doctor & Consultory Profile */}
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

      {/* Working Hours, Days & Interval */}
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

      {/* Obras Sociales & Prepagas */}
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

      {/* AI & WhatsApp Cloud Settings */}
      <div className="glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
          <Bot className="w-4 h-4 text-emerald-400" /> Parámetros de la Secretaria Virtual IA (WhatsApp)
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
              <span className="text-[11px] text-slate-400">Programa envío preventivo por WhatsApp al día previo.</span>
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
            <label className="block font-semibold text-slate-300 mb-1">Tono Conversacional de la Secretaria IA</label>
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
            {runningReminders ? 'Ejecutando...' : 'Disparar Recordatorios 24h Ahora'}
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

      {/* Integraciones & Auditoría Clínica */}
      <div className="glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-400" /> Integraciones de Producción &amp; Auditoría Clínica (Ley 25.326)
          </h3>
          {isDoctorOrAdmin && (
            <button
              type="button"
              onClick={loadAuditLogs}
              disabled={loadingLogs}
              className="flex items-center gap-1.5 text-[11px] font-semibold text-teal-400 hover:text-teal-300"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} /> Actualizar Logs
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
            <SparklesBadge active={systemInfo?.aiProvider !== 'local'} />
            <div>
              <p className="text-[11px] text-slate-400">Motor IA SOAP</p>
              <p className="font-bold text-white uppercase">{systemInfo?.aiProvider || 'local'}</p>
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
            <Database className="w-5 h-5 text-teal-400" />
            <div>
              <p className="text-[11px] text-slate-400">Motor de Persistencia</p>
              <p className="font-bold text-white">
                {systemInfo?.databaseEngine === 'postgresql' ? 'PostgreSQL / Supabase' : 'JSON Atómico + SQL Ready'}
              </p>
            </div>
          </div>
        </div>

        {isDoctorOrAdmin && (
          <div className="space-y-2">
            <p className="font-semibold text-slate-300">Últimos eventos auditados ({auditLogs.length}):</p>
            {auditLogs.length === 0 ? (
              <p className="text-slate-500 italic">Sin eventos registrados todavía en esta sesión.</p>
            ) : (
              <div className="max-h-56 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-950/60 divide-y divide-slate-800/80">
                {auditLogs.map(log => (
                  <div key={log.id} className="px-3.5 py-2 flex items-center justify-between gap-3 text-[11px]">
                    <div className="min-w-0">
                      <span className="font-bold text-teal-300">{log.action}</span>
                      <span className="text-slate-500 mx-1.5">•</span>
                      <span className="text-slate-300">{log.userEmail}</span>
                      <span className="text-slate-500 ml-1.5">({log.resource}{log.resourceId ? `:${log.resourceId.slice(0, 8)}` : ''})</span>
                    </div>
                    <span className="text-slate-500 shrink-0">
                      {new Date(log.timestamp).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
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

      {isDoctorOrAdmin && (
        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-extrabold text-xs shadow-lg shadow-teal-500/20 hover:from-teal-400 hover:to-emerald-400 transition-all disabled:opacity-60"
          >
            <Save className="w-4 h-4 stroke-[3]" /> {saving ? 'Guardando...' : 'Guardar Cambios'}
          </button>
        </div>
      )}
    </form>
  );
};

const SparklesBadge: React.FC<{ active: boolean }> = ({ active }) => (
  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
    active ? 'bg-emerald-500/20 text-emerald-400' : 'bg-teal-500/20 text-teal-400'
  }`}>
    IA
  </div>
);
