import React, { useState, useEffect, useRef } from 'react';
import { Send, Bot, User, Phone, CheckCheck, Sparkles, MessageSquare, Shield, RefreshCw, Stethoscope } from 'lucide-react';
import { WhatsAppMessage, Patient, DoctorConfig } from '../types';

interface WhatsAppSimulatorProps {
  messages: WhatsAppMessage[];
  patients: Patient[];
  config: DoctorConfig;
  activePhone: string;
  setActivePhone: (phone: string) => void;
  onSendMessage: (phone: string, text: string, name?: string) => Promise<void>;
  onSendDoctorReply: (phone: string, text: string) => Promise<void>;
  draftText?: string;
  setDraftText?: (text: string) => void;
  initialMode?: 'patient' | 'doctor';
}

export const WhatsAppSimulator: React.FC<WhatsAppSimulatorProps> = ({
  messages,
  patients,
  config,
  activePhone,
  setActivePhone,
  onSendMessage,
  onSendDoctorReply,
  draftText = '',
  setDraftText,
  initialMode = 'patient'
}) => {
  const [inputText, setInputText] = useState(draftText);
  const [patientNameInput, setPatientNameInput] = useState('Nuevo Paciente');
  const [isDoctorMode, setIsDoctorMode] = useState(initialMode === 'doctor');
  const [isProcessing, setIsProcessing] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Group messages by phone
  const phoneList = Array.from(new Set(messages.map(m => m.patientPhone)));
  if (phoneList.length === 0 && !activePhone) {
    setActivePhone("+5491168124490");
  }

  const currentPhone = activePhone || phoneList[0] || "+5491168124490";
  const activeMessages = messages.filter(m => m.patientPhone === currentPhone);

  const activePatient = patients.find(p => p.phone === currentPhone) || {
    name: activeMessages.find(m => m.patientName)?.patientName || "Paciente WhatsApp",
    phone: currentPhone,
    insuranceProvider: "En consulta por IA"
  };

  const prevPhoneRef = useRef(currentPhone);

  useEffect(() => {
    if (draftText) {
      setInputText(draftText);
    }
  }, [draftText]);

  useEffect(() => {
    if (initialMode) {
      setIsDoctorMode(initialMode === 'doctor');
    }
  }, [initialMode]);

  // Reset input text when switching contacts
  useEffect(() => {
    if (prevPhoneRef.current !== currentPhone) {
      prevPhoneRef.current = currentPhone;
      setInputText('');
      if (setDraftText) setDraftText('');
    }
  }, [currentPhone, setDraftText]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || isProcessing) return;

    const textToSend = inputText;
    setInputText('');
    if (setDraftText) setDraftText('');
    setIsProcessing(true);

    try {
      if (isDoctorMode) {
        await onSendDoctorReply(currentPhone, textToSend);
      } else {
        await onSendMessage(currentPhone, textToSend, activePatient.name || patientNameInput);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Demo Scenarios for instant test click
  const demoScenarios = [
    { label: "1. Solicitar Turno", text: "Hola buenas tardes, quisiera pedir un turno para hoy o mañana por favor." },
    { label: "2. Seleccionar Horario (10:30 hs)", text: "Me viene bien el turno de las 10:30 hs." },
    { label: "3. Enviar Triaje / Síntomas", text: "Mi DNI es 35.892.110, mi obra social es OSDE y tengo dolor de garganta y fiebre 38° desde ayer." },
    { label: "4. Consultar Prepaga", text: "¿Trabajan con Swiss Medical o Galeno?" },
    { label: "5. Ubicación y Precio", text: "¿Dónde queda el consultorio y cuánto sale la consulta particular?" }
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 h-auto lg:h-[calc(100vh-140px)] min-h-[500px]">
      {/* Left Chat Contacts List */}
      <div className="lg:col-span-4 glass-panel rounded-3xl p-4 flex flex-col border border-slate-800 max-h-[220px] lg:max-h-none overflow-hidden">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">Conversaciones WhatsApp</h2>
          </div>
          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
            {phoneList.length} chats
          </span>
        </div>

        {/* List of active patient chats */}
        <div className="flex-1 overflow-y-auto space-y-2 mt-3 pr-1">
          {phoneList.map((phone) => {
            const phoneMsgs = messages.filter(m => m.patientPhone === phone);
            const lastMsg = phoneMsgs[phoneMsgs.length - 1];
            const patient = patients.find(p => p.phone === phone);
            const displayName = patient?.name || lastMsg?.patientName || "Paciente " + phone.slice(-4);
            const isActive = phone === currentPhone;

            return (
              <button
                key={phone}
                onClick={() => setActivePhone(phone)}
                className={`w-full p-3 rounded-2xl text-left transition-all duration-200 flex items-start justify-between gap-3 border ${
                  isActive
                    ? 'bg-slate-800/90 border-emerald-500/40 shadow-md shadow-emerald-500/5'
                    : 'bg-slate-900/40 border-slate-800/80 hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-emerald-400 shrink-0">
                    {displayName.charAt(0)}
                  </div>
                  <div className="overflow-hidden">
                    <h3 className="text-xs font-bold text-white truncate">{displayName}</h3>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {lastMsg?.text || "Sin mensajes"}
                    </p>
                  </div>
                </div>

                <div className="text-[10px] text-slate-500 shrink-0">
                  {lastMsg ? new Date(lastMsg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                </div>
              </button>
            );
          })}
        </div>

        {/* Quick Simulator Control Box (Desktop view) */}
        <div className="hidden lg:block pt-3 border-t border-slate-800 mt-2 space-y-2">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-teal-400" /> Atajos de Prueba Rápida
          </p>
          <div className="flex flex-col gap-1.5">
            {demoScenarios.map((sc, i) => (
              <button
                key={i}
                onClick={() => setInputText(sc.text)}
                className="text-left text-[11px] p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-teal-300 border border-slate-800 hover:border-teal-500/30 transition-all truncate"
              >
                {sc.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right Main Chat Window (WhatsApp Web Simulator UI) */}
      <div className="lg:col-span-8 glass-panel rounded-3xl flex flex-col border border-slate-800 overflow-hidden">
        {/* Chat Header */}
        <div className="bg-slate-900/90 border-b border-slate-800 p-3 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center font-bold text-white shadow-md shadow-emerald-500/20 shrink-0">
              {activePatient.name?.charAt(0) || "P"}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-extrabold text-white truncate">{activePatient.name}</h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                  {currentPhone}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 flex items-center gap-1 truncate mt-0.5">
                <Bot className="w-3.5 h-3.5 text-teal-400 shrink-0" /> Atendido por Secretaria IA WhatsApp (24/7)
              </p>
            </div>
          </div>

          {/* Mode Switch (Simular Paciente vs Contesta Doctor) */}
          <div className="grid grid-cols-2 sm:flex items-center gap-1.5 bg-slate-950 p-1.5 rounded-2xl border border-slate-800 text-xs font-semibold shrink-0 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setIsDoctorMode(false)}
              className={`px-3 py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 text-center ${
                !isDoctorMode
                  ? 'bg-emerald-500 text-slate-950 font-bold shadow-md shadow-emerald-500/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Simular Paciente</span>
            </button>
            <button
              type="button"
              onClick={() => setIsDoctorMode(true)}
              className={`px-3 py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 text-center ${
                isDoctorMode
                  ? 'bg-teal-500 text-slate-950 font-bold shadow-md shadow-teal-500/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Stethoscope className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Contesta Doctor</span>
            </button>
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#0b141a]/95 min-h-[380px] lg:min-h-0">
          {activeMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
              <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                isDoctorMode ? 'bg-teal-500/10 text-teal-400' : 'bg-emerald-500/10 text-emerald-400'
              }`}>
                {isDoctorMode ? <Shield className="w-6 h-6" /> : <MessageSquare className="w-6 h-6" />}
              </div>
              <p className="text-xs font-semibold text-slate-300">
                {isDoctorMode
                  ? `Canal Directo de WhatsApp con ${activePatient.name}`
                  : "Inicia la simulación escribiendo un mensaje como paciente."}
              </p>
              <p className="text-[11px] text-slate-500 max-w-sm">
                {isDoctorMode
                  ? "Escribí indicaciones médicas, recordatorios de laboratorio o mensajes de control directamente al paciente."
                  : 'Ejemplo: "Hola, quisiera agendar un turno para hoy"'}
              </p>
            </div>
          ) : (
            activeMessages.map((msg) => {
              const isPatient = msg.sender === 'patient';
              const isAssistant = msg.sender === 'assistant';
              const isDoctor = msg.sender === 'doctor';

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isPatient ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`max-w-[85%] sm:max-w-[75%] p-3.5 rounded-2xl text-xs leading-relaxed shadow-md ${
                      isPatient
                        ? 'bg-[#202c33] text-slate-100 rounded-tl-none border border-slate-700/60'
                        : isAssistant
                        ? 'bg-[#005c4b] text-emerald-50 rounded-tr-none border border-emerald-600/40'
                        : 'bg-teal-700 text-white rounded-tr-none border border-teal-500'
                    }`}
                  >
                    {/* Header inside bubble */}
                    <div className="flex items-center gap-1.5 font-bold mb-1 opacity-90 text-[10px]">
                      {isPatient && (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <User className="w-3 h-3" /> Paciente
                        </span>
                      )}
                      {isAssistant && (
                        <span className="text-teal-200 flex items-center gap-1">
                          <Bot className="w-3.5 h-3.5 text-teal-300" /> Secretaria IA ({config.doctorName})
                        </span>
                      )}
                      {isDoctor && (
                        <span className="text-amber-200 flex items-center gap-1">
                          <Shield className="w-3.5 h-3.5 text-amber-300" /> Respuesta Directa del Médico
                        </span>
                      )}
                    </div>

                    {/* Body text with preserve whitespace */}
                    <div className="whitespace-pre-wrap">{msg.text}</div>

                    {/* Timestamp */}
                    <div className="flex items-center justify-end gap-1 mt-1 text-[9px] opacity-75">
                      <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      {!isPatient && <CheckCheck className="w-3 h-3 text-teal-300" />}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {isProcessing && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-900/90 text-teal-400 border border-teal-500/30 text-xs font-semibold w-max animate-pulse">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Secretaria IA procesando agenda y triaje...</span>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Mobile Horizontal Quick Scenario Chips */}
        <div className="lg:hidden p-2 bg-slate-950/80 border-t border-slate-800 overflow-x-auto flex items-center gap-2 scrollbar-none">
          {demoScenarios.map((sc, i) => (
            <button
              key={i}
              onClick={() => setInputText(sc.text)}
              className="text-[10px] font-bold px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-teal-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {sc.label}
            </button>
          ))}
        </div>

        {/* Active Mode Bar right above chat input */}
        <div className="px-3.5 py-1.5 bg-slate-950/90 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-slate-400 shrink-0">Escribiendo como:</span>
            <span className={`font-bold flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] sm:text-xs truncate ${
              isDoctorMode
                ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
            }`}>
              {isDoctorMode ? (
                <>
                  <Stethoscope className="w-3 h-3 shrink-0" /> Doctor (Intervención directa)
                </>
              ) : (
                <>
                  <User className="w-3 h-3 shrink-0" /> Paciente (La IA responderá)
                </>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsDoctorMode(!isDoctorMode)}
            className="text-[10px] text-teal-400 hover:text-teal-300 font-semibold underline underline-offset-2 ml-2 shrink-0"
          >
            Cambiar a {isDoctorMode ? 'Paciente' : 'Doctor'}
          </button>
        </div>

        {/* Input Bar */}
        <form onSubmit={handleSend} className="p-3 bg-slate-900 border-t border-slate-800 flex items-center gap-3">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            disabled={isProcessing}
            placeholder={
              isDoctorMode
                ? "Enviar mensaje directo como Médico..."
                : "Escribir mensaje como Paciente..."
            }
            className="flex-1 glass-input px-4 py-3 rounded-2xl text-xs focus:outline-none"
          />

          <button
            type="submit"
            disabled={isProcessing || !inputText.trim()}
            className={`p-3 rounded-2xl font-bold text-slate-950 transition-all flex items-center justify-center shrink-0 ${
              isDoctorMode
                ? 'bg-teal-400 hover:bg-teal-300'
                : 'bg-emerald-400 hover:bg-emerald-300'
            } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
