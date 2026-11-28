import { Patient } from '../types';

export interface SoapSynthesisResult {
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  icd10: string;
  allergyWarnings: string[];
  extractedVitals: string[];
}

interface AllergyRule {
  allergenKeywords: string[];
  drugKeywords: string[];
  label: string;
}

const ALLERGY_RULES: AllergyRule[] = [
  {
    allergenKeywords: ['penicilina', 'betalactámico', 'betalactamico', 'amoxicilina'],
    drugKeywords: ['amoxicilina', 'ampicilina', 'penicilina', 'augmentine', 'optamox', 'amoxidal'],
    label: 'Penicilinas / Betalactámicos'
  },
  {
    allergenKeywords: ['sulfa', 'sulfamida', 'sulfametoxazol'],
    drugKeywords: ['trimetoprima', 'sulfametoxazol', 'bactrim', 'sulfa', 'cotrimoxazol'],
    label: 'Sulfamidas'
  },
  {
    allergenKeywords: ['aine', 'ibuprofeno', 'aspirina', 'diclofenac', 'dipirona'],
    drugKeywords: ['ibuprofeno', 'diclofenac', 'ketorolac', 'naproxeno', 'aspirina', 'dipirona', 'acido acetilsalicilico'],
    label: 'AINEs / Analgésicos'
  }
];

interface ClinicalDiagnosisRule {
  keywords: string[];
  assessment: string;
  icd10: string;
}

const DIAGNOSIS_RULES: ClinicalDiagnosisRule[] = [
  {
    keywords: ['hipertensión', 'hipertension', 'hta', 'presión alta', 'presion alta', 'enalapril', 'losartan', 'amlodipina', 'mapa de presión', 'mapa de presion'],
    assessment: 'Hipertensión arterial en evaluación / ajuste antihipertensivo.',
    icd10: 'I10 (Hipertensión esencial primaria)'
  },
  {
    keywords: ['faringitis', 'amigdalitis', 'exudado faríngeo', 'exudado faringeo', 'angina', 'placas en garganta'],
    assessment: 'Faringoamigdalitis aguda.',
    icd10: 'J02.9 (Faringitis aguda, no especificada)'
  },
  {
    keywords: ['gripe', 'resfrío', 'resfrio', 'tos', 'congestión', 'congestion', 'vías aéreas', 'vias aereas', 'odinofagia', 'fiebre'],
    assessment: 'Infección aguda de las vías respiratorias superiores / cuadro febril en estudio.',
    icd10: 'J06.9 (Infección aguda de las vías respiratorias superiores)'
  },
  {
    keywords: ['cefalea', 'migraña', 'migrana', 'dolor de cabeza', 'holocraneana'],
    assessment: 'Cefalea en evaluación clínica.',
    icd10: 'R51 (Cefalea)'
  },
  {
    keywords: ['lumbalgia', 'cervicalgia', 'lumbar', 'ciática', 'ciatica', 'contractura', 'dolor crónico', 'dolor cronico', 'artralgia'],
    assessment: 'Síndrome doloroso musculoesquelético / dorsalgia en tratamiento.',
    icd10: 'M54.5 (Lumbago no especificado)'
  },
  {
    keywords: ['gastroenteritis', 'diarrea', 'vómitos', 'vomitos', 'náuseas', 'nauseas', 'dolor abdominal', 'gastritis'],
    assessment: 'Cuadro gastrointestinal agudo en evaluación.',
    icd10: 'A09 (Diarrea y gastroenteritis de presunto origen infeccioso)'
  },
  {
    keywords: ['ansiedad', 'insomnio', 'estrés', 'estres', 'angustia'],
    assessment: 'Trastorno de ansiedad / alteración del sueño en seguimiento.',
    icd10: 'F41.9 (Trastorno de ansiedad, no especificado)'
  },
  {
    keywords: ['chequeo', 'apto físico', 'apto fisico', 'certificado', 'control anual', 'preventivo', 'laboratorio'],
    assessment: 'Control clínico preventivo / aptitud médica.',
    icd10: 'Z00.0 (Examen médico general)'
  }
];

function extractVitals(text: string): string[] {
  const vitals: string[] = [];

  const taMatch = text.match(/(?:TA|tensión arterial|tension arterial|presión|presion)\s*(?:en consultorio\s*)?(?:de\s*)?(\d{2,3}\s*\/\s*\d{2,3})/i)
    || text.match(/\b(1\d{2}|[89]\d)\s*\/\s*(\d{2,3})\b/);
  if (taMatch) {
    const bp = taMatch[1] && taMatch[2] ? `${taMatch[1]}/${taMatch[2]}` : taMatch[1].replace(/\s+/g, '');
    vitals.push(`TA ${bp} mmHg`);
  }

  const fcMatch = text.match(/\b(?:FC|frecuencia card[ií]aca)\s*(?:de\s*)?(\d{2,3})\b/i);
  if (fcMatch) {
    vitals.push(`FC ${fcMatch[1]} lpm`);
  }

  const tempMatch = text.match(/(?:T°|temperatura|fiebre)\s*(?:de\s*)?(\d{2}(?:[.,]\d)?)\s*°?\s*[cC]?/i);
  if (tempMatch) {
    vitals.push(`T° ${tempMatch[1].replace(',', '.')} °C`);
  }

  const satMatch = text.match(/(?:SatO2|saturaci[oó]n)\s*(?:de\s*)?(\d{2,3})\s*%?/i);
  if (satMatch) {
    vitals.push(`SatO2 ${satMatch[1]}%`);
  }

  return vitals;
}

