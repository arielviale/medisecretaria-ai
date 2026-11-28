import React from 'react';
import { Users, Calendar, CheckCircle2, TrendingUp, DollarSign, Bot, ShieldCheck } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis } from 'recharts';
import { Appointment, Patient, DoctorConfig, StatsSummary } from '../types';

interface AnalyticsViewProps {
  appointments: Appointment[];
  patients: Patient[];
  config: DoctorConfig;
  stats: StatsSummary | null;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  appointments,
  patients,
  config,
  stats
}) => {
  const totalAttended = stats?.totalAttended ?? appointments.filter(a => a.status === 'attended').length;
  const totalConfirmed = stats?.totalConfirmed ?? appointments.filter(a => a.status === 'confirmed').length;
  const totalCancelled = stats?.totalCancelled ?? appointments.filter(a => a.status === 'cancelled').length;
  const totalNoShow = stats?.totalNoShow ?? appointments.filter(a => a.status === 'no_show').length;
  const totalPendingTriage = stats?.totalPendingTriage ?? appointments.filter(a => a.status === 'pending_triage').length;
  const triagesCompleted = stats?.triagesCompleted ?? appointments.filter(
    a => a.triageSummary && a.triageSummary.symptoms !== 'Pendiente de triaje en conversación'
  ).length;
  const newPatientsLast30d = stats?.newPatientsLast30d ?? patients.length;
  const attendanceRate = stats?.attendanceRate ?? 0;
  const particularRevenue = stats?.particularRevenue ?? 0;
  const insuredVisitsCount = stats?.insuredVisitsCount ?? 0;
  const insuranceData = stats?.insuranceData ?? [];

  // Cálculo transparente: ~5 minutos administrativos ahorrados por cada triaje + coordinación automática
  const estimatedMinutesSaved = triagesCompleted * 5;
  const savedLabel = estimatedMinutesSaved >= 60
    ? `${(estimatedMinutesSaved / 60).toFixed(1)} hrs`
    : `${estimatedMinutesSaved} min`;

  const COLORS = ['#14b8a6', '#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6'];

  const apptStatusData = [
    { name: 'Atendidos', cant: totalAttended },
    { name: 'Confirmados', cant: totalConfirmed },
    { name: 'Triaje Pend.', cant: totalPendingTriage },
    { name: 'Ausentes', cant: totalNoShow },
    { name: 'Cancelados', cant: totalCancelled }
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards Grid (100% basado en datos reales del sistema) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel p-5 rounded-3xl border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Total Pacientes</span>
            <Users className="w-5 h-5 text-teal-400" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-2xl font-extrabold text-white">{patients.length}</h3>
            <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-0.5">
              <TrendingUp className="w-3.5 h-3.5" /> +{newPatientsLast30d} últimos 30d
            </span>
          </div>
        </div>

        <div className="glass-panel p-5 rounded-3xl border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Turnos Atendidos</span>
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-2xl font-extrabold text-white">{totalAttended}</h3>
            <span className="text-[11px] font-bold text-teal-300">
              {attendanceRate}% asistencia efectiva
            </span>
          </div>
        </div>

        <div className="glass-panel p-5 rounded-3xl border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Ingresos Particulares</span>
            <DollarSign className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-2xl font-extrabold text-emerald-400">
              ${particularRevenue.toLocaleString('es-AR')}
            </h3>
            <span className="text-[10px] text-slate-400 font-semibold">
              +{insuredVisitsCount} c/ cobertura • Base ${config.consultationFee.toLocaleString('es-AR')}
            </span>
          </div>
        </div>

        <div className="glass-panel p-5 rounded-3xl border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Triajes IA Completados</span>
            <Bot className="w-5 h-5 text-amber-400" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-2xl font-extrabold text-amber-400">{triagesCompleted}</h3>
            <span className="text-[10px] text-slate-400 font-semibold">
              ~{savedLabel} administrativas ahorradas
            </span>
          </div>
        </div>
      </div>

      {/* Visual Graphs Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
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
                  {insuranceData.map((_, index) => (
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
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                <span>{entry.name}: <strong>{entry.value}</strong></span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-teal-400" /> Estado Operativo de Turnos
          </h3>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={apptStatusData}>
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                />
                <Bar dataKey="cant" fill="#14b8a6" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-300 leading-relaxed">
            📊 <strong>Resumen real de agenda:</strong> {appointments.length} turnos registrados en total ({totalConfirmed} confirmados, {totalAttended} atendidos, {totalNoShow} ausentes y {totalCancelled} cancelados).
          </div>
        </div>
      </div>
    </div>
  );
};
