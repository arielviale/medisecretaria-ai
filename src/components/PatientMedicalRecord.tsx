import React, { useState, useEffect } from 'react';
import {
  User,
  ShieldCheck,
  FileText,
  Plus,
  Printer,
  AlertTriangle,
  Pill,
  Stethoscope,
  Search,
  Download,
  UserPlus,
  Edit3,
  X,
  FileJson,
  CheckCircle2
} from 'lucide-react';
import type { jsPDF as JsPDFType } from 'jspdf';
import { Patient, ClinicalRecord, DoctorConfig, Prescription, UserRole } from '../types';
import { formatDisplayDate, formatLicenseNumber, getTodayDateStr } from '../utils/dateTime';
import { apiFetch } from '../utils/api';
import type { ToastType } from './ToastContainer';

interface PatientMedicalRecordProps {
  patients: Patient[];
  records: ClinicalRecord[];
  config: DoctorConfig;
  userRole?: UserRole;
  selectedPatientId?: string;
  onSelectPatient: (id: string) => void;
  onCreateRecord: (
    record: Omit<ClinicalRecord, 'id' | 'clinicId' | 'folioNumber' | 'contentHash' | 'createdAt'>
  ) => Promise<boolean>;
  onCreatePatient: (patient: Omit<Patient, 'id' | 'clinicId' | 'createdAt'>) => Promise<Patient | null>;
  onUpdatePatient: (id: string, patient: Partial<Patient>) => Promise<Patient | null>;
  onNotify?: (type: ToastType, message: string) => void;
}

