import React, { useState } from 'react';
import { Calendar as CalendarIcon, Clock, User, Phone, CheckCircle2, XCircle, AlertCircle, Plus, Sparkles, MessageSquare, ChevronLeft, ChevronRight, FileText, ChevronDown } from 'lucide-react';
import { Appointment, Patient, AppointmentStatus } from '../types';

interface AgendaViewProps {
  appointments: Appointment[];
  patients: Patient[];
  acceptedInsurances?: string[];
  onUpdateStatus: (id: string, status: AppointmentStatus) => void;
  onOpenPatientRecord: (patientId: string) => void;
  onOpenWhatsApp: (phone: string) => void;
  onCreateAppointment: (appt: Partial<Appointment>) => void;
}

export const AgendaView: React.FC<AgendaViewProps> = ({
  appointments,
  patients,
  acceptedInsurances,
  onUpdateStatus,
  onOpenPatientRecord,
  onOpenWhatsApp,
  onCreateAppointment
}) => {
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [showModal, setShowModal] = useState<boolean>(false);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [showCalendarPopover, setShowCalendarPopover] = useState<boolean>(false);
  const [calendarMonthDate, setCalendarMonthDate] = useState<Date>(new Date());

  // Form states for manual booking
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientPhone, setNewPatientPhone] = useState('');
  const [newInsurance, setNewInsurance] = useState('Particular');
  const [newTime, setNewTime] = useState('11:00');
  const [newReason, setNewReason] = useState('Consulta general');

  // Dates set that have active (confirmed or attended) turnos
  const turnosMap: Record<string, number> = {};
  appointments.forEach(a => {
    if (a.status !== 'cancelled') {
      turnosMap[a.date] = (turnosMap[a.date] || 0) + 1;
    }
  });

  const filteredAppointments = appointments.filter(a => {
    const matchDate = a.date === selectedDate;
    const matchStatus = filterStatus === 'all' ? true : a.status === filterStatus;
    return matchDate && matchStatus;
  });

  const getStatusBadge = (status: AppointmentStatus) => {
    switch (status) {
      case 'attended':
        return <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"><CheckCircle2 className="w-3.5 h-3.5" /> Atendido</span>;
      case 'confirmed':
        return <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-teal-500/20 text-teal-300 border border-teal-500/30"><Clock className="w-3.5 h-3.5" /> Confirmado</span>;
      case 'cancelled':
        return <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/30"><XCircle className="w-3.5 h-3.5" /> Cancelado</span>;
      case 'pending_triage':
        return <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/30"><AlertCircle className="w-3.5 h-3.5" /> Triaje Pendiente</span>;
      default:
        return null;
    }
  };

  const getUrgencyBadge = (urgency?: 'baja' | 'media' | 'alta') => {
    if (!urgency) return null;
    if (urgency === 'alta') {
      return <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40">SÍNTOMAS SEVEROS</span>;
    }
    if (urgency === 'media') {
      return <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">SÍNTOMAS MODERADOS</span>;
    }
    return <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-teal-500/20 text-teal-300 border border-teal-500/40">CONSULTA HABITUAL</span>;
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPatientName || !newPatientPhone) return;

    onCreateAppointment({
      patientName: newPatientName,
      patientPhone: newPatientPhone,
      insuranceProvider: newInsurance,
      date: selectedDate,
      time: newTime,
      status: 'confirmed',
      reasonForVisit: newReason,
      triageSummary: {
        symptoms: newReason,
        duration: "Cargado en consultorio",
        urgencyLevel: "baja"
      }
    });

    setShowModal(false);
    setNewPatientName('');
    setNewPatientPhone('');
    setNewReason('Consulta general');
  };

  const changeDate = (days: number) => {
    const current = new Date(selectedDate + 'T00:00:00');
    current.setDate(current.getDate() + days);
    const newStr = current.toISOString().split('T')[0];
    setSelectedDate(newStr);
    setCalendarMonthDate(new Date(current));
  };

  // Calendar Grid Calculation
  const viewYear = calendarMonthDate.getFullYear();
  const viewMonth = calendarMonthDate.getMonth();
  const firstDayIndex = new Date(viewYear, viewMonth, 1).getDay();
  const adjustedFirstDay = (firstDayIndex === 0 ? 6 : firstDayIndex - 1);
  const totalDaysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const prevMonthDaysCount = new Date(viewYear, viewMonth, 0).getDate();

  const calendarGrid = [];
  for (let i = adjustedFirstDay - 1; i >= 0; i--) {
    const dayNum = prevMonthDaysCount - i;
    const prevDate = new Date(viewYear, viewMonth - 1, dayNum);
    const dateStr = prevDate.toISOString().split('T')[0];
    calendarGrid.push({ dayNum, dateStr, isCurrentMonth: false });
  }

  for (let d = 1; d <= totalDaysInMonth; d++) {
    const monthStr = String(viewMonth + 1).padStart(2, '0');
    const dayStr = String(d).padStart(2, '0');
    const dateStr = `${viewYear}-${monthStr}-${dayStr}`;
    calendarGrid.push({ dayNum: d, dateStr, isCurrentMonth: true });
  }

  const remainingCells = (calendarGrid.length % 7 === 0) ? 0 : (7 - (calendarGrid.length % 7));
  for (let d = 1; d <= remainingCells; d++) {
    const nextDate = new Date(viewYear, viewMonth + 1, d);
    const dateStr = nextDate.toISOString().split('T')[0];
    calendarGrid.push({ dayNum: d, dateStr, isCurrentMonth: false });
  }

  const todayStr = new Date().toISOString().split('T')[0];

  const formatDisplayDate = (dStr: string) => {
    const [y, m, d] = dStr.split('-');
    return `${d}/${m}/${y}`;
  };

  return (
    <div className="space-y-6">
      {/* Top Bar Controls */}
      <div className="glass-panel p-4 rounded-2xl flex flex-col md:flex-row items-center justify-between gap-4 relative z-30">
        {/* Date Navigator */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => changeDate(-1)}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          
          {/* Custom Interactive Calendar Button & Popover */}
          <div className="relative">
            <button
              onClick={() => setShowCalendarPopover(!showCalendarPopover)}
              className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-teal-500/40 text-sm font-bold text-white transition-all cursor-pointer shadow-sm"
            >
              <CalendarIcon className="w-4 h-4 text-teal-400" />
              <span>{formatDisplayDate(selectedDate)}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 ml-1" />
            </button>

            {/* Custom Dark Calendar Popover */}
            {showCalendarPopover && (
              <>
                <div
                  className="fixed inset-0 z-40 bg-transparent"
                  onClick={() => setShowCalendarPopover(false)}
                />
                <div className="absolute left-0 top-12 z-[100] p-4 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl backdrop-blur-md w-72 text-xs animate-in fade-in zoom-in-95 duration-150">
                {/* Month & Year Header */}
                <div className="flex items-center justify-between mb-3 border-b border-slate-800 pb-2">
                  <button
                    onClick={() => setCalendarMonthDate(new Date(viewYear, viewMonth - 1, 1))}
                    className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="font-extrabold text-white capitalize text-sm">
                    {calendarMonthDate.toLocaleString('es-AR', { month: 'long', year: 'numeric' })}
                  </span>
                  <button
                    onClick={() => setCalendarMonthDate(new Date(viewYear, viewMonth + 1, 1))}
                    className="p-1 rounded-lg hover:bg-slate-800 text-slate-300 transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Weekday Names */}
                <div className="grid grid-cols-7 text-center font-bold text-[10px] text-slate-400 mb-2">
                  <span>LU</span><span>MA</span><span>MI</span><span>JU</span><span>VI</span><span>SA</span><span>DO</span>
                </div>

                {/* Calendar Days Grid */}
                <div className="grid grid-cols-7 gap-1 text-center font-semibold">
                  {calendarGrid.map((item, idx) => {
                    const isSelected = item.dateStr === selectedDate;
                    const isToday = item.dateStr === todayStr;
                    const turnosCount = turnosMap[item.dateStr] || 0;

                    return (
                      <button
                        key={idx}
                        disabled={!item.isCurrentMonth}
                        onClick={() => {
                          setSelectedDate(item.dateStr);
                          setShowCalendarPopover(false);
                        }}
                        className={`h-9 flex flex-col items-center justify-center rounded-xl relative transition-all ${
                          !item.isCurrentMonth
                            ? 'text-slate-600 opacity-40 cursor-default'
                            : isSelected
                            ? 'bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-extrabold shadow-md shadow-teal-500/30'
                            : isToday
                            ? 'bg-slate-800 text-teal-300 border border-teal-500/50 font-bold'
                            : 'hover:bg-slate-800/80 text-slate-200'
                        }`}
                      >
                        <span className="text-xs">{item.dayNum}</span>

                        {/* Indicator Dot for Days with Active Turnos */}
                        {turnosCount > 0 && item.isCurrentMonth && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full absolute bottom-1 ${
                              isSelected
                                ? 'bg-slate-950'
                                : 'bg-emerald-400 shadow-sm shadow-emerald-400/90 animate-pulse'
                            }`}
                            title={`${turnosCount} turno(s) agendado(s)`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Legend & Quick Today Button */}
                <div className="mt-3 pt-2 border-t border-slate-800 flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block shadow-sm shadow-emerald-400" />
                    <span>Días con turnos</span>
                  </div>
                  <button
                    onClick={() => {
                      const today = new Date().toISOString().split('T')[0];
                      setSelectedDate(today);
                      setCalendarMonthDate(new Date());
                      setShowCalendarPopover(false);
                    }}
                    className="text-teal-400 font-bold hover:underline"
                  >
                    Hoy
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

          <button
            onClick={() => changeDate(1)}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <button
            onClick={() => {
              const today = new Date().toISOString().split('T')[0];
              setSelectedDate(today);
              setCalendarMonthDate(new Date());
            }}
            className="px-3 py-2 text-xs font-semibold rounded-xl bg-teal-500/10 text-teal-300 border border-teal-500/20 hover:bg-teal-500/20 transition-all"
          >
            Hoy
          </button>
        </div>

        {/* Filters and Add Button */}
        <div className="flex items-center gap-3 w-full md:w-auto">
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="glass-input px-3 py-2 rounded-xl text-xs font-medium focus:outline-none"
          >
            <option value="all">Todos los estados</option>
            <option value="confirmed">Confirmados</option>
            <option value="attended">Atendidos</option>
            <option value="cancelled">Cancelados</option>
          </select>

          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-slate-950 font-bold text-xs shadow-lg shadow-teal-500/20 transition-all ml-auto md:ml-0"
          >
            <Plus className="w-4 h-4 stroke-[3]" /> Agendar Turno Manual
          </button>
        </div>
      </div>

      {/* Appointments List */}
      {filteredAppointments.length === 0 ? (
        <div className="glass-panel p-12 rounded-3xl text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto text-slate-500">
            <CalendarIcon className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-200">No hay turnos registrados para esta fecha</h3>
            <p className="text-xs text-slate-400 mt-1">
              La Secretaria IA de WhatsApp agendará automáticamente los turnos que soliciten los pacientes.
            </p>
          </div>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-teal-400 hover:bg-slate-800 transition-colors"
          >
            <Plus className="w-4 h-4" /> Crear turno manual
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredAppointments.map((appt) => {
            const isAttended = appt.status === 'attended';
            const isCancelled = appt.status === 'cancelled';

            return (
              <div
                key={appt.id}
                className={`glass-panel p-5 rounded-2xl border transition-all duration-200 ${
                  isAttended
                    ? 'border-emerald-500/30 bg-emerald-950/10'
                    : isCancelled
                    ? 'border-rose-500/20 opacity-60 bg-slate-900/40'
                    : 'border-slate-800 hover:border-teal-500/40'
                }`}
              >
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  {/* Left info: Time & Patient */}
                  <div className="flex items-start gap-4">
                    <div className="flex flex-col items-center justify-center p-3 rounded-2xl bg-slate-900 border border-slate-800 min-w-[70px]">
                      <Clock className="w-4 h-4 text-teal-400 mb-1" />
                      <span className="text-base font-extrabold text-white">{appt.time}</span>
                      <span className="text-[10px] font-semibold text-slate-400">hs</span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-white flex items-center gap-2">
                          <User className="w-4 h-4 text-slate-400" /> {appt.patientName}
                        </h3>
                        {getStatusBadge(appt.status)}
                      </div>

                      <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                        <span className="flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-teal-500" /> {appt.patientPhone}
                        </span>
                        <span>•</span>
                        <span className="font-semibold text-slate-300">
                          {appt.insuranceProvider || "Particular"}
                        </span>
                        {appt.patientDni && (
                          <>
                            <span>•</span>
                            <span>DNI: {appt.patientDni}</span>
                          </>
                        )}
                      </div>

                      <p className="text-xs text-slate-300 mt-2 font-medium">
                        <strong>Motivo:</strong> {appt.reasonForVisit}
                      </p>
                    </div>
                  </div>

                  {/* Right actions */}
                  <div className="flex items-center gap-2 self-end md:self-center flex-wrap">
                    {appt.status !== 'attended' && appt.status !== 'cancelled' && (
                      <button
                        onClick={() => onUpdateStatus(appt.id, 'attended')}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-xs font-bold transition-all"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Marcar Atendido
                      </button>
                    )}

                    <button
                      onClick={() => onOpenPatientRecord(appt.patientId)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-teal-300 border border-slate-700 text-xs font-semibold transition-all"
                    >
                      <FileText className="w-4 h-4 text-teal-400" /> Historia Clínica
                    </button>

                    <button
                      onClick={() => onOpenWhatsApp(appt.patientPhone)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-400 border border-emerald-500/30 text-xs font-semibold transition-all"
                    >
                      <MessageSquare className="w-4 h-4 text-emerald-400" /> Chat WhatsApp
                    </button>

                    {!isCancelled && !isAttended && (
                      <button
                        onClick={() => onUpdateStatus(appt.id, 'cancelled')}
                        className="p-2 rounded-xl bg-slate-900 hover:bg-rose-950/40 text-slate-400 hover:text-rose-400 border border-slate-800 transition-colors"
                        title="Cancelar turno"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* AI Pre-consultation Triage Box */}
                {appt.triageSummary && (
                  <div className="mt-4 p-3.5 rounded-xl bg-slate-900/90 border border-teal-500/20 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs">
                    <div className="flex items-start gap-2.5">
                      <div className="p-1.5 rounded-lg bg-teal-500/10 text-teal-400 shrink-0 mt-0.5">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="font-bold text-teal-300 uppercase tracking-wide text-[10px]">
                            Triaje Pre-consulta IA WhatsApp
                          </span>
                          {getUrgencyBadge(appt.triageSummary.urgencyLevel)}
                        </div>
                        <p className="text-slate-200 font-medium leading-relaxed">
                          "{appt.triageSummary.symptoms}"
                        </p>
                        {appt.triageSummary.duration && (
                          <span className="text-[11px] text-slate-400 font-normal">
                            Evolución: {appt.triageSummary.duration}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Agendar Turno Manual */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel p-6 rounded-3xl max-w-md w-full border border-slate-700 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Plus className="w-5 h-5 text-teal-400" /> Agendar Turno Manual
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Nombre Completo Paciente</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Juan Pérez"
                  value={newPatientName}
                  onChange={(e) => setNewPatientName(e.target.value)}
                  className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Teléfono WhatsApp</label>
                  <input
                    type="text"
                    required
                    placeholder="+54911..."
                    value={newPatientPhone}
                    onChange={(e) => setNewPatientPhone(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Obra Social / Prepaga</label>
                  <select
                    value={newInsurance}
                    onChange={(e) => setNewInsurance(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                  >
                    {(acceptedInsurances && acceptedInsurances.length > 0 
                      ? acceptedInsurances 
                      : ['Particular', 'OSDE', 'Swiss Medical', 'Galeno', 'Medifé', 'Omint', 'OSER']
                    ).map((ins) => (
                      <option key={ins} value={ins}>{ins}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Fecha</label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Hora</label>
                  <input
                    type="time"
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Motivo de Consulta</label>
                <textarea
                  rows={2}
                  placeholder="Ej. Chequeo de presión, receta, tos..."
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-slate-300 hover:bg-slate-800 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-bold hover:from-teal-400 hover:to-emerald-400 shadow-md shadow-teal-500/20"
                >
                  Confirmar Turno
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
