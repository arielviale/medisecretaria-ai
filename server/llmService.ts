import { getEnvConfig } from './env.js';
import type { DoctorConfig, Patient } from '../src/types/index.js';
import { synthesizeClinicalSoap, type SoapSynthesisResult } from '../src/utils/clinicalParser.js';

export interface AiSoapResult extends SoapSynthesisResult {
  source: 'gemini' | 'openai' | 'local';
  disclaimer: string;
}

const MEDICAL_DISCLAIMER =
  'Borrador asistido por IA. Requiere revisión, validación y firma del profesional médico responsable.';

function buildSoapPrompt(dictation: string, patient?: Patient): string {
  const patientContext = patient
    ? `Paciente: ${patient.name} | Alergias registradas: ${patient.allergies || 'Ninguna conocida'} | Antecedentes: ${patient.medicalHistory || 'Sin antecedentes'}`
    : 'Paciente no especificado';

  return `Eres un asistente médico clínico de documentación en español (Argentina).
Convierte el siguiente dictado o nota clínica en un JSON estricto con estas claves exactas:
{
  "subjective": string,
  "objective": string,
  "assessment": string,
  "plan": string,
  "icd10": string,
  "allergyWarnings": string[],
  "extractedVitals": string[]
}

Reglas obligatorias:
1. No inventes signos vitales ni hallazgos que no estén en el dictado.
2. Si el dictado menciona un fármaco incompatible con las alergias del paciente (ej. Amoxicilina en alergia a Penicilina), incluye una alerta clara en "allergyWarnings".
3. Devuelve únicamente JSON válido, sin bloques Markdown.

Contexto del paciente: ${patientContext}
Dictado médico: ${dictation}`;
}

function mergeWithLocalSafety(parsed: Partial<SoapSynthesisResult>, local: SoapSynthesisResult): SoapSynthesisResult {
  const allergySet = new Set<string>([
    ...local.allergyWarnings,
    ...(Array.isArray(parsed.allergyWarnings) ? parsed.allergyWarnings.filter(x => typeof x === 'string' && x.trim()) : [])
  ]);

  const vitalsSet = new Set<string>([
    ...local.extractedVitals,
    ...(Array.isArray(parsed.extractedVitals) ? parsed.extractedVitals.filter(x => typeof x === 'string' && x.trim()) : [])
  ]);

  return {
    subjective: typeof parsed.subjective === 'string' && parsed.subjective.trim() ? parsed.subjective.trim() : local.subjective,
    objective: typeof parsed.objective === 'string' && parsed.objective.trim() ? parsed.objective.trim() : local.objective,
    assessment: typeof parsed.assessment === 'string' && parsed.assessment.trim() ? parsed.assessment.trim() : local.assessment,
    plan: typeof parsed.plan === 'string' && parsed.plan.trim() ? parsed.plan.trim() : local.plan,
    icd10: typeof parsed.icd10 === 'string' && parsed.icd10.trim() ? parsed.icd10.trim() : local.icd10,
    allergyWarnings: Array.from(allergySet),
    extractedVitals: Array.from(vitalsSet)
  };
}

export async function synthesizeClinicalSoapWithAI(
  dictation: string,
  patient?: Patient
): Promise<AiSoapResult> {
  const local = synthesizeClinicalSoap(dictation, patient);
  const env = getEnvConfig();

  if (env.llmProvider === 'gemini' && env.geminiApiKey) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: buildSoapPrompt(dictation, patient) }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2
          }
        })
      });

      if (response.ok) {
        const data = (await response.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText) as Partial<SoapSynthesisResult>;
          return {
            ...mergeWithLocalSafety(parsed, local),
            source: 'gemini',
            disclaimer: MEDICAL_DISCLAIMER
          };
        }
      }
    } catch {
      // Fallback determinístico silencioso
    }
  }

  if (env.llmProvider === 'openai' && env.openaiApiKey) {
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.openaiApiKey}`
        },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          model: env.openaiModel,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: 'Eres un asistente médico clínico que responde únicamente JSON válido en español.' },
            { role: 'user', content: buildSoapPrompt(dictation, patient) }
          ]
        })
      });

      if (response.ok) {
        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const rawText = data.choices?.[0]?.message?.content;
        if (rawText) {
          const parsed = JSON.parse(rawText) as Partial<SoapSynthesisResult>;
          return {
            ...mergeWithLocalSafety(parsed, local),
            source: 'openai',
            disclaimer: MEDICAL_DISCLAIMER
          };
        }
      }
    } catch {
      // Fallback determinístico silencioso
    }
  }

  return {
    ...local,
    source: 'local',
    disclaimer: MEDICAL_DISCLAIMER
  };
}

/**
 * Genera una respuesta FAQ conversacional contextual con LLM (cuando hay API key), manteniendo
 * las reglas del consultorio como fuente de verdad. Devuelve null si opera en modo local.
 */
export async function generateSecretaryFaqWithLLM(
  incomingText: string,
  config: DoctorConfig
): Promise<string | null> {
  const env = getEnvConfig();
  if (env.llmProvider === 'local') return null;

  const prompt = `Sos la secretaría virtual de WhatsApp del consultorio de ${config.doctorName} (${config.specialty}).
Tono: ${config.aiTone}.
Datos reales del consultorio (NO inventes datos):
- Dirección: ${config.consultoryAddress}
- Teléfono: ${config.consultoryPhone}
- Obras sociales: ${config.acceptedInsurances.join(', ')}
- Valor consulta particular: $${config.consultationFee.toLocaleString('es-AR')}
- Horario: ${config.startTime} a ${config.endTime} (turnos de ${config.intervalMinutes} min)

Responde brevemente en español rioplatense con formato WhatsApp (*negrita*) a este mensaje del paciente, invitándolo a elegir un turno si corresponde. No diagnostiques ni prescribas.
Mensaje: ${incomingText}`;

  try {
    if (env.llmProvider === 'gemini' && env.geminiApiKey) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 250 }
        })
      });
      if (res.ok) {
        const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
        return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
      }
    }

    if (env.llmProvider === 'openai' && env.openaiApiKey) {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.openaiApiKey}`
        },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          model: env.openaiModel,
          temperature: 0.3,
          max_tokens: 250,
          messages: [{ role: 'user', content: prompt }]
        })
      });
      if (res.ok) {
        const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        return data.choices?.[0]?.message?.content?.trim() || null;
      }
    }
  } catch {
    return null;
  }

  return null;
}
