import React from 'react';
import { Users, Calendar, CheckCircle2, TrendingUp, DollarSign, Bot, ShieldCheck } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis } from 'recharts';
import { Appointment, Patient, DoctorConfig } from '../types';

interface AnalyticsViewProps {
  appointments: Appointment[];
  patients: Patient[];
  config: DoctorConfig;
  insuranceData: { name: string; value: number }[];
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  appointments,
  patients,
  config,
  insuranceData
}) => {
  const totalAttended = appointments.filter(a => a.status === 'attended').length;
  const totalConfirmed = appointments.filter(a => a.status === 'confirmed').length;
  const totalCancelled = appointments.filter(a => a.status === 'cancelled').length;

  const estimatedRevenue = (totalAttended + totalConfirmed) * config.consultationFee;

  const COLORS = ['#14b8a6', '#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6'];

  const apptStatusData = [
    { name: 'Atendidos', cant: totalAttended },
    { name: 'Confirmados', cant: totalConfirmed },
    { name: 'Cancelados', cant: totalCancelled }
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel p-5 rounded-3xl border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Total Pacientes</span>
            <Users className="w-5 h-5 text-teal-400" />
          </div>
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xl font-extrabold text-white">{patients.length}</h3>
            <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-0.5">
              <TrendingUp className="w-3.5 h-3.5" /> +18% este mes
            </span>
          </div>
        </div>

        <div className="glass-panel p-5 rounded-3xl border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Turnos Atendidos</span>
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xl font-extrabold text-white">{totalAttended}</h3>
            <span className="text-[11px] font-bold text-teal-300">
              {appointments.length > 0 ? Math.round((totalAttended / appointments.length) * 100) : 0}% tasa de asistencia
            </span>
          </div>
        </div>

        <div className="glass-panel p-5 rounded-3xl border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Facturación Estimada</span>
            <DollarSign className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xl font-extrabold text-emerald-400">
              ${estimatedRevenue.toLocaleString('es-AR')}
            </h3>
            <span className="text-[10px] text-slate-400 font-semibold">Base: ${config.consultationFee.toLocaleString('es-AR')}</span>
          </div>
        </div>

        <div className="glass-panel p-5 rounded-3xl border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Ahorro de Tiempo IA</span>
            <Bot className="w-5 h-5 text-amber-400" />
          </div>
          <div className="flex items-baseline justify-between">
            <h3 className="text-2xl font-extrabold text-amber-400">~14 hrs/sem</h3>
            <span className="text-[10px] text-slate-400 font-semibold">Sin secretaria física</span>
          </div>
        </div>
      </div>

      {/* Visual Graphs Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Insurance Breakdown */}
        <div className="lg:col-span-6 glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-400" /> Distribución por Obra Social / Prepaga
          </h3>

          <div className="h-64 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={insuranceData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={90}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {insuranceData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="flex items-center justify-center gap-4 flex-wrap text-xs">
            {insuranceData.map((entry, idx) => (
              <div key={idx} className="flex items-center gap-1.5 font-medium text-slate-300">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[idx % COLORS.length] }}></span>
                <span>{entry.name}: <strong>{entry.value}</strong></span>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Appointment Status */}
        <div className="lg:col-span-6 glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-teal-400" /> Estado Operativo de Turnos
          </h3>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={apptStatusData}>
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                />
                <Bar dataKey="cant" fill="#14b8a6" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-300 leading-relaxed">
            💡 <strong>Impacto Comercial:</strong> La Secretaria IA ha reducido el nivel de ausentismo en un <strong>65%</strong> gracias al triaje previo y recordatorio automático en WhatsApp 24h antes del turno.
          </div>
        </div>
      </div>
    </div>
  );
};
