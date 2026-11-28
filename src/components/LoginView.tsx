import React, { useState } from 'react';
import { Lock, Mail, ShieldCheck, KeyRound, Sparkles, CheckCircle2, UserCheck, Stethoscope, Users } from 'lucide-react';
import type { AuthUser, SystemCapabilities } from '../types';
import { setStoredToken } from '../utils/api';

interface LoginViewProps {
  onLoginSuccess: (user: AuthUser, system?: SystemCapabilities) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const [email, setEmail] = useState<string>('dr.gonzalez@medisecretaria.ai');
  const [password, setPassword] = useState<string>('MediPro2026!');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Credenciales inválidas. Verificá tu correo y contraseña.');
        return;
      }

      if (data.token) setStoredToken(data.token);
      onLoginSuccess(data.user, data.system);
    } catch {
      setError('No se pudo conectar con el servidor de autenticación. Verificá que el backend esté activo.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemoAccess = async (demoRole: 'doctor' | 'secretary') => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ demoMode: true, demoRole })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'No se pudo iniciar la sesión demo en el servidor.');
        return;
      }
      if (data.token) setStoredToken(data.token);
      onLoginSuccess(data.user, data.system);
    } catch {
      setError('El servidor backend no responde. Iniciá la aplicación con "npm run dev".');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex flex-col justify-between p-4 sm:p-6 relative overflow-hidden font-sans">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-72 h-72 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-6xl mx-auto flex items-center justify-between py-2 z-10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-teal-500 to-emerald-400 p-0.5 shadow-lg shadow-teal-500/20">
            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center text-teal-400">
              <Stethoscope className="w-5 h-5" />
            </div>
          </div>
          <div>
            <h1 className="text-base font-bold text-white tracking-wide flex items-center gap-2">
              MediSecretaria <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-teal-500/10 text-teal-400 border border-teal-500/20">AI Commercial Pro</span>
            </h1>
            <p className="text-xs text-slate-400">Sistema Inteligente de Gestión Médica &amp; WhatsApp</p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-slate-400 bg-slate-900/80 backdrop-blur px-3 py-1.5 rounded-full border border-slate-800">
          <ShieldCheck className="w-4 h-4 text-teal-400" />
          <span>Sesión Protegida JWT + RBAC</span>
        </div>
      </div>

      <div className="w-full max-w-md mx-auto my-auto z-10">
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl relative group">
          <div className="absolute top-0 left-6 right-6 h-[2px] bg-gradient-to-r from-transparent via-teal-500 to-transparent opacity-50" />

          <div className="text-center space-y-2 mb-6">
            <div className="w-12 h-12 rounded-2xl bg-teal-500/10 border border-teal-500/20 text-teal-400 flex items-center justify-center mx-auto mb-3 shadow-inner">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-white">Portal de Acceso Médico</h2>
            <p className="text-xs text-slate-400">
              Ingresa tus credenciales profesionales para acceder al panel clínico y de pacientes.
            </p>
          </div>

          {error && (
            <div role="alert" className="mb-4 p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-300 text-center font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-teal-400" />
                Correo Electrónico Profesional
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ejemplo@medisecretaria.ai"
                required
                className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-teal-500/60 focus:ring-1 focus:ring-teal-500/60 transition"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-teal-400" />
                  Contraseña
                </label>
                <span className="text-[11px] text-slate-500">Verificada con Scrypt</span>
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-teal-500/60 focus:ring-1 focus:ring-teal-500/60 transition"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-400 hover:to-teal-500 text-slate-950 font-bold rounded-xl shadow-lg shadow-teal-500/20 transition transform active:scale-[0.99] flex items-center justify-center gap-2 text-sm disabled:opacity-60"
            >
              {loading ? (
                <span>Validando Credenciales...</span>
              ) : (
                <>
                  <UserCheck className="w-4 h-4" />
                  <span>Iniciar Sesión Médica</span>
                </>
              )}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-800/80 space-y-2 text-center">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleQuickDemoAccess('doctor')}
              className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-teal-300 font-semibold rounded-xl border border-teal-500/30 transition flex items-center justify-center gap-2 text-xs group disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4 text-teal-400 group-hover:rotate-12 transition transform" />
              <span>⚡ Acceso Demo Médico (Rol Doctor)</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => handleQuickDemoAccess('secretary')}
              className="w-full py-2 px-4 bg-slate-900 hover:bg-slate-800 text-slate-300 font-semibold rounded-xl border border-slate-700 transition flex items-center justify-center gap-2 text-xs disabled:opacity-60"
            >
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span>Acceso Demo Secretaría (Rol RBAC limitado)</span>
            </button>
          </div>
        </div>
      </div>

      <div className="w-full max-w-4xl mx-auto py-4 z-10">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center sm:text-left">
          <div className="bg-slate-900/50 border border-slate-800/60 rounded-xl p-2.5 flex items-center gap-3 backdrop-blur-sm">
            <div className="w-8 h-8 rounded-lg bg-teal-500/10 text-teal-400 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-200">Auth JWT + Scrypt</p>
              <p className="text-[11px] text-slate-400">Cookies HttpOnly y control por sesión</p>
            </div>
          </div>

          <div className="bg-slate-900/50 border border-slate-800/60 rounded-xl p-2.5 flex items-center gap-3 backdrop-blur-sm">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-200">RBAC y Auditoría</p>
              <p className="text-[11px] text-slate-400">Trazabilidad clínica Ley 25.326</p>
            </div>
          </div>

          <div className="bg-slate-900/50 border border-slate-800/60 rounded-xl p-2.5 flex items-center gap-3 backdrop-blur-sm">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-200">Cloud API &amp; IA Real</p>
              <p className="text-[11px] text-slate-400">Listo para Gemini, OpenAI y Meta WA</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
