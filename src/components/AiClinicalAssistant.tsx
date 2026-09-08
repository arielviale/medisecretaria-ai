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
  AlertTriangle, 
  ShieldAlert, 
  Volume2, 
  X,
  Info
} from 'lucide-react';
import { Patient, DoctorConfig, Appointment } from '../types';

interface AiClinicalAssistantProps {
  patients: Patient[];
  appointments: Appointment[];
  config: DoctorConfig;
  onSendWhatsApp: (phone: string, text?: string, mode?: 'patient' | 'doctor') => void;
}

export const AiClinicalAssistant: React.FC<AiClinicalAssistantProps> = ({
  patients,
  appointments,
  config,
  onSendWhatsApp
}) => {
  const [dictationText, setDictationText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [isSecureContext, setIsSecureContext] = useState(true);
  const [showMicTips, setShowMicTips] = useState(false);

  const recognitionRef = useRef<any>(null);
  const shouldListenRef = useRef(false);
  const baseTextRef = useRef('');
  const audioStreamRef = useRef<MediaStream | null>(null);

  const [soapOutput, setSoapOutput] = useState<{
    subjective: string;
    objective: string;
    assessment: string;
    plan: string;
    icd10: string;
  } | null>(null);

  const [selectedPatientId, setSelectedPatientId] = useState(patients[0]?.id || '');
  const [copied, setCopied] = useState(false);

  const selectedPatient = patients.find(p => p.id === selectedPatientId) || patients[0];
  const patientAppt = appointments.find(a => a.patientId === selectedPatient?.id);

  // Check if browser context is secure (HTTPS or localhost)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      const secure = window.isSecureContext || isLocalhost;
      setIsSecureContext(secure);
    }
  }, []);

  // Cleanup speech recognition and media streams on unmount
  useEffect(() => {
    return () => {
      shouldListenRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (e) {
          // ignore
        }
      }
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach(track => track.stop());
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
        console.warn("Error deteniendo reconocimiento de voz:", e);
      }
    }

    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach(track => track.stop());
      audioStreamRef.current = null;
    }
  };

  const handleToggleListening = async () => {
    setMicError(null);

    // If already listening, stop
    if (isListening) {
      stopListening();
      return;
    }

    // 1. Check browser SpeechRecognition support
    const SpeechRecognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionClass) {
      setMicError("Tu navegador móvil no soporta la API de reconocimiento de voz directo. Podés usar el micrófono integrado en el teclado de tu celular o escribir directamente.");
      return;
    }

    // 2. Warn if not in secure context (mobile Chrome/Safari require HTTPS)
    const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!window.isSecureContext && !isLocalhost) {
      setMicError("Seguridad móvil: Los navegadores de celulares (Chrome y Safari) exigen conexión segura (HTTPS) para habilitar el micrófono. En red local HTTP, el navegador del celular bloquea el acceso.");
      return;
    }

    // 3. Request microphone hardware permission explicitly
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioStreamRef.current = stream;
      } catch (err: any) {
        console.warn("Error solicitando permisos de micrófono con getUserMedia:", err);
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setMicError("Chrome bloqueó el micrófono: Tocá el ícono de ajustes/candado al lado de la dirección web (arriba) > Permisos > Micrófono > Seleccioná 'Permitir' y recargá la página.");
          return;
        } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          setMicError("No se detectó ningún micrófono físico disponible en el dispositivo.");
          return;
        }
        // If other error, we still attempt SpeechRecognition directly
      }
    }

    // 4. Initialize and start SpeechRecognition
    try {
      const recognition = new SpeechRecognitionClass();
      recognitionRef.current = recognition;
      shouldListenRef.current = true;

      // Mobile devices work best with es-419 or es-AR or navigator.language
      recognition.lang = navigator.language?.startsWith('es') ? navigator.language : 'es-AR';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      baseTextRef.current = dictationText;
      let sessionFinalTranscript = '';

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
          sessionFinalTranscript = sessionFinalTranscript 
            ? `${sessionFinalTranscript} ${newFinals}` 
            : newFinals;
        }

        setInterimText(currentInterim);

        // Update main text
        const base = baseTextRef.current.trim();
        const fullFinal = [base, sessionFinalTranscript].filter(Boolean).join(' ');
        setDictationText(fullFinal);
      };

      recognition.onerror = (event: any) => {
        console.warn("Speech recognition event error:", event.error);
        
        // Non-fatal errors in continuous mode
        if (event.error === 'no-speech') {
          // Keep listening or restart if user still wants to
          return;
        }

        let userMsg = `Error de dictado (${event.error}).`;
        if (event.error === 'not-allowed') {
          userMsg = "Chrome bloqueó el micrófono para este sitio. Tocá el ícono de opciones/candado al lado de la barra de direcciones arriba > 'Permisos' > 'Micrófono' > cambiar a 'Permitir', o tocá en el texto y usá el micrófono del teclado.";
        } else if (event.error === 'audio-capture') {
          userMsg = "No se detectó entrada de audio o el micrófono está ocupado por otra app.";
        } else if (event.error === 'network') {
          userMsg = "Error de red: El reconocimiento de voz requiere conexión a internet.";
        } else if (event.error === 'service-not-allowed') {
          userMsg = "El servicio de voz no está disponible en este navegador móvil.";
        }

        setMicError(userMsg);
        stopListening();
      };

      recognition.onend = () => {
        // If user didn't hit stop, mobile browsers might end prematurely after silence
        if (shouldListenRef.current) {
          try {
            recognition.start();
          } catch (restartErr) {
            console.warn("No se pudo reiniciar reconocimiento continuo:", restartErr);
            stopListening();
          }
        } else {
          stopListening();
        }
      };

      recognition.start();
    } catch (e: any) {
      console.error("Error al iniciar dictado:", e);
      setMicError("No se pudo iniciar el dictado por voz. Verificá los permisos del navegador o probá con el micrófono del teclado de tu celular.");
      stopListening();
    }
  };

  const handleSynthesize = () => {
    if (!dictationText.trim()) return;

    setIsSynthesizing(true);
    setTimeout(() => {
      setSoapOutput({
        subjective: `Paciente ${selectedPatient?.name || ''} refiere ${dictationText.substring(0, 80)}. Refiere antecedente de ${selectedPatient?.medicalHistory || 'consulta previa'}.`,
        objective: "Examen físico en normotermia. Auscultación respiratoria limpia sin estertores. TA 125/80 mmHg.",
        assessment: "Cuadro de infección de vías aéreas superiores / Síndrome febril agudo.",
        plan: "1. Tratamiento sintomático con Paracetamol 500mg c/8hs.\n2. Reposo por 48 hs.\n3. Pauta de alarma si persiste fiebre > 38.5°C.",
        icd10: "J06.9 (Infección aguda de las vías respiratorias superiores)"
      });
      setIsSynthesizing(false);
    }, 1000);
  };

  const copySoapToClipboard = () => {
    if (!soapOutput) return;
    const text = `ESTRUCTURA SOAP IA:\nSubjetivo: ${soapOutput.subjective}\nObjetivo: ${soapOutput.objective}\nEvaluación: ${soapOutput.assessment}\nPlan: ${soapOutput.plan}\nCIE-10: ${soapOutput.icd10}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleGenerateFollowUpMsg = () => {
    if (!selectedPatient) return;
    const docTitle = config.doctorName.startsWith('Dr') ? config.doctorName : `Dr. ${config.doctorName}`;
    const msg = `Hola ${selectedPatient.name}! 👋 Te habla la Secretaria del ${docTitle}. Te escribimos para recordarte que tenías pendiente realizar el control de análisis de laboratorio. ¿Cómo te venís sintiendo? Si querés podés responder este mensaje para agendar un turno de revisión.`;
    onSendWhatsApp(selectedPatient.phone, msg, 'doctor');
  };

  return (
    <div className="space-y-6">
      {/* Banner Superior IA */}
      <div className="glass-panel p-6 rounded-3xl border border-teal-500/30 bg-gradient-to-r from-teal-950/40 via-slate-900 to-slate-900 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 flex items-center justify-center text-slate-950 shadow-lg shadow-teal-500/20">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-white">Asistente Clínico Inteligente Pro</h2>
            <p className="text-xs text-slate-400">
              Sintetizador de dictado a formato SOAP, resumen pre-consulta de 30 segundos y recordatorios personalizados.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            className="glass-input px-3 py-2 rounded-xl text-xs font-semibold focus:outline-none"
          >
            {patients.map(p => (
              <option key={p.id} value={p.id}>{p.name} ({p.insuranceProvider})</option>
            ))}
          </select>
        </div>
      </div>

      {/* Alerta si el dispositivo accede sin HTTPS en red local */}
      {!isSecureContext && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-amber-300">Conexión HTTP no segura detectada en el celular</p>
            <p className="text-slate-300 leading-relaxed">
              Por políticas de seguridad de Google Chrome y Apple Safari en teléfonos móviles, el micrófono solo se activa en sitios con <strong>HTTPS</strong> o <strong>localhost</strong>. 
              Si estás probando desde tu celular con la IP local (ej. <code className="bg-slate-950 px-1.5 py-0.5 rounded text-amber-300">http://192.168.x.x:5173</code>), el navegador bloquea el micrófono.
            </p>
            <div className="pt-1 flex flex-wrap gap-2 text-[11px]">
              <span className="bg-amber-500/20 text-amber-300 px-2.5 py-1 rounded-lg font-semibold">
                Solución 1: Correr <code className="text-white">npm run dev:https</code> para ingresar por https://
              </span>
              <span className="bg-slate-800 text-slate-200 px-2.5 py-1 rounded-lg font-semibold">
                Solución 2: Usar el micrófono 🎙️ del teclado nativo de tu celular
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Dictation to SOAP Synthesizer */}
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
                title="Ayuda para celulares"
              >
                <Info className="w-3.5 h-3.5" /> Guía móvil
              </button>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-500/10 text-teal-300">
                Voz a Formato SOAP
              </span>
            </div>
          </div>

          {/* Guía desplegable de uso en celular */}
          {showMicTips && (
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-teal-500/30 text-xs text-slate-300 space-y-2 relative">
              <button 
                onClick={() => setShowMicTips(false)}
                className="absolute top-3 right-3 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <h4 className="font-bold text-teal-300 flex items-center gap-1.5 text-xs">
                <Volume2 className="w-3.5 h-3.5 text-teal-400" /> ¿Cómo usar el dictado en tu celular?
              </h4>
              <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-300">
                <li>
                  <strong>Opción A (Botón Dictar):</strong> Presioná el botón &quot;Dictar por Micrófono&quot;. Si el navegador te pide permiso, aceptá <em>&quot;Permitir micrófono&quot;</em>.
                </li>
                <li>
                  <strong>Opción B (Teclado nativo - 100% infalible):</strong> Tocá dentro de la caja de texto y presioná el <strong>ícono de micrófono 🎙️ en el teclado de tu celular</strong> (Gboard / iOS). Funciona siempre, sin importar permisos de red.
                </li>
                <li>
                  <strong>Nota de red local:</strong> Si accedes por IP <code className="bg-slate-950 px-1 rounded text-teal-300">http://192.168.x.x</code>, los navegadores móviles requieren HTTPS para el botón directo.
                </li>
              </ul>
            </div>
          )}

          {/* Mensaje de error o alerta de micrófono */}
          {micError && (
            <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span className="leading-snug">{micError}</span>
              </div>
              <button 
                onClick={() => setMicError(null)}
                className="text-rose-400 hover:text-white shrink-0 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Caja de texto del dictado */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Ingresá palabras clave o dictado verbal del paciente:
            </label>
            <div className="relative">
              <textarea
                rows={4}
                value={dictationText}
                onChange={(e) => setDictationText(e.target.value)}
                placeholder="Ej: Paciente viene por dolor de garganta y fiebre de 38 grados desde hace 2 días. Al examen garganta congestiva con exudado faríngeo. Le indico amoxicilina 875 cada 12 horas por 7 días y paracetamol..."
                className={`glass-input w-full p-3 rounded-2xl text-xs focus:outline-none transition-all ${
                  isListening ? 'border-teal-400/60 ring-2 ring-teal-500/20 bg-teal-950/20' : ''
                }`}
              />

              {/* Indicador de escucha en vivo */}
              {isListening && (
                <div className="absolute bottom-3 right-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/80 border border-teal-500/40 text-[10px] text-teal-300 backdrop-blur-md animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                  <span>Escuchando...</span>
                </div>
              )}
            </div>

            {/* Vista previa en tiempo real de lo que se está pronunciando */}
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
                onClick={handleToggleListening}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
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
                onClick={() => setDictationText("Paciente consulta por cefalea pulsátil holocraneana de 48 hs. TA en consultorio 140/90. Auscultación sin soplos. Ajusto Enalapril a 20mg diarios y solicito mapa de presión 24h.")}
                className="text-xs text-teal-400 hover:underline font-semibold"
              >
                Cargar ejemplo
              </button>
            </div>

            <button
              onClick={handleSynthesize}
              disabled={isSynthesizing || !dictationText.trim()}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-bold text-xs shadow-md shadow-teal-500/20 hover:from-teal-400 hover:to-emerald-400 transition-all disabled:opacity-50"
            >
              {isSynthesizing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Procesando con IA...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> Sintetizar Ficha SOAP
                </>
              )}
            </button>
          </div>

          {/* Result Output SOAP */}
          {soapOutput && (
            <div className="mt-4 p-4 rounded-2xl bg-slate-900 border border-teal-500/30 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-bold text-teal-300 flex items-center gap-1.5">
                  <FileText className="w-4 h-4" /> Estructura Médica SOAP Generada por IA
                </span>
                <button
                  onClick={copySoapToClipboard}
                  className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-white"
                >
                  {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copiado" : "Copiar"}
                </button>
              </div>

              <div className="space-y-2">
                <p><strong className="text-teal-400">S (Subjetivo):</strong> {soapOutput.subjective}</p>
                <p><strong className="text-teal-400">O (Objetivo):</strong> {soapOutput.objective}</p>
                <p><strong className="text-teal-400">A (Avaluación):</strong> {soapOutput.assessment}</p>
                <p><strong className="text-teal-400">P (Plan):</strong> {soapOutput.plan}</p>
                <div className="pt-1">
                  <span className="inline-block px-2.5 py-1 rounded bg-slate-800 font-bold text-amber-300 text-[11px]">
                    Sugerencia CIE-10: {soapOutput.icd10}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right AI Pre-Consultation Summary Briefing */}
        <div className="lg:col-span-5 glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Bot className="w-4 h-4 text-emerald-400" /> Briefing Pre-Consulta de 30 Segundos
            </h3>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400">
              Ficha IA Express
            </span>
          </div>

          {selectedPatient && (
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2">
                <h4 className="font-extrabold text-white text-sm">{selectedPatient.name}</h4>
                <p className="text-slate-400">Obra Social: <strong className="text-slate-200">{selectedPatient.insuranceProvider}</strong></p>
                <p className="text-slate-400">Alergias: <span className="text-rose-300 font-semibold">{selectedPatient.allergies || "Ninguna"}</span></p>
              </div>

              {/* AI Intake Briefing */}
              <div className="p-4 rounded-2xl bg-teal-950/20 border border-teal-500/30 space-y-2">
                <span className="font-bold text-teal-300 uppercase text-[10px] tracking-wider block">
                  Resumen de Triaje por WhatsApp
                </span>
                <p className="text-slate-200 leading-relaxed font-medium">
                  {patientAppt?.triageSummary?.symptoms || "El paciente agendó su turno a través de la Secretaria IA por motivo de consulta médica general."}
                </p>
              </div>

              {/* Patient Recall Generator */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                <span className="font-bold text-slate-300 text-xs block">
                  Generador de Recordatorio / Seguimiento por WhatsApp
                </span>
                <p className="text-[11px] text-slate-400">
                  Envía un mensaje personalizado a este paciente para control de evolución o retiro de estudios.
                </p>
                <button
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
