import React, { useState, useEffect, useRef } from 'react';
import { Send, Bot, User, CheckCheck, Sparkles, MessageSquare, Shield, RefreshCw, Stethoscope, Plus, X, AlertTriangle } from 'lucide-react';
import { WhatsAppMessage, Patient, DoctorConfig } from '../types';
import { normalizePhone, phonesMatch } from '../utils/dateTime';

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

function renderWhatsAppFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const tokens = line.split(/(\*[^*]+\*|_[^_]+_)/g);
    return (
      <React.Fragment key={lineIdx}>
        {tokens.map((token, idx) => {
          if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
            return <strong key={idx} className="font-bold text-white">{token.slice(1, -1)}</strong>;
          }
          if (token.startsWith('_') && token.endsWith('_') && token.length > 2) {
            return <em key={idx} className="italic">{token.slice(1, -1)}</em>;
          }
          return <React.Fragment key={idx}>{token}</React.Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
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
  const [isDoctorMode, setIsDoctorMode] = useState(initialMode === 'doctor');
  const [isProcessing, setIsProcessing] = useState(false);

  // Nuevo chat de prueba
  const [showNewChatForm, setShowNewChatForm] = useState(false);
  const [newChatName, setNewChatName] = useState('Nuevo Paciente');
  const [newChatPhone, setNewChatPhone] = useState('');
  const [customChats, setCustomChats] = useState<Array<{ phone: string; name: string }>>([]);

  const chatEndRef = useRef<HTMLDivElement>(null);

  // Agrupar teléfonos únicos preservando chats recién creados
  const phoneMap = new Map<string, string>();
  for (const m of messages) {
    if (!Array.from(phoneMap.keys()).some(k => phonesMatch(k, m.patientPhone))) {
      phoneMap.set(m.patientPhone, m.patientName || `Paciente ${m.patientPhone.slice(-4)}`);
    }
  }
  for (const c of customChats) {
    if (!Array.from(phoneMap.keys()).some(k => phonesMatch(k, c.phone))) {
      phoneMap.set(c.phone, c.name);
    }
  }

  const phoneList = Array.from(phoneMap.keys());
  const currentPhone = activePhone || phoneList[0] || '+5491168124490';
  const activeMessages = messages.filter(m => phonesMatch(m.patientPhone, currentPhone));

  const matchedPatient = patients.find(p => phonesMatch(p.phone, currentPhone));
  const customChatMeta = customChats.find(c => phonesMatch(c.phone, currentPhone));
  const activePatientName =
    matchedPatient?.name ||
    customChatMeta?.name ||
    activeMessages.find(m => m.patientName)?.patientName ||
    'Paciente WhatsApp';

  useEffect(() => {
    if (draftText) {
      setInputText(draftText);
    }
  }, [draftText]);

  useEffect(() => {
    setIsDoctorMode(initialMode === 'doctor');
  }, [initialMode]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length]);

  const handleSelectContact = (phone: string) => {
    if (!phonesMatch(phone, currentPhone)) {
      setInputText('');
      if (setDraftText) setDraftText('');
    }
    setActivePhone(phone);
  };

  const handleCreateCustomChat = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizePhone(newChatPhone);
    if (!normalized || normalized.length < 8) return;
    setCustomChats(prev => [
      ...prev.filter(c => !phonesMatch(c.phone, normalized)),
      { phone: normalized, name: newChatName.trim() || 'Paciente WhatsApp' }
    ]);
    setActivePhone(normalized);
    setIsDoctorMode(false);
    setInputText('');
    if (setDraftText) setDraftText('');
    setNewChatPhone('');
    setNewChatName('Nuevo Paciente');
    setShowNewChatForm(false);
  };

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
        await onSendMessage(currentPhone, textToSend, activePatientName);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Detectar primer horario ofrecido en la conversación actual para el atajo #2
  const lastAssistantMsg = [...activeMessages].reverse().find(m => m.sender === 'assistant');
  const suggestedSlotMatch = lastAssistantMsg?.text.match(/•\s*\*?(\d{2}:\d{2})\s*hs/);
  const dynamicSlot = suggestedSlotMatch ? suggestedSlotMatch[1] : '14:00';

  const demoScenarios = [
    { label: '1. Solicitar Turno', text: 'Hola buenas tardes, quisiera pedir un turno para hoy o mañana por favor.' },
    { label: `2. Seleccionar Horario (${dynamicSlot} hs)`, text: `Me viene bien el turno de las ${dynamicSlot} hs.` },
    { label: '3. Enviar Triaje / Síntomas', text: 'Mi DNI es 35.892.110, mi obra social es OSDE y tengo dolor de garganta y fiebre 38° desde ayer.' },
    { label: '4. Consultar Prepaga', text: '¿Trabajan con Swiss Medical o Galeno?' },
    { label: '5. Ubicación y Precio', text: '¿Dónde queda el consultorio y cuánto sale la consulta particular?' }
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 h-auto lg:h-[calc(100vh-140px)] min-h-[500px]">
      {/* Left Chat Contacts List */}
      <div className="lg:col-span-4 glass-panel rounded-3xl p-4 flex flex-col border border-slate-800 max-h-[280px] lg:max-h-none overflow-hidden">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-emerald-400 shrink-0" />
            <h2 className="text-sm font-bold text-white">Conversaciones</h2>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
              {phoneList.length}
            </span>
            <button
              type="button"
              onClick={() => setShowNewChatForm(!showNewChatForm)}
              aria-label="Iniciar nuevo chat de prueba"
              title="Iniciar nuevo chat de prueba"
              className="p-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-teal-400 border border-slate-700 transition-colors"
            >
              {showNewChatForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {showNewChatForm && (
          <form onSubmit={handleCreateCustomChat} className="mt-3 p-3 rounded-2xl bg-slate-900/90 border border-teal-500/30 space-y-2 text-xs">
            <p className="font-bold text-teal-300 text-[11px]">Simular nuevo paciente por WhatsApp</p>
            <input
              type="text"
              required
              placeholder="Nombre del paciente"
              value={newChatName}
              onChange={(e) => setNewChatName(e.target.value)}
              className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
            />
            <input
              type="text"
              required
              placeholder="Teléfono (ej. +5493435001122)"
              value={newChatPhone}
              onChange={(e) => setNewChatPhone(e.target.value)}
              className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
            />
            <button
              type="submit"
              className="w-full py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-[11px]"
            >
              Abrir Chat de Prueba
            </button>
          </form>
        )}

        <div className="flex-1 overflow-y-auto space-y-2 mt-3 pr-1">
          {phoneList.map((phone) => {
            const phoneMsgs = messages.filter(m => phonesMatch(m.patientPhone, phone));
            const lastMsg = phoneMsgs[phoneMsgs.length - 1];
            const patient = patients.find(p => phonesMatch(p.phone, phone));
            const displayName = patient?.name || phoneMap.get(phone) || lastMsg?.patientName || `Paciente ${phone.slice(-4)}`;
            const isActive = phonesMatch(phone, currentPhone);

            return (
              <button
                type="button"
                key={phone}
                onClick={() => handleSelectContact(phone)}
                className={`w-full p-3 rounded-2xl text-left transition-all duration-200 flex items-start justify-between gap-3 border ${
                  isActive
                    ? 'bg-slate-800/90 border-emerald-500/40 shadow-md shadow-emerald-500/5'
                    : 'bg-slate-900/40 border-slate-800/80 hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-emerald-400 shrink-0">
                    {displayName.charAt(0)}
                  </div>
                  <div className="overflow-hidden">
                    <h3 className="text-xs font-bold text-white truncate">{displayName}</h3>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {lastMsg?.text || 'Nuevo chat listo para simular'}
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

        <div className="hidden lg:block pt-3 border-t border-slate-800 mt-2 space-y-2">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-teal-400" /> Atajos de Prueba Rápida
          </p>
          <div className="flex flex-col gap-1.5">
            {demoScenarios.map((sc, i) => (
              <button
                type="button"
                key={i}
                onClick={() => {
                  setIsDoctorMode(false);
                  setInputText(sc.text);
                }}
                className="text-left text-[11px] p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-teal-300 border border-slate-800 hover:border-teal-500/30 transition-all truncate"
              >
                {sc.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right Main Chat Window */}
      <div className="lg:col-span-8 glass-panel rounded-3xl flex flex-col border border-slate-800 overflow-hidden">
        <div className="bg-slate-900/90 border-b border-slate-800 p-3 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center font-bold text-white shadow-md shadow-emerald-500/20 shrink-0">
              {activePatientName.charAt(0) || 'P'}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-extrabold text-white truncate">{activePatientName}</h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                  {currentPhone}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 flex items-center gap-1 truncate mt-0.5">
                <Bot className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                {config.whatsappBotActive
                  ? 'Atendido por Secretaria IA WhatsApp (24/7)'
                  : 'Bot IA en pausa — Solo mensajes manuales'}
              </p>
            </div>
          </div>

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

        {!config.whatsappBotActive && (
          <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 text-amber-200 text-[11px] flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>La Secretaria Automática IA está pausada en Configuración. Los mensajes de pacientes se registran sin respuesta automática.</span>
          </div>
        )}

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
                  ? `Canal Directo de WhatsApp con ${activePatientName}`
                  : 'Inicia la simulación escribiendo un mensaje como paciente.'}
              </p>
              <p className="text-[11px] text-slate-500 max-w-sm">
                {isDoctorMode
                  ? 'Escribí indicaciones médicas, recordatorios de laboratorio o mensajes de control directamente al paciente.'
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

                    <div className="whitespace-pre-wrap">{renderWhatsAppFormattedText(msg.text)}</div>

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

        <div className="lg:hidden p-2 bg-slate-950/80 border-t border-slate-800 overflow-x-auto flex items-center gap-2">
          {demoScenarios.map((sc, i) => (
            <button
              type="button"
              key={i}
              onClick={() => {
                setIsDoctorMode(false);
                setInputText(sc.text);
              }}
              className="text-[10px] font-bold px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-teal-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {sc.label}
            </button>
          ))}
        </div>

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

        <form onSubmit={handleSend} className="p-3 bg-slate-900 border-t border-slate-800 flex items-center gap-3">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            disabled={isProcessing}
            placeholder={
              isDoctorMode
                ? 'Enviar mensaje directo como Médico...'
                : 'Escribir mensaje como Paciente...'
            }
            className="flex-1 glass-input px-4 py-3 rounded-2xl text-xs focus:outline-none"
          />

          <button
            type="submit"
            aria-label="Enviar mensaje"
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
