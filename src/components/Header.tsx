import React from 'react';
import { Stethoscope, Bot, Activity, CalendarCheck, ShieldCheck, LogOut, RotateCcw } from 'lucide-react';
import { DoctorConfig } from '../types';

interface HeaderProps {
  config: DoctorConfig;
  todayApptsCount: number;
  triagesCount: number;
  onOpenQrModal?: () => void;
  onLogout?: () => void;
  onResetDemo?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ config, todayApptsCount, triagesCount, onOpenQrModal, onLogout, onResetDemo }) => {
  return (
    <header className="glass-panel border-b border-slate-800/80 sticky top-0 z-40 px-4 py-3 md:px-6 md:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 md:w-12 md:h-12 rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 flex items-center justify-center shadow-lg shadow-teal-500/20 shrink-0">
          <Stethoscope className="w-5 h-5 md:w-7 md:h-7 text-slate-950 stroke-[2.5]" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base md:text-xl font-extrabold text-white tracking-tight">{config.doctorName}</h1>
            <span className="inline-flex items-center gap-1 text-[10px] md:text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <ShieldCheck className="w-3 h-3 md:w-3.5 md:h-3.5" /> {config.licenseNumber.startsWith('M') ? config.licenseNumber : `MN: ${config.licenseNumber}`}
            </span>
          </div>
          <p className="text-[11px] md:text-xs text-slate-400 font-medium truncate">{config.specialty} • {config.consultoryAddress}</p>
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        {/* Status Badge de Secretaria IA por WhatsApp */}
        <button
          onClick={onOpenQrModal}
          title="Ver o Vincular Código QR de WhatsApp"
          className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 cursor-pointer transition-all text-left"
        >
          <div className="relative flex items-center justify-center">
            <div className="w-3 h-3 rounded-full bg-emerald-500 animate-ping absolute opacity-75"></div>
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400"></div>
          </div>
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-teal-400" />
            <div>
              <p className="text-xs font-bold text-slate-200 flex items-center gap-1">
                Secretaria IA WhatsApp
              </p>
              <p className="text-[10px] text-emerald-400 font-semibold">Activa 24/7 • QR Vinculado</p>
            </div>
          </div>
        </button>

        {/* Quick Stats Pills */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-xs font-medium text-slate-300">
            <CalendarCheck className="w-4 h-4 text-teal-400" />
            <span>Turnos Hoy: <strong className="text-white font-bold">{todayApptsCount}</strong></span>
          </div>

          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-xs font-medium text-slate-300">
            <Activity className="w-4 h-4 text-amber-400" />
            <span>Triajes: <strong className="text-amber-400 font-bold">{triagesCount}</strong></span>
          </div>
        </div>

        {/* Reiniciar Demo Button */}
        {onResetDemo && (
          <button
            onClick={onResetDemo}
            title="Borrar datos de prueba y restablecer estado inicial"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:border-amber-500/50 transition text-xs font-bold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Reiniciar Demo</span>
          </button>
        )}

        {/* Logout / Lock Session Button */}
        {onLogout && (
          <button
            onClick={onLogout}
            title="Bloquear / Cerrar Sesión"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900/80 hover:bg-red-500/20 text-slate-400 hover:text-red-400 border border-slate-800 hover:border-red-500/30 transition text-xs font-medium cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        )}
      </div>
    </header>
  );
};
