import React, { useState } from 'react';
import { Settings, Save, CheckCircle2, Bot, Clock, DollarSign, Building } from 'lucide-react';
import { DoctorConfig } from '../types';

interface SettingsViewProps {
  config: DoctorConfig;
  onSaveConfig: (updated: DoctorConfig) => void;
  onOpenQrModal?: () => void;
  onResetDemo?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ config, onSaveConfig, onOpenQrModal, onResetDemo }) => {
  const [formData, setFormData] = useState<DoctorConfig>(config);
  const [saved, setSaved] = useState(false);
  const [newInsurance, setNewInsurance] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveConfig(formData);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const handleAddInsurance = () => {
    if (!newInsurance.trim()) return;
    if (!formData.acceptedInsurances.includes(newInsurance.trim())) {
      setFormData({
        ...formData,
        acceptedInsurances: [...formData.acceptedInsurances, newInsurance.trim()]
      });
    }
    setNewInsurance('');
  };

  const handleRemoveInsurance = (ins: string) => {
    setFormData({
      ...formData,
      acceptedInsurances: formData.acceptedInsurances.filter(i => i !== ins)
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl mx-auto text-xs">
      {/* Save Toast Notification */}
      {saved && (
        <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          <span>¡Configuración del Consultorio y Secretaria IA guardada con éxito!</span>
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
              value={formData.doctorName}
              onChange={(e) => setFormData({ ...formData, doctorName: e.target.value })}
              className="glass-input w-full px-3.5 py-2.5 rounded-xl font-medium focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-300 mb-1">Especialidad Médica</label>
            <input
              type="text"
              required
              value={formData.specialty}
              onChange={(e) => setFormData({ ...formData, specialty: e.target.value })}
              className="glass-input w-full px-3.5 py-2.5 rounded-xl font-medium focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-300 mb-1">Matrícula (Nacional / Provincial)</label>
            <input
              type="text"
              required
              value={formData.licenseNumber}
              onChange={(e) => setFormData({ ...formData, licenseNumber: e.target.value })}
              className="glass-input w-full px-3.5 py-2.5 rounded-xl font-medium focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-300 mb-1">Teléfono de Contacto Consultorio</label>
            <input
              type="text"
              required
              value={formData.consultoryPhone}
              onChange={(e) => setFormData({ ...formData, consultoryPhone: e.target.value })}
              className="glass-input w-full px-3.5 py-2.5 rounded-xl font-medium focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block font-semibold text-slate-300 mb-1">Dirección del Consultorio</label>
            <input
              type="text"
              required
              value={formData.consultoryAddress}
              onChange={(e) => setFormData({ ...formData, consultoryAddress: e.target.value })}
              className="glass-input w-full px-3.5 py-2.5 rounded-xl font-medium focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Working Hours & Interval */}
      <div className="glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
          <Clock className="w-4 h-4 text-teal-400" /> Horarios de Atención y Duración de Turnos
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block font-semibold text-slate-300 mb-1">Hora Inicio Jornada</label>
            <input
              type="time"
              value={formData.startTime}
              onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
              className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-300 mb-1">Hora Fin Jornada</label>
            <input
              type="time"
              value={formData.endTime}
              onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
              className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-300 mb-1">Duración por Turno (minutos)</label>
            <select
              value={formData.intervalMinutes}
              onChange={(e) => setFormData({ ...formData, intervalMinutes: Number(e.target.value) })}
              className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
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
            value={formData.consultationFee}
            onChange={(e) => setFormData({ ...formData, consultationFee: Number(e.target.value) })}
            className="glass-input w-full max-w-xs px-3.5 py-2 rounded-xl font-bold text-emerald-400 focus:outline-none"
          />
        </div>

        <div className="space-y-2 pt-2">
          <label className="block font-semibold text-slate-300">Obras Sociales / Prepagas Habilitadas:</label>
          <div className="flex items-center gap-2 flex-wrap">
            {formData.acceptedInsurances.map((ins, i) => (
              <span key={i} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-900 border border-slate-700 text-teal-300 font-bold">
                {ins}
                <button
                  type="button"
                  onClick={() => handleRemoveInsurance(ins)}
                  className="text-slate-400 hover:text-rose-400 font-bold ml-1"
                >
                  ✕
                </button>
              </span>
            ))}
          </div>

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
        </div>
      </div>

      {/* AI WhatsApp Secretary Settings */}
      <div className="glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-3">
          <Bot className="w-4 h-4 text-emerald-400" /> Parámetros de la Secretaria Virtual IA (WhatsApp)
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div>
              <span className="font-bold text-white block">Bot de WhatsApp Activo</span>
              <span className="text-[11px] text-slate-400">Responde chats y agendar turnos automáticamente 24/7.</span>
            </div>
            <input
              type="checkbox"
              checked={formData.whatsappBotActive}
              onChange={(e) => setFormData({ ...formData, whatsappBotActive: e.target.checked })}
              className="w-5 h-5 accent-teal-500 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div>
              <span className="font-bold text-white block">Recordatorio Automático (24 hs antes)</span>
              <span className="text-[11px] text-slate-400">Envía aviso preventivo por WhatsApp para reducir ausentismo.</span>
            </div>
            <input
              type="checkbox"
              checked={formData.autoReminder24h}
              onChange={(e) => setFormData({ ...formData, autoReminder24h: e.target.checked })}
              className="w-5 h-5 accent-teal-500 cursor-pointer"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-slate-300 mb-1">Tono Conversacional de la Secretaria IA</label>
          <select
            value={formData.aiTone}
            onChange={(e) => setFormData({ ...formData, aiTone: e.target.value as any })}
            className="glass-input w-full max-w-sm px-3.5 py-2 rounded-xl focus:outline-none"
          >
            <option value="profesional_cálido">Profesional y Cálido (Recomendado)</option>
            <option value="formal">Formal y Protocolar</option>
            <option value="conciso">Conciso y Directo</option>
          </select>
        </div>

        {/* QR Linking Banner */}
        <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-emerald-950/20 border-emerald-500/20">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-white block">Vinculación de Línea WhatsApp Business</span>
              <span className="text-[11px] text-slate-400">Escaneá el código QR oficial para sincronizar el bot con el celular del médico.</span>
            </div>
          </div>
          {onOpenQrModal && (
            <button
              type="button"
              onClick={onOpenQrModal}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-bold text-xs shadow-md shadow-emerald-500/20 transition-all shrink-0"
            >
              Ver Código QR de Vinculación
            </button>
          )}
        </div>
      </div>

      {/* Reset Demo Data Panel */}
      {onResetDemo && (
        <div className="glass-panel p-6 rounded-3xl border border-rose-500/30 bg-rose-950/10 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-rose-300 flex items-center gap-2">
                ⚠️ Entorno de Demostración & Pruebas
              </h3>
              <p className="text-[11px] text-slate-400 mt-1">
                Restablece todos los turnos agendados, conversaciones de WhatsApp e historias clínicas al estado inicial limpio de fábrica.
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

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-extrabold text-xs shadow-lg shadow-teal-500/20 hover:from-teal-400 hover:to-emerald-400 transition-all"
        >
          <Save className="w-4 h-4 stroke-[3]" /> Guardar Cambios
        </button>
      </div>
    </form>
  );
};
