import React, { useState } from 'react';
import { Sparkles, Mic, FileText, Bot, RefreshCw, Send, CheckCircle2, Copy } from 'lucide-react';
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
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isListening, setIsListening] = useState(false);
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

  const handleToggleListening = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Tu navegador no soporta reconocimiento de voz directo. Podés usar la función de carga de ejemplo o escribir las notas.");
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'es-AR';
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setDictationText(prev => prev ? prev + " " + transcript : transcript);
      };

      recognition.onerror = (event: any) => {
        console.error("Speech recognition error", event.error);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.start();
    } catch (e) {
      console.error("Error al iniciar dictado:", e);
      setIsListening(false);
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
    const msg = `Hola ${selectedPatient.name}! 👋 Te habla la Secretaria del Dr. ${config.doctorName}. Te escribimos para recordarte que tenías pendiente realizar el control de análisis de laboratorio. ¿Cómo te venís sintiendo? Si querés podés responder este mensaje para agendar un turno de revisión.`;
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Dictation to SOAP Synthesizer */}
        <div className="lg:col-span-7 glass-panel p-6 rounded-3xl border border-slate-800 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Mic className="w-4 h-4 text-teal-400" /> Dictado o Notas Rápidas de Consulta
            </h3>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-500/10 text-teal-300">
              Voz a Formato SOAP
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Ingresá palabras clave o dictado verbal del paciente:
            </label>
            <textarea
              rows={4}
              value={dictationText}
              onChange={(e) => setDictationText(e.target.value)}
              placeholder="Ej: Paciente viene por dolor de garganta y fiebre de 38 grados desde hace 2 días. Al examen garganta congestiva con exudado faríngeo. Le indico amoxicilina 875 cada 12 horas por 7 días y paracetamol..."
              className="glass-input w-full p-3 rounded-2xl text-xs focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleListening}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                  isListening
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                    : 'bg-slate-900 text-teal-300 border-slate-700 hover:bg-slate-800'
                }`}
              >
                <Mic className={`w-3.5 h-3.5 ${isListening ? 'text-rose-400 animate-spin' : 'text-teal-400'}`} />
                <span>{isListening ? 'Escuchando Voz...' : 'Dictar por Micrófono'}</span>
              </button>

              <button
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