export const PatientMedicalRecord: React.FC<PatientMedicalRecordProps> = ({
  patients,
  records,
  config,
  userRole = 'doctor',
  selectedPatientId,
  onSelectPatient,
  onCreateRecord,
  onCreatePatient,
  onUpdatePatient,
  onNotify
}) => {
  const canEditClinical = userRole !== 'secretary';
  const [searchTerm, setSearchTerm] = useState('');
  const [showNewRecordForm, setShowNewRecordForm] = useState(false);

  // Patient Modal (Create / Edit)
  const [patientModalMode, setPatientModalMode] = useState<'create' | 'edit' | null>(null);
  const [pName, setPName] = useState('');
  const [pPhone, setPPhone] = useState('');
  const [pDni, setPDni] = useState('');
  const [pInsurance, setPInsurance] = useState('Particular');
  const [pInsuranceNum, setPInsuranceNum] = useState('');
  const [pBirthDate, setPBirthDate] = useState('');
  const [pAllergies, setPAllergies] = useState('');
  const [pHistory, setPHistory] = useState('');
  const [pConsentClinical, setPConsentClinical] = useState(true);
  const [pConsentWhatsapp, setPConsentWhatsapp] = useState(true);
  const [savingPatient, setSavingPatient] = useState(false);

  // New Clinical Note Form state
  const [diagnosis, setDiagnosis] = useState('');
  const [diagnosisCode, setDiagnosisCode] = useState('');
  const [subjective, setSubjective] = useState('');
  const [objective, setObjective] = useState('');
  const [assessment, setAssessment] = useState('');
  const [plan, setPlan] = useState('');
  const [savingRecord, setSavingRecord] = useState(false);

  // Prescription Form state
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([
    { medication: '', dosage: '', instructions: '' }
  ]);
  const [labOrders, setLabOrders] = useState<string>('');

  useEffect(() => {
    if (!patientModalMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPatientModalMode(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [patientModalMode]);

  const filteredPatients = patients.filter(p =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.dni.includes(searchTerm) ||
    p.insuranceProvider.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const activePatient = selectedPatientId
    ? patients.find(p => p.id === selectedPatientId)
    : patients[0];

  const patientRecords = activePatient ? records.filter(r => r.patientId === activePatient.id) : [];

  const openCreatePatientModal = () => {
    setPatientModalMode('create');
    setPName('');
    setPPhone('');
    setPDni('');
    setPInsurance(config.acceptedInsurances.includes('Particular') ? 'Particular' : (config.acceptedInsurances[0] || 'Particular'));
    setPInsuranceNum('-');
    setPBirthDate('');
    setPAllergies('');
    setPHistory('');
    setPConsentClinical(true);
    setPConsentWhatsapp(true);
  };

  const openEditPatientModal = () => {
    if (!activePatient) return;
    setPatientModalMode('edit');
    setPName(activePatient.name);
    setPPhone(activePatient.phone);
    setPDni(activePatient.dni);
    setPInsurance(activePatient.insuranceProvider || 'Particular');
    setPInsuranceNum(activePatient.insuranceNumber || '-');
    setPBirthDate(activePatient.birthDate || '');
    setPAllergies(activePatient.allergies || '');
    setPHistory(activePatient.medicalHistory || '');
    setPConsentClinical(activePatient.consent?.clinicalDataAccepted ?? true);
    setPConsentWhatsapp(activePatient.consent?.whatsappOptIn ?? true);
  };

  const handleSavePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim() || !pPhone.trim()) return;
    setSavingPatient(true);
    try {
      const payload = {
        name: pName.trim(),
        phone: pPhone.trim(),
        dni: pDni.trim() || 'En trámite',
        insuranceProvider: pInsurance,
        insuranceNumber: pInsuranceNum.trim() || '-',
        birthDate: pBirthDate || undefined,
        allergies: pAllergies.trim() || undefined,
        medicalHistory: pHistory.trim() || undefined,
        consent: {
          clinicalDataAccepted: pConsentClinical,
          whatsappOptIn: pConsentWhatsapp,
          consentedAt: activePatient?.consent?.consentedAt || new Date().toISOString(),
          channel: 'presencial' as const,
          revokedAt: !pConsentClinical ? new Date().toISOString() : undefined
        }
      };
      const result = patientModalMode === 'edit' && activePatient
        ? await onUpdatePatient(activePatient.id, payload)
        : await onCreatePatient(payload);

      if (result) {
        setPatientModalMode(null);
      }
    } finally {
      setSavingPatient(false);
    }
  };

  const handleAddPrescription = () => {
    setPrescriptions(prev => [...prev, { medication: '', dosage: '', instructions: '' }]);
  };

  const handleRemovePrescription = (index: number) => {
    setPrescriptions(prev => prev.filter((_, i) => i !== index));
  };

  const handleUpdatePrescriptionField = (index: number, field: keyof Prescription, value: string) => {
    setPrescriptions(prev =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePatient || !diagnosis.trim()) return;

    const validPrescriptions = prescriptions.filter(p => p.medication.trim() !== '');
    const validLabs = labOrders.split('\n').map(l => l.trim()).filter(l => l.length > 0);

    setSavingRecord(true);
    try {
      const ok = await onCreateRecord({
        patientId: activePatient.id,
        date: getTodayDateStr(),
        diagnosis: diagnosis.trim(),
        diagnosisCode: diagnosisCode.trim() || undefined,
        subjective: subjective.trim() || undefined,
        objective: objective.trim() || undefined,
        assessment: assessment.trim() || undefined,
        plan: plan.trim() || undefined,
        prescriptions: validPrescriptions,
        labOrders: validLabs
      });

      if (ok) {
        setShowNewRecordForm(false);
        setDiagnosis('');
        setDiagnosisCode('');
        setSubjective('');
        setObjective('');
        setAssessment('');
        setPlan('');
        setPrescriptions([{ medication: '', dosage: '', instructions: '' }]);
        setLabOrders('');
      }
    } finally {
      setSavingRecord(false);
    }
  };

  const handleExportPatientJson = async () => {
    if (!activePatient) return;
    try {
      const res = await apiFetch(`/api/patients/${activePatient.id}/export`);
      if (!res.ok) {
        onNotify?.('error', 'No se pudo exportar la ficha del paciente.');
        return;
      }
      const bundle = await res.json();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Paciente_${activePatient.name.replace(/\s+/g, '_')}_${getTodayDateStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify?.('success', 'Portabilidad JSON exportada y auditada.');
    } catch {
      onNotify?.('error', 'Error de red exportando datos del paciente.');
    }
  };

  const renderWrappedLines = (
    doc: JsPDFType,
    text: string,
    x: number,
    yPos: number,
    maxWidth: number,
    lineHeight: number,
    bottomMargin = 264
  ): number => {
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    let y = yPos;
    for (const line of lines) {
      if (y > bottomMargin) {
        doc.addPage();
        y = 22;
      }
      doc.text(line, x, y);
      y += lineHeight;
    }
    return y;
  };

  // Carga dinámica de jsPDF para evitar incluirlo en el chunk inicial
  const exportPrescriptionPDF = async (record?: ClinicalRecord) => {
    if (!activePatient) return;
    const { default: jsPDF } = await import('jspdf');

    const doc = new jsPDF();
    const activePrescriptions = record ? record.prescriptions : prescriptions.filter(p => p.medication.trim() !== '');
    const activeLabs = record ? record.labOrders : labOrders.split('\n').map(l => l.trim()).filter(l => l !== '');
    const licenseFormatted = formatLicenseNumber(config.licenseNumber);

    // Header
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(config.doctorName, 15, 16);

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`${config.specialty} | ${licenseFormatted}`, 15, 24);
    doc.text(`Consultorio: ${config.consultoryAddress} - Tel: ${config.consultoryPhone}`, 15, 31);

    // Aviso legal transparente (Ley 27.553 / ReNaPDiS)
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(245, 158, 11);
    doc.roundedRect(15, 44, 180, 12, 2, 2, 'FD');
    doc.setTextColor(146, 64, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('COMPROBANTE INTERNO DE INDICACIONES — NO VÁLIDO COMO RECETA ELECTRÓNICA (LEY 27.553 / ReNaPDiS)', 19, 51.5);

    // Patient Info Box
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(15, 60, 180, 28, 3, 3, 'FD');

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.text(`Paciente: ${activePatient.name}`, 20, 68);
    doc.text(`DNI: ${activePatient.dni || 'N/A'}`, 130, 68);

    doc.setFont('helvetica', 'normal');
    doc.text(`Cobertura: ${activePatient.insuranceProvider} (${activePatient.insuranceNumber || '-'})`, 20, 75);
    doc.text(`Fecha: ${formatDisplayDate(record?.date || getTodayDateStr())}`, 130, 75);
    doc.text(`Alergias: ${activePatient.allergies || 'Ninguna declarada'}`, 20, 82);

    let yPos = 98;
    const contentBottomLimit = 236;

    if (activePrescriptions.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(13, 148, 136);
      doc.text('INDICACIONES FARMACOLÓGICAS (COMPROBANTE)', 15, yPos);
      doc.line(15, yPos + 2, 195, yPos + 2);
      yPos += 10;

      activePrescriptions.forEach((item, idx) => {
        if (yPos > contentBottomLimit - 14) {
          doc.addPage();
          yPos = 22;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(15, 23, 42);
        yPos = renderWrappedLines(doc, `${idx + 1}. ${item.medication}`, 20, yPos, 170, 5.5, contentBottomLimit);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(71, 85, 105);
        const detail = `Dosis: ${item.dosage || '-'} | Indicaciones: ${item.instructions || '-'}`;
        yPos = renderWrappedLines(doc, detail, 24, yPos, 166, 5, contentBottomLimit);
        yPos += 4;
      });
      yPos += 4;
    }

    if (activeLabs.length > 0) {
      if (yPos > contentBottomLimit - 20) {
        doc.addPage();
        yPos = 22;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(13, 148, 136);
      doc.text('SOLICITUD DE ESTUDIOS Y LABORATORIO', 15, yPos);
      doc.line(15, yPos + 2, 195, yPos + 2);
      yPos += 10;

      activeLabs.forEach((lab) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(15, 23, 42);
        yPos = renderWrappedLines(doc, `• ${lab}`, 20, yPos, 170, 5.5, contentBottomLimit);
      });
    }

    if (yPos > 238) {
      doc.addPage();
    }
    doc.setDrawColor(203, 213, 225);
    doc.line(120, 250, 192, 250);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Profesional Responsable (Uso Interno)', 124, 256);
    doc.setFont('helvetica', 'normal');
    doc.text(`${config.doctorName} — ${licenseFormatted}`, 124, 261);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Emitir la receta oficial en plataforma registrada ReNaPDiS para dispensa en farmacia.', 15, 282);

    const safeName = activePatient.name.replace(/\s+/g, '_');
    doc.save(`Comprobante_Indicaciones_${safeName}_${getTodayDateStr()}.pdf`);
  };

  const exportFullHistoryPDF = async () => {
    if (!activePatient) return;
    const { default: jsPDF } = await import('jspdf');
    const doc = new jsPDF();
    const licenseFormatted = formatLicenseNumber(config.licenseNumber);

    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(`HISTORIA CLÍNICA - ${config.doctorName.toUpperCase()}`, 15, 17);
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`${config.specialty} | ${licenseFormatted}`, 15, 25);
    doc.text(`Fecha Emisión: ${formatDisplayDate(getTodayDateStr())}`, 15, 32);

    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(15, 48, 180, 34, 3, 3, 'FD');
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.text(`Paciente: ${activePatient.name}`, 20, 56);
    doc.text(`DNI: ${activePatient.dni || 'N/A'}`, 130, 56);
    doc.setFont('helvetica', 'normal');
    doc.text(`Cobertura: ${activePatient.insuranceProvider} (${activePatient.insuranceNumber || '-'})`, 20, 63);
    doc.text(`Tel: ${activePatient.phone}`, 130, 63);
    doc.text(`Alergias: ${activePatient.allergies || 'Sin alergias declaradas'}`, 20, 70);
    if (activePatient.medicalHistory) {
      doc.text(`Antecedentes: ${activePatient.medicalHistory.slice(0, 80)}`, 20, 77);
    }

    let yPos = 92;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(13, 148, 136);
    doc.text('REGISTRO EVOLUTIVO CLÍNICO (FOLIADO)', 15, yPos);
    doc.line(15, yPos + 2, 195, yPos + 2);
    yPos += 10;

    if (patientRecords.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text('Sin consultas registradas hasta la fecha.', 20, yPos);
    } else {
      patientRecords.forEach((r, idx) => {
        if (yPos > 250) {
          doc.addPage();
          yPos = 22;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(15, 23, 42);
        const folio = r.folioNumber ? `Folio #${r.folioNumber}` : `${idx + 1}`;
        const headerText = `[${folio}] ${formatDisplayDate(r.date)} — ${r.diagnosis}${r.diagnosisCode ? ` (${r.diagnosisCode})` : ''}`;
        yPos = renderWrappedLines(doc, headerText, 20, yPos, 175, 5.5);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(71, 85, 105);

        if (r.subjective) yPos = renderWrappedLines(doc, `Subjetivo: ${r.subjective}`, 22, yPos, 172, 5);
        if (r.objective) yPos = renderWrappedLines(doc, `Objetivo: ${r.objective}`, 22, yPos, 172, 5);
        if (r.assessment) yPos = renderWrappedLines(doc, `Evaluación: ${r.assessment}`, 22, yPos, 172, 5);
        if (r.plan) yPos = renderWrappedLines(doc, `Plan: ${r.plan}`, 22, yPos, 172, 5);
        if (r.prescriptions && r.prescriptions.length > 0) {
          const rxText = `Indicaciones: ${r.prescriptions.map(p => `${p.medication} (${p.dosage})`).join(', ')}`;
          yPos = renderWrappedLines(doc, rxText, 22, yPos, 172, 5);
        }
        if (r.labOrders && r.labOrders.length > 0) {
          yPos = renderWrappedLines(doc, `Estudios solicitados: ${r.labOrders.join(', ')}`, 22, yPos, 172, 5);
        }
        if (r.contentHash) {
          doc.setFontSize(7.5);
          yPos = renderWrappedLines(doc, `Integridad SHA-256: ${r.contentHash.slice(0, 24)}...`, 22, yPos, 172, 4.5);
        }
        yPos += 5;
      });
    }

    doc.save(`HistoriaClinica_${activePatient.name.replace(/\s+/g, '_')}.pdf`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Patient Selector List */}
      <div className="lg:col-span-4 glass-panel rounded-3xl p-4 flex flex-col border border-slate-800 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <User className="w-4 h-4 text-teal-400" /> Pacientes ({patients.length})
          </h2>
          <button
            type="button"
            onClick={openCreatePatientModal}
            className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 border border-teal-500/30 text-[11px] font-bold transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" /> Nuevo
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Buscar por Nombre, DNI u Obra Social..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="glass-input w-full pl-9 pr-3 py-2 rounded-xl text-xs focus:outline-none"
          />
        </div>

        <div className="space-y-2 overflow-y-auto max-h-[600px] pr-1">
          {filteredPatients.map(p => {
            const isSelected = p.id === activePatient?.id;
            return (
              <button
                type="button"
                key={p.id}
                onClick={() => onSelectPatient(p.id)}
                className={`w-full p-3 rounded-2xl text-left transition-all border ${
                  isSelected
                    ? 'bg-slate-800/90 border-teal-500/50 shadow-md shadow-teal-500/5'
                    : 'bg-slate-900/40 border-slate-800/80 hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-white truncate">{p.name}</h3>
                  <span className="text-[10px] font-bold text-teal-400 bg-teal-500/10 px-2 py-0.5 rounded-full shrink-0">
                    {p.insuranceProvider}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1">
                  <span>DNI: {p.dni || 'N/A'}</span>
                  <span>•</span>
                  <span className="truncate">{p.phone}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Patient Profile & Health Record Detail */}
      <div className="lg:col-span-8 space-y-6">
        {!activePatient ? (
          <div className="glass-panel p-10 rounded-3xl border border-slate-800 text-center space-y-3">
            <ShieldCheck className="w-10 h-10 text-amber-400 mx-auto" />
            <h3 className="text-sm font-bold text-white">No se encontró la ficha del paciente seleccionado</h3>
            <p className="text-xs text-slate-400">
              Seleccioná un paciente de la lista lateral o registrá uno nuevo para consultar o cargar su historia clínica.
            </p>
          </div>
        ) : (
          <>
            {/* Patient Header Card */}
            <div className="glass-panel p-6 rounded-3xl border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 flex items-center justify-center font-extrabold text-xl text-slate-950 shadow-lg shadow-teal-500/20 shrink-0">
                  {activePatient.name.charAt(0)}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-extrabold text-white">{activePatient.name}</h2>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/30">
                      {activePatient.insuranceProvider}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-400 mt-1 flex-wrap">
                    <span>DNI: <strong>{activePatient.dni}</strong></span>
                    <span>•</span>
                    <span>Afiliado N°: {activePatient.insuranceNumber || '-'}</span>
                    <span>•</span>
                    <span>Teléfono: {activePatient.phone}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap text-[11px]">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                      activePatient.consent?.clinicalDataAccepted !== false
                        ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                        : 'bg-rose-500/10 text-rose-300 border border-rose-500/30'
                    }`}>
                      <CheckCircle2 className="w-3 h-3" />
                      {activePatient.consent?.clinicalDataAccepted !== false ? 'Consentimiento clínico activo' : 'Consentimiento revocado'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full font-semibold ${
                      activePatient.consent?.whatsappOptIn !== false
                        ? 'bg-teal-500/10 text-teal-300 border border-teal-500/30'
                        : 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
                    }`}>
                      {activePatient.consent?.whatsappOptIn !== false ? 'Opt-in WhatsApp' : 'WhatsApp Opt-out'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end md:self-center flex-wrap">
                <button
                  type="button"
                  onClick={openEditPatientModal}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-semibold text-xs transition-all"
                  title="Editar ficha filiatoria, consentimientos y antecedentes"
                >
                  <Edit3 className="w-3.5 h-3.5 text-teal-400" /> Editar Ficha
                </button>
                <button
                  type="button"
                  onClick={handleExportPatientJson}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-semibold text-xs transition-all"
                  title="Portabilidad de datos Ley 25.326 (JSON)"
                >
                  <FileJson className="w-4 h-4 text-emerald-400" /> Exportar JSON
                </button>
                <button
                  type="button"
                  onClick={exportFullHistoryPDF}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-teal-300 border border-slate-700 font-semibold text-xs transition-all"
                  title="Exportar Historia Clínica Completa en PDF"
                >
                  <Download className="w-4 h-4 text-teal-400" /> Exportar HC PDF
                </button>
                {canEditClinical ? (
                  <button
                    type="button"
                    onClick={() => setShowNewRecordForm(!showNewRecordForm)}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-bold text-xs shadow-md shadow-teal-500/20 hover:from-teal-400 hover:to-emerald-400 transition-all"
                  >
                    <Plus className="w-4 h-4 stroke-[3]" /> Nueva Consulta
                  </button>
                ) : (
                  <span className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-400 text-[11px] font-semibold">
                    Evolución solo Médico
                  </span>
                )}
              </div>
            </div>

            {/* Medical Alerts Pill */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-2xl bg-rose-950/20 border border-rose-500/30 flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                <div>
                  <span className="font-bold text-rose-300">Alergias Registradas:</span>
                  <p className="text-slate-200 font-medium">{activePatient.allergies || 'Ninguna conocida'}</p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
                <Stethoscope className="w-5 h-5 text-teal-400 shrink-0" />
                <div>
                  <span className="font-bold text-slate-300">Antecedentes Médicos:</span>
                  <p className="text-slate-200 font-medium">{activePatient.medicalHistory || 'Sin antecedentes patológicos'}</p>
                </div>
              </div>
            </div>

            {/* Form for New Clinical Consultation */}
            {showNewRecordForm && canEditClinical && (
              <form onSubmit={handleSaveRecord} className="glass-panel p-6 rounded-3xl border border-teal-500/40 space-y-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h3 className="text-sm font-bold text-teal-300 flex items-center gap-2">
                    <FileText className="w-4 h-4" /> Registrar Nueva Evolución Clínica (Folio Inmutable)
                  </h3>
                  <button
                    type="button"
                    aria-label="Cerrar formulario de nueva consulta"
                    onClick={() => setShowNewRecordForm(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">Diagnóstico Principal</label>
                    <input
                      type="text"
                      required
                      placeholder="Ej. Hipertensión arterial primaria / Cuadro Gripal"
                      value={diagnosis}
                      onChange={(e) => setDiagnosis(e.target.value)}
                      className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">Código CIE-10 (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ej. I10 / J06.9"
                      value={diagnosisCode}
                      onChange={(e) => setDiagnosisCode(e.target.value)}
                      className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">S — Subjetivo (Anamnesis / Motivo)</label>
                    <textarea
                      rows={2}
                      placeholder="Refiere cefalea, tos seca de 3 días de evolución..."
                      value={subjective}
                      onChange={(e) => setSubjective(e.target.value)}
                      className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">O — Objetivo (Examen Físico / Signos Vitales)</label>
                    <textarea
                      rows={2}
                      placeholder="TA 120/80 mmHg, FC 72 lpm, T° 36.6°C, auscultación limpia..."
                      value={objective}
                      onChange={(e) => setObjective(e.target.value)}
                      className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">A — Evaluación / Análisis Clínico</label>
                    <textarea
                      rows={2}
                      placeholder="Impresión diagnóstica, evolución o diagnósticos diferenciales..."
                      value={assessment}
                      onChange={(e) => setAssessment(e.target.value)}
                      className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">P — Plan Terapéutico e Indicaciones</label>
                    <textarea
                      rows={2}
                      placeholder="Medidas higiénico-dietéticas, pautas de alarma, próximo control..."
                      value={plan}
                      onChange={(e) => setPlan(e.target.value)}
                      className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-teal-300 flex items-center gap-1.5">
                      <Pill className="w-4 h-4" /> Indicaciones Farmacológicas (Uso Interno)
                    </label>
                    <button
                      type="button"
                      onClick={handleAddPrescription}
                      className="text-xs font-semibold text-teal-400 hover:text-teal-300"
                    >
                      + Agregar Fármaco
                    </button>
                  </div>

                  {prescriptions.map((p, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-900/60 p-2.5 rounded-xl border border-slate-800">
                      <div className="col-span-5">
                        <input
                          type="text"
                          placeholder="Medicamento (Ej. Amoxicilina 875mg)"
                          value={p.medication}
                          onChange={(e) => handleUpdatePrescriptionField(idx, 'medication', e.target.value)}
                          className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
                        />
                      </div>
                      <div className="col-span-3">
                        <input
                          type="text"
                          placeholder="Dosis (Ej. 1 comp c/12h)"
                          value={p.dosage}
                          onChange={(e) => handleUpdatePrescriptionField(idx, 'dosage', e.target.value)}
                          className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
                        />
                      </div>
                      <div className="col-span-3">
                        <input
                          type="text"
                          placeholder="Indicaciones (Ej. Por 7 días)"
                          value={p.instructions}
                          onChange={(e) => handleUpdatePrescriptionField(idx, 'instructions', e.target.value)}
                          className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
                        />
                      </div>
                      <div className="col-span-1 text-center">
                        {prescriptions.length > 1 && (
                          <button
                            type="button"
                            aria-label="Eliminar medicamento"
                            onClick={() => handleRemovePrescription(idx)}
                            className="text-rose-400 hover:text-rose-300 font-bold"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Solicitud de Estudios (1 por línea)</label>
                  <textarea
                    rows={2}
                    placeholder={'Hemograma completo\nRx de Tórax Frente y Perfil'}
                    value={labOrders}
                    onChange={(e) => setLabOrders(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                  />
                </div>

                <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
                  Aviso legal: El PDF exportado funciona como comprobante interno de indicaciones. Para dispensa en farmacia en Argentina (Ley 27.553) debe emitirse mediante plataforma certificada en ReNaPDiS.
                </p>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => exportPrescriptionPDF()}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-teal-300 border border-teal-500/30 hover:bg-slate-700 font-semibold"
                  >
                    <Download className="w-4 h-4" /> Exportar Comprobante PDF
                  </button>
                  <button
                    type="submit"
                    disabled={savingRecord}
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-bold hover:from-teal-400 hover:to-emerald-400 disabled:opacity-60"
                  >
                    {savingRecord ? 'Guardando...' : 'Guardar Ficha Médica'}
                  </button>
                </div>
              </form>
            )}

            {/* Past Consultations Timeline */}
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-teal-400" /> Historial de Consultas Atendidas (Append-Only)
              </h3>

              {patientRecords.length === 0 ? (
                <div className="glass-panel p-8 rounded-2xl text-center text-xs text-slate-400">
                  Sin registros clínicos previos guardados para este paciente.
                </div>
              ) : (
                patientRecords.map((r) => (
                  <div key={r.id} className="glass-panel p-5 rounded-2xl border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        {r.folioNumber && (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/30">
                            Folio #{r.folioNumber}
                          </span>
                        )}
                        <span className="font-extrabold text-sm text-teal-300">{r.diagnosis}</span>
                        {r.diagnosisCode && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                            CIE-10: {r.diagnosisCode}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400 font-medium">{formatDisplayDate(r.date)}</span>
                        <button
                          type="button"
                          aria-label="Descargar comprobante de indicaciones en PDF"
                          onClick={() => exportPrescriptionPDF(r)}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-teal-400 border border-slate-700"
                          title="Descargar Comprobante de Indicaciones en PDF"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {r.subjective && (
                      <p className="text-xs text-slate-300">
                        <strong className="text-slate-400">Subjetivo:</strong> {r.subjective}
                      </p>
                    )}

                    {r.objective && (
                      <p className="text-xs text-slate-300">
                        <strong className="text-slate-400">Objetivo:</strong> {r.objective}
                      </p>
                    )}

                    {r.assessment && (
                      <p className="text-xs text-slate-300">
                        <strong className="text-slate-400">Evaluación:</strong> {r.assessment}
                      </p>
                    )}

                    {r.plan && (
                      <p className="text-xs text-slate-300 whitespace-pre-line">
                        <strong className="text-slate-400">Plan:</strong> {r.plan}
                      </p>
                    )}

                    {r.prescriptions && r.prescriptions.length > 0 && (
                      <div className="p-3 rounded-xl bg-slate-900/80 border border-teal-500/20 space-y-1">
                        <span className="text-[11px] font-bold text-teal-300 flex items-center gap-1">
                          <Pill className="w-3.5 h-3.5" /> Medicación Indicada:
                        </span>
                        {r.prescriptions.map((pres, i) => (
                          <p key={i} className="text-xs text-slate-200">
                            • <strong>{pres.medication}</strong> ({pres.dosage}) - {pres.instructions}
                          </p>
                        ))}
                      </div>
                    )}

                    {r.labOrders && r.labOrders.length > 0 && (
                      <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
                        <span className="text-[11px] font-bold text-slate-300 block">
                          Estudios y Laboratorio Solicitados:
                        </span>
                        <p className="text-xs text-slate-400">{r.labOrders.join(' • ')}</p>
                      </div>
                    )}

                    {r.contentHash && (
                      <p className="text-[10px] text-slate-500 font-mono">
                        SHA-256: {r.contentHash.slice(0, 24)}... {r.authorName ? `• ${r.authorName}` : ''}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>

      {/* Modal Nuevo / Editar Paciente */}
      {patientModalMode && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="patient-modal-title"
        >
          <div className="glass-panel p-6 rounded-3xl max-w-lg w-full border border-slate-700 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 id="patient-modal-title" className="text-base font-bold text-white flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-teal-400" />
                {patientModalMode === 'edit' ? 'Editar Ficha de Paciente' : 'Registrar Nuevo Paciente'}
              </h3>
              <button
                type="button"
                aria-label="Cerrar modal de paciente"
                onClick={() => setPatientModalMode(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePatient} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Nombre Completo *</label>
                  <input
                    type="text"
                    required
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="Ej. Laura Giménez"
                    className="glass-input w-full px-3 py-2 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">DNI</label>
                  <input
                    type="text"
                    value={pDni}
                    onChange={(e) => setPDni(e.target.value)}
                    placeholder="Ej. 35.123.456"
                    className="glass-input w-full px-3 py-2 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Teléfono WhatsApp *</label>
                  <input
                    type="text"
                    required
                    value={pPhone}
                    onChange={(e) => setPPhone(e.target.value)}
                    placeholder="+549343..."
                    className="glass-input w-full px-3 py-2 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Fecha de Nacimiento</label>
                  <input
                    type="date"
                    value={pBirthDate}
                    onChange={(e) => setPBirthDate(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Obra Social / Prepaga</label>
                  <select
                    value={pInsurance}
                    onChange={(e) => setPInsurance(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded-xl"
                  >
                    {(config.acceptedInsurances.length > 0
                      ? config.acceptedInsurances
                      : ['Particular', 'OSDE', 'Swiss Medical', 'Galeno', 'Medifé', 'Omint', 'OSER']
                    ).map(ins => (
                      <option key={ins} value={ins}>{ins}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">N° Afiliado</label>
                  <input
                    type="text"
                    value={pInsuranceNum}
                    onChange={(e) => setPInsuranceNum(e.target.value)}
                    placeholder="Ej. 21-394810-02"
                    className="glass-input w-full px-3 py-2 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-rose-300 mb-1">Alergias Conocidas</label>
                <input
                  type="text"
                  value={pAllergies}
                  onChange={(e) => setPAllergies(e.target.value)}
                  placeholder="Ej. Penicilina, Sulfa, Ninguna conocida"
                  className="glass-input w-full px-3 py-2 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">Antecedentes Médicos</label>
                <textarea
                  rows={2}
                  value={pHistory}
                  onChange={(e) => setPHistory(e.target.value)}
                  placeholder="Ej. HTA tratada con Enalapril 10mg, Asma..."
                  className="glass-input w-full px-3 py-2 rounded-xl"
                />
              </div>

              <div className="p-3 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-2">
                <p className="font-bold text-teal-300 text-[11px]">Consentimiento Informado y Comunicaciones (Ley 25.326)</p>
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pConsentClinical}
                    onChange={(e) => setPConsentClinical(e.target.checked)}
                    className="accent-teal-500"
                  />
                  <span>Acepta tratamiento de datos clínicos para atención asistencial</span>
                </label>
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pConsentWhatsapp}
                    onChange={(e) => setPConsentWhatsapp(e.target.checked)}
                    className="accent-teal-500"
                  />
                  <span>Opt-in para recordatorios de turnos por WhatsApp</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPatientModalMode(null)}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-slate-300 hover:bg-slate-800 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingPatient}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-bold hover:from-teal-400 hover:to-emerald-400 disabled:opacity-60"
                >
                  {savingPatient ? 'Guardando...' : patientModalMode === 'edit' ? 'Guardar Cambios' : 'Registrar Paciente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