function checkAllergyWarnings(dictationLower: string, patient?: Patient): string[] {
  const allergiesRaw = (patient?.allergies || '').toLowerCase();
  if (!allergiesRaw || allergiesRaw.includes('ninguna') || allergiesRaw.includes('sin alergia')) {
    return [];
  }

  const warnings: string[] = [];
  for (const rule of ALLERGY_RULES) {
    const patientAllergic = rule.allergenKeywords.some(k => allergiesRaw.includes(k));
    if (!patientAllergic) continue;

    const mentionedDrugs = rule.drugKeywords.filter(d => dictationLower.includes(d));
    if (mentionedDrugs.length > 0) {
      warnings.push(
        `ALERTA DE ALERGIA (${rule.label}): Paciente con alergia registrada a "${patient?.allergies}". El texto menciona: ${mentionedDrugs.join(', ')}.`
      );
    }
  }

  return warnings;
}

/**
 * Sintetiza una nota clínica estructurada SOAP a partir del texto dictado y el perfil del paciente.
 */
export function synthesizeClinicalSoap(dictation: string, patient?: Patient): SoapSynthesisResult {
  const cleanText = dictation.trim();
  const lower = cleanText.toLowerCase();
  const sentences = cleanText
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean);

  const extractedVitals = extractVitals(cleanText);
  const allergyWarnings = checkAllergyWarnings(lower, patient);

  const objectiveKeywords = ['examen', 'auscult', 'ta ', 'ta:', 'fc ', 't°', 'temperatura', 'satur', 'soplo', 'exudado', 'congestiva', 'abdomen', 'normotens', 'afebril', 'garganta'];
  const planKeywords = ['indico', 'indicaciones', 'ajusto', 'ajuste', 'prescribo', 'receto', 'solicito', 'pedir', 'control', 'reposo', 'amoxicilina', 'paracetamol', 'ibuprofeno', 'enalapril', 'mapa', 'laboratorio', 'ecocardiograma', 'estudios'];

  const subjectiveSentences: string[] = [];
  const objectiveSentences: string[] = [];
  const planSentences: string[] = [];

  for (const sentence of sentences) {
    const sLower = sentence.toLowerCase();
    const isPlan = planKeywords.some(k => sLower.includes(k));
    const isObj = objectiveKeywords.some(k => sLower.includes(k)) || /\b\d{2,3}\s*\/\s*\d{2,3}\b/.test(sLower);

    if (isPlan && !isObj) {
      planSentences.push(sentence);
    } else if (isObj && !isPlan) {
      objectiveSentences.push(sentence);
    } else if (isPlan && isObj) {
      objectiveSentences.push(sentence);
      planSentences.push(sentence);
    } else {
      subjectiveSentences.push(sentence);
    }
  }

  const patientPrefix = patient ? `${patient.name}` : 'Paciente';
  const historyNote = patient?.medicalHistory && !patient.medicalHistory.toLowerCase().includes('sin antecedentes')
    ? ` Antecedentes registrados: ${patient.medicalHistory}.`
    : '';

  const subjective = subjectiveSentences.length > 0
    ? `${patientPrefix}: ${subjectiveSentences.join(' ')}${historyNote}`
    : `${patientPrefix} refiere: ${cleanText}.${historyNote}`;

  const objectiveParts = [...objectiveSentences];
  if (extractedVitals.length > 0 && objectiveSentences.length === 0) {
    objectiveParts.push(`Signos vitales registrados: ${extractedVitals.join(' | ')}.`);
  }
  const objective = objectiveParts.length > 0
    ? objectiveParts.join(' ')
    : 'Sin hallazgos objetivos adicionales especificados en el dictado. Completar examen físico antes de firmar.';

  let matchedDiagnosis: ClinicalDiagnosisRule | undefined;
  let bestScore = 0;
  for (const rule of DIAGNOSIS_RULES) {
    const score = rule.keywords.reduce((acc, k) => (lower.includes(k) ? acc + 1 : acc), 0);
    if (score > bestScore) {
      bestScore = score;
      matchedDiagnosis = rule;
    }
  }

  const assessment = matchedDiagnosis
    ? matchedDiagnosis.assessment
    : `Evaluación clínica según motivo referido: ${cleanText.slice(0, 120)}${cleanText.length > 120 ? '...' : ''}`;

  const icd10 = matchedDiagnosis
    ? matchedDiagnosis.icd10
    : 'Z71.9 (Consulta clínica no especificada — confirmar código CIE-10)';

  const plan = planSentences.length > 0
    ? planSentences.join('\n')
    : 'Definir conducta terapéutica, indicaciones y pautas de alarma según criterio médico.';

  return {
    subjective,
    objective,
    assessment,
    plan,
    icd10,
    allergyWarnings,
    extractedVitals
  };
}
