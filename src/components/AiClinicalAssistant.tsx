import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Mic,
  MicOff,
  FileText,
  Bot,
  RefreshCw,
  Send,
  CheckCircle2,
  Copy,
  AlertCircle,
  ShieldAlert,
  Volume2,
  X,
  Info,
  Save,
  Lock
} from 'lucide-react';
import {
  Patient,
  DoctorConfig,
  Appointment,
  ClinicalRecord,
  AuthUser,
  SystemCapabilities
} from '../types';
import { SoapSynthesisResult } from '../utils/clinicalParser';
import { formatDisplayDate, getTodayDateStr } from '../utils/dateTime';
import { apiFetch } from '../utils/api';
import type { ToastType } from './ToastContainer';

interface AiSoapApiResponse extends SoapSynthesisResult {
  source: 'gemini' | 'openai' | 'local';
  disclaimer: string;
}

interface AiClinicalAssistantProps {
  patients: Patient[];
  appointments: Appointment[];
  config: DoctorConfig;
  authUser?: AuthUser | null;
  systemInfo?: SystemCapabilities | null;
  onSendWhatsApp: (phone: string, text?: string, mode?: 'patient' | 'doctor') => void;
  onCreateRecord: (
    record: Omit<ClinicalRecord, 'id' | 'clinicId' | 'folioNumber' | 'contentHash' | 'createdAt'>
  ) => Promise<boolean>;
  onOpenPatientRecord: (patientId: string) => void;
  onNotify?: (type: ToastType, message: string) => void;
}

export const AiClinicalAssistant: React.FC<AiClinicalAssistantProps> = ({
  patients,
  appointments,
  config,
  authUser,
  systemInfo,
  onSendWhatsApp,
  onCreateRecord,
  onOpenPatientRecord,
  onNotify
}) => {
  const [dictationText, setDictationText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isSavingRecord, setIsSavingRecord] = useState(false);
  const [savedToHistory, setSavedToHistory] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [isSecureContext, setIsSecureContext] = useState(true);
  const [showMicTips, setShowMicTips] = useState(false);

  const recognitionRef = useRef<any>(null);
  const shouldListenRef = useRef(false);
  const baseTextRef = useRef('');
  const sessionFinalRef = useRef('');

  const [soapOutput, setSoapOutput] = useState<AiSoapApiResponse | null>(null);
  const [selectedPatientId, setSelectedPatientId] = useState(patients[0]?.id || '');
  const [copied, setCopied] = useState(false);

  const isDoctorOrAdmin = authUser?.role !== 'secretary';

  useEffect(() => {
    if (patients.length === 0) {
      setSelectedPatientId('');
      return;
    }
    if (!selectedPatientId || !patients.some(p => p.id === selectedPatientId)) {
      setSelectedPatientId(patients[0].id);
    }
  }, [patients, selectedPatientId]);

  const selectedPatient = patients.find(p => p.id === selectedPatientId) || patients[0];

  const patientAppointments = appointments.filter(a => a.patientId === selectedPatient?.id && a.status !== 'cancelled');
  const patientAppt =
    patientAppointments.find(a => a.status === 'confirmed') ||
    patientAppointments.find(a => a.status === 'pending_triage') ||
    patientAppointments[patientAppointments.length - 1];

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      setIsSecureContext(window.isSecureContext || isLocalhost);
    }
  }, []);

  useEffect(() => {
    return () => {
      shouldListenRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const stopListening = () => {
    shouldListenRef.current = false;
    setIsListening(false);
    setInterimText('');

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {
        console.warn('Error deteniendo reconocimiento de voz:', e);
      }
    }
  };

  const handleToggleListening = async () => {
    setMicError(null);

    if (isListening) {
      stopListening();
      return;
    }

    const SpeechRecognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionClass) {
      setMicError('Tu navegador no soporta reconocimiento de voz directo. Podés usar el micrófono del teclado de tu celular o escribir directamente.');
      return;
    }

    const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!window.isSecureContext && !isLocalhost) {
      setMicError('Seguridad móvil: Chrome y Safari exigen conexión segura (HTTPS) para habilitar el micrófono.');
      return;
    }

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach(track => track.stop());
      } catch (err: any) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setMicError("El navegador bloqueó el micrófono: habilitá el permiso en el candado de la barra de direcciones y recargá la página.");
          return;
        }
        if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          setMicError('No se detectó ningún micrófono físico disponible en el dispositivo.');
          return;
        }
      }
    }

    try {
      const recognition = new SpeechRecognitionClass();
      recognitionRef.current = recognition;
      shouldListenRef.current = true;

      recognition.lang = navigator.language?.startsWith('es') ? navigator.language : 'es-AR';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      baseTextRef.current = dictationText;
      sessionFinalRef.current = '';

      recognition.onstart = () => {
        setIsListening(true);
        setMicError(null);
        setInterimText('');
      };

      recognition.onresult = (event: any) => {
        let currentInterim = '';
        let newFinals = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          const transcriptPiece = item[0]?.transcript || '';
          if (item.isFinal) {
            newFinals += (newFinals ? ' ' : '') + transcriptPiece.trim();
          } else {
            currentInterim += transcriptPiece;
          }
        }

        if (newFinals) {
          sessionFinalRef.current = sessionFinalRef.current
            ? `${sessionFinalRef.current} ${newFinals}`
            : newFinals;
        }

        setInterimText(currentInterim);
        const base = baseTextRef.current.trim();
        const fullFinal = [base, sessionFinalRef.current].filter(Boolean).join(' ');
        setDictationText(fullFinal);
      };

      recognition.onerror = (event: any) => {
        if (event.error === 'no-speech') return;

        let userMsg = `Error de dictado (${event.error}).`;
        if (event.error === 'not-allowed') {
          userMsg = "El navegador bloqueó el micrófono. Verificá los permisos de audio o usá el micrófono del teclado móvil.";
        } else if (event.error === 'audio-capture') {
          userMsg = 'No se detectó entrada de audio o el micrófono está ocupado por otra aplicación.';
        } else if (event.error === 'network') {
          userMsg = 'Error de red: el reconocimiento de voz requiere conexión a internet.';
        } else if (event.error === 'service-not-allowed') {
          userMsg = 'El servicio de voz no está disponible en este navegador.';
        }

        setMicError(userMsg);
        stopListening();
      };

      recognition.onend = () => {
        if (shouldListenRef.current) {
          baseTextRef.current = [baseTextRef.current.trim(), sessionFinalRef.current].filter(Boolean).join(' ');
          sessionFinalRef.current = '';
          try {
            recognition.start();
          } catch {
            stopListening();
          }
        } else {
          stopListening();
        }
      };

      recognition.start();
    } catch {
      setMicError('No se pudo iniciar el dictado por voz. Probá con el micrófono del teclado de tu dispositivo.');
      stopListening();
    }
  };

  const handleSynthesize = async () => {
    if (!dictationText.trim() || !isDoctorOrAdmin) return;
    setIsSynthesizing(true);
    setSavedToHistory(false);

    try {
      const res = await apiFetch('/api/ai/synthesize-soap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dictation: dictationText.trim(),
          patientId: selectedPatient?.id
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify?.('error', data?.error || 'No se pudo sintetizar la ficha SOAP.');
        return;
      }

      setSoapOutput(data as AiSoapApiResponse);
    } catch {
      onNotify?.('error', 'Error de red al conectar con el Asistente IA del servidor.');
    } finally {
      setIsSynthesizing(false);
    }
  };

  const handleSaveSoapToRecord = async () => {
    if (!soapOutput || !selectedPatient || !isDoctorOrAdmin) return;
    setIsSavingRecord(true);
    try {
      const codeMatch = soapOutput.icd10.match(/^([A-Z]\d{2}(?:\.\d)?)/);
      const ok = await onCreateRecord({
        patientId: selectedPatient.id,
        appointmentId: patientAppt?.id,
        date: getTodayDateStr(),
        diagnosis: soapOutput.assessment,
        diagnosisCode: codeMatch ? codeMatch[1] : undefined,
        subjective: soapOutput.subjective,
        objective: soapOutput.objective,
        assessment: soapOutput.assessment,
        plan: soapOutput.plan,
        prescriptions: [],
        labOrders: []
      });
      if (ok) {
        setSavedToHistory(true);
      }
    } finally {
      setIsSavingRecord(false);
    }
  };

  const copySoapToClipboard = () => {
    if (!soapOutput) return;
    const text = `ESTRUCTURA SOAP:\nSubjetivo: ${soapOutput.subjective}\nObjetivo: ${soapOutput.objective}\nEvaluación: ${soapOutput.assessment}\nPlan: ${soapOutput.plan}\nCIE-10: ${soapOutput.icd10}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleGenerateFollowUpMsg = () => {
    if (!selectedPatient) return;
    const docTitle = config.doctorName.startsWith('Dr') ? config.doctorName : `Dr. ${config.doctorName}`;
    const msg = `Hola ${selectedPatient.name}! 👋 Te habla la Secretaría del ${docTitle}. Te escribimos para realizar un seguimiento de tu evolución médica${patientAppt ? ` respecto a tu consulta del ${formatDisplayDate(patientAppt.date)}` : ''}. ¿Cómo te venís sintiendo? Si necesitás agendar un control podés responder este mensaje.`;
    onSendWhatsApp(selectedPatient.phone, msg, 'doctor');
  };

  const providerBadge = systemInfo?.aiProvider === 'gemini'
    ? 'Motor Gemini AI'
    : systemInfo?.aiProvider === 'openai'
    ? 'Motor OpenAI'
    : 'Motor Clínico Local';

  return (
    <div className="space-y-6">
      <div className="glass-panel p-6 rounded-3xl border border-teal-500/30 bg-gradient-to-r from-teal-950/40 via-slate-900 to-slate-900 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 flex items-center justify-center text-slate-950 shadow-lg shadow-teal-500/20">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-extrabold text-white">Asistente Clínico Inteligente Pro</h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/30">
                {providerBadge}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Estructurador SOAP en servidor con extracción de signos vitales, control de alergias y guardado directo en Historia Clínica.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Seleccionar paciente activo"
            value={selectedPatientId}
            onChange={(e) => {
              setSelectedPatientId(e.target.value);
              setSoapOutput(null);
              setSavedToHistory(false);
            }}
            className="glass-input px-3 py-2 rounded-xl text-xs font-semibold focus:outline-none"
          >
            {patients.map(p => (
              <option key={p.id} value={p.id}>{p.name} ({p.insuranceProvider})</option>
            ))}
          </select>
        </div>
      </div>

      {!isDoctorOrAdmin && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-3">
          <Lock className="w-5 h-5 text-amber-400 shrink-0" />
          <span>
            Estás navegando con perfil <strong>Secretaría</strong>. La síntesis SOAP asistida y el guardado de evoluciones clínicas están restringidos a usuarios con rol Médico. Podés usar el Briefing y enviar mensajes de seguimiento por WhatsApp.
          </span>
        </div>
      )}

      {!isSecureContext && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-amber-300">Conexión HTTP no segura detectada</p>
            <p className="text-slate-300 leading-relaxed">
              En móviles, Chrome y Safari requieren <strong>HTTPS</strong> o <strong>localhost</strong> para activar el micrófono web. Podés ejecutar <code className="bg-slate-950 px-1.5 py-0.5 rounded text-amber-300">npm run dev:https</code> o usar el dictado nativo del teclado.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Mic className="w-4 h-4 text-teal-400" /> Dictado o Notas Rápidas de Consulta
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowMicTips(!showMicTips)}
                className="text-[11px] text-slate-400 hover:text-teal-300 flex items-center gap-1 transition-colors"
              >
                <Info className="w-3.5 h-3.5" /> Guía móvil
              </button>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-500/10 text-teal-300">
                Voz a Formato SOAP
              </span>
            </div>
          </div>

          {showMicTips && (
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-teal-500/30 text-xs text-slate-300 space-y-2 relative">
              <button
                type="button"
                aria-label="Cerrar guía móvil"
                onClick={() => setShowMicTips(false)}
                className="absolute top-3 right-3 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <h4 className="font-bold text-teal-300 flex items-center gap-1.5 text-xs">
                <Volume2 className="w-3.5 h-3.5 text-teal-400" /> ¿Cómo usar el dictado en tu celular?
              </h4>
              <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-300">
                <li><strong>Botón Dictar:</strong> Aceptá el permiso de micrófono cuando el navegador lo solicite.</li>
                <li><strong>Teclado nativo:</strong> Tocá el cuadro de texto y usá el ícono 🎙️ del teclado (Gboard / iOS).</li>
              </ul>
            </div>
          )}

          {micError && (
            <div role="alert" className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span className="leading-snug">{micError}</span>
              </div>
              <button
                type="button"
                aria-label="Cerrar aviso de micrófono"
                onClick={() => setMicError(null)}
                className="text-rose-400 hover:text-white shrink-0 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Ingresá notas clínicas o dictado de la consulta:
            </label>
            <div className="relative">
              <textarea
                rows={4}
                value={dictationText}
                disabled={!isDoctorOrAdmin}
                onChange={(e) => {
                  const val = e.target.value;
                  setDictationText(val);
                  baseTextRef.current = val;
                  sessionFinalRef.current = '';
                }}
                placeholder="Ej: Paciente consulta por cefalea de 48 hs. TA en consultorio 140/90. Auscultación limpia. Ajusto Enalapril 20mg y solicito mapa de presión 24h."
                className={`glass-input w-full p-3 rounded-2xl text-xs focus:outline-none transition-all disabled:opacity-60 ${
                  isListening ? 'border-teal-400/60 ring-2 ring-teal-500/20 bg-teal-950/20' : ''
                }`}
              />

              {isListening && (
                <div className="absolute bottom-3 right-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/80 border border-teal-500/40 text-[10px] text-teal-300 backdrop-blur-md animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                  <span>Escuchando...</span>
                </div>
              )}
            </div>

            {isListening && interimText && (
              <div className="p-2.5 rounded-xl bg-teal-950/30 border border-teal-500/20 text-teal-200 text-xs italic flex items-center gap-2">
                <Volume2 className="w-3.5 h-3.5 text-teal-400 shrink-0 animate-bounce" />
                <span>&quot;{interimText}&quot;</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!isDoctorOrAdmin}
                onClick={handleToggleListening}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border disabled:opacity-50 ${
                  isListening
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 shadow-lg shadow-rose-500/10 animate-pulse'
                    : 'bg-slate-900 text-teal-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                {isListening ? (
                  <>
                    <MicOff className="w-4 h-4 text-rose-400" />
                    <span>Detener Grabación</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4 text-teal-400" />
                    <span>Dictar por Micrófono</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!isDoctorOrAdmin}
                onClick={() => {
                  const sample = 'Paciente consulta por cefalea pulsátil holocraneana de 48 hs. TA en consultorio 140/90. Auscultación sin soplos. Ajusto Enalapril a 20mg diarios y solicito mapa de presión 24h.';
                  setDictationText(sample);
                  baseTextRef.current = sample;
                }}
                className="text-xs text-teal-400 hover:underline font-semibold disabled:opacity-50"
              >
                Cargar ejemplo
              </button>
            </div>

            <button
              type="button"
              onClick={handleSynthesize}
              disabled={!isDoctorOrAdmin || isSynthesizing || !dictationText.trim()}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-bold text-xs shadow-md shadow-teal-500/20 hover:from-teal-400 hover:to-emerald-400 transition-all disabled:opacity-50"
            >
              {isSynthesizing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Procesando en IA...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> Sintetizar Ficha SOAP
                </>
              )}
            </button>
          </div>

          {soapOutput && (
            <div className="mt-4 p-4 rounded-2xl bg-slate-900 border border-teal-500/30 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2 gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-teal-300 flex items-center gap-1.5">
                    <FileText className="w-4 h-4" /> Estructura Médica SOAP
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                    {soapOutput.source}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={copySoapToClipboard}
                    className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-white"
                  >
                    {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copiado' : 'Copiar'}
                  </button>
                  {selectedPatient && isDoctorOrAdmin && (
                    <button
                      type="button"
                      disabled={isSavingRecord || savedToHistory}
                      onClick={handleSaveSoapToRecord}
                      className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 font-bold text-[11px] disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savedToHistory ? 'Guardado en HC' : isSavingRecord ? 'Guardando...' : 'Guardar en Historia Clínica'}
                    </button>
                  )}
                </div>
              </div>

              {soapOutput.allergyWarnings.length > 0 && (
                <div role="alert" className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 space-y-1">
                  {soapOutput.allergyWarnings.map((warn, i) => (
                    <p key={i} className="font-bold flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{warn}</span>
                    </p>
                  ))}
                </div>
              )}

              {soapOutput.extractedVitals.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap">
                  {soapOutput.extractedVitals.map((v, i) => (
                    <span key={i} className="px-2 py-0.5 rounded-lg bg-teal-500/15 text-teal-300 border border-teal-500/30 text-[11px] font-bold">
                      {v}
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <p><strong className="text-teal-400">S (Subjetivo):</strong> {soapOutput.subjective}</p>
                <p><strong className="text-teal-400">O (Objetivo):</strong> {soapOutput.objective}</p>
                <p><strong className="text-teal-400">A (Evaluación):</strong> {soapOutput.assessment}</p>
                <p className="whitespace-pre-line"><strong className="text-teal-400">P (Plan):</strong> {soapOutput.plan}</p>
                <div className="pt-1 flex items-center justify-between flex-wrap gap-2">
                  <span className="inline-block px-2.5 py-1 rounded bg-slate-800 font-bold text-amber-300 text-[11px]">
                    Sugerencia CIE-10: {soapOutput.icd10}
                  </span>
                  {savedToHistory && selectedPatient && (
                    <button
                      type="button"
                      onClick={() => onOpenPatientRecord(selectedPatient.id)}
                      className="text-teal-400 hover:underline font-bold text-[11px]"
                    >
                      Ver en Historia Clínica →
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[10px] text-slate-400 border-t border-slate-800 pt-2 italic">
                {soapOutput.disclaimer}
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Bot className="w-4 h-4 text-emerald-400" /> Briefing Pre-Consulta
            </h3>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400">
              Ficha Express
            </span>
          </div>

          {selectedPatient && (
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-1.5">
                <h4 className="font-extrabold text-white text-sm">{selectedPatient.name}</h4>
                <p className="text-slate-400">Obra Social: <strong className="text-slate-200">{selectedPatient.insuranceProvider}</strong></p>
                <p className="text-slate-400">Alergias: <span className="text-rose-300 font-semibold">{selectedPatient.allergies || 'Ninguna conocida'}</span></p>
                <p className="text-slate-400">Antecedentes: <span className="text-slate-300">{selectedPatient.medicalHistory || 'Sin registros'}</span></p>
              </div>

              <div className="p-4 rounded-2xl bg-teal-950/20 border border-teal-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-teal-300 uppercase text-[10px] tracking-wider block">
                    Resumen de Triaje por WhatsApp
                  </span>
                  {patientAppt && (
                    <span className="text-[10px] text-slate-400 font-semibold">
                      Turno {formatDisplayDate(patientAppt.date)} • {patientAppt.time} hs
                    </span>
                  )}
                </div>
                <p className="text-slate-200 leading-relaxed font-medium">
                  {patientAppt?.triageSummary?.symptoms || 'Sin triaje de WhatsApp registrado para este paciente.'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                <span className="font-bold text-slate-300 text-xs block">
                  Generador de Seguimiento por WhatsApp
                </span>
                <p className="text-[11px] text-slate-400">
                  Envía un mensaje personalizado a este paciente para control de evolución o retiro de estudios.
                </p>
                <button
                  type="button"
                  onClick={handleGenerateFollowUpMsg}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-emerald-950/80 hover:bg-emerald-900/80 text-emerald-400 border border-emerald-500/30 font-bold transition-all"
                >
                  <Send className="w-3.5 h-3.5" /> Enviar Mensaje de Control por WhatsApp
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
