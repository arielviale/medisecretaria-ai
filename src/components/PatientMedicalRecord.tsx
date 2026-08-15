import React, { useState } from 'react';
import { User, Phone, ShieldCheck, FileText, Plus, Sparkles, Printer, AlertTriangle, Pill, Stethoscope, Search, Download } from 'lucide-react';
import jsPDF from 'jspdf';
import { Patient, ClinicalRecord, DoctorConfig, Prescription } from '../types';

interface PatientMedicalRecordProps {
  patients: Patient[];
  records: ClinicalRecord[];
  config: DoctorConfig;
  selectedPatientId?: string;
  onSelectPatient: (id: string) => void;
  onCreateRecord: (record: Omit<ClinicalRecord, 'id'>) => void;
}

export const PatientMedicalRecord: React.FC<PatientMedicalRecordProps> = ({
  patients,
  records,
  config,
  selectedPatientId,
  onSelectPatient,
  onCreateRecord
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [showNewRecordForm, setShowNewRecordForm] = useState(false);

  // New Clinical Note Form state
  const [diagnosis, setDiagnosis] = useState('');
  const [diagnosisCode, setDiagnosisCode] = useState('');
  const [subjective, setSubjective] = useState('');
  const [objective, setObjective] = useState('');
  const [assessment, setAssessment] = useState('');
  const [plan, setPlan] = useState('');

  // Prescription Form state
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([
    { medication: '', dosage: '', instructions: '' }
  ]);
  const [labOrders, setLabOrders] = useState<string>('');

  const filteredPatients = patients.filter(p =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.dni.includes(searchTerm) ||
    p.insuranceProvider.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const activePatient = patients.find(p => p.id === selectedPatientId) || patients[0];
  const patientRecords = activePatient ? records.filter(r => r.patientId === activePatient.id) : [];

  const handleAddPrescription = () => {
    setPrescriptions([...prescriptions, { medication: '', dosage: '', instructions: '' }]);
  };

  const handleRemovePrescription = (index: number) => {
    setPrescriptions(prescriptions.filter((_, i) => i !== index));
  };

  const handleSaveRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePatient || !diagnosis) return;

    const validPrescriptions = prescriptions.filter(p => p.medication.trim() !== '');
    const validLabs = labOrders.split('\n').map(l => l.trim()).filter(l => l.length > 0);

    onCreateRecord({
      patientId: activePatient.id,
      date: new Date().toISOString().split('T')[0],
      diagnosis,
      diagnosisCode,
      subjective,
      objective,
      assessment,
      plan,
      prescriptions: validPrescriptions,
      labOrders: validLabs
    });

    setShowNewRecordForm(false);
    setDiagnosis('');
    setDiagnosisCode('');
    setSubjective('');
    setObjective('');
    setAssessment('');
    setPlan('');
    setPrescriptions([{ medication: '', dosage: '', instructions: '' }]);
    setLabOrders('');
  };

  // Generador de Receta Profesional PDF en cliente
  const exportPrescriptionPDF = (record?: ClinicalRecord) => {
    if (!activePatient) return;

    const doc = new jsPDF();
    const activePrescriptions = record ? record.prescriptions : prescriptions.filter(p => p.medication.trim() !== '');
    const activeLabs = record ? record.labOrders : labOrders.split('\n').filter(l => l.trim() !== '');

    // Layout Header
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(0, 0, 210, 40, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text(config.doctorName, 15, 18);

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`${config.specialty} | ${config.licenseNumber}`, 15, 26);
    doc.text(`Consultorio: ${config.consultoryAddress} - Tel: ${config.consultoryPhone}`, 15, 33);

    // Patient Info Box
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(15, 48, 180, 28, 3, 3, 'FD');

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(`Paciente: ${activePatient.name}`, 20, 56);
    doc.text(`DNI: ${activePatient.dni || "N/A"}`, 120, 56);

    doc.setFont('helvetica', 'normal');
    doc.text(`Obra Social / Prepaga: ${activePatient.insuranceProvider} (${activePatient.insuranceNumber || "-"})`, 20, 64);
    doc.text(`Fecha: ${new Date().toLocaleDateString('es-AR')}`, 120, 64);

    doc.text(`Alergias: ${activePatient.allergies || "Ninguna declarada"}`, 20, 71);

    let yPos = 88;

    // Prescriptions Section
    if (activePrescriptions.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(13, 148, 136); // teal-600
      doc.text("RECETA MÉDICA / PRESCRIPCIÓN", 15, yPos);
      doc.line(15, yPos + 2, 195, yPos + 2);

      yPos += 12;

      activePrescriptions.forEach((item, idx) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text(`${idx + 1}. ${item.medication}`, 20, yPos);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(71, 85, 105);
        doc.text(`   Dosis: ${item.dosage} | Indicaciones: ${item.instructions}`, 20, yPos + 6);

        yPos += 16;
      });

      yPos += 5;
    }

    // Lab Orders Section
    if (activeLabs.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(13, 148, 136);
      doc.text("SOLICITUD DE ESTUDIOS Y LABORATORIO", 15, yPos);
      doc.line(15, yPos + 2, 195, yPos + 2);

      yPos += 12;

      activeLabs.forEach((lab, idx) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(15, 23, 42);
        doc.text(`• ${lab}`, 20, yPos);
        yPos += 8;
      });

      yPos += 10;
    }

    // Doctor Signature Box
    doc.setDrawColor(203, 213, 225);
    doc.line(130, 250, 190, 250);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`Firma y Sello del Médico`, 140, 256);
    doc.setFont('helvetica', 'normal');
    doc.text(config.doctorName, 142, 261);
    doc.text(config.licenseNumber, 145, 266);

    doc.save(`Receta_${activePatient.name.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  const exportFullHistoryPDF = () => {
    if (!activePatient) return;
    const doc = new jsPDF();

    // Header
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(`HISTORIA CLINICA - ${config.doctorName.toUpperCase()}`, 15, 18);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`${config.specialty} | M.N. ${config.licenseNumber}`, 15, 26);
    doc.text(`Fecha Emisión: ${new Date().toLocaleDateString('es-AR')}`, 15, 33);

    // Patient Info
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(15, 48, 180, 32, 3, 3, 'FD');
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(`Paciente: ${activePatient.name}`, 20, 56);
    doc.text(`DNI: ${activePatient.dni || "N/A"}`, 120, 56);
    doc.setFont('helvetica', 'normal');
    doc.text(`Cobertura: ${activePatient.insuranceProvider} (${activePatient.insuranceNumber || "-"})`, 20, 63);
    doc.text(`Tel: ${activePatient.phone}`, 120, 63);
    doc.text(`Alergias: ${activePatient.allergies || "Sin alergias declaradas"}`, 20, 70);

    let yPos = 90;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(13, 148, 136);
    doc.text("REGISTRO EVOLUTIVO CLINICO", 15, yPos);
    doc.line(15, yPos + 2, 195, yPos + 2);
    yPos += 10;

    if (patientRecords.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text("Sin consultas registradas hasta la fecha.", 20, yPos);
    } else {
      patientRecords.forEach((r, idx) => {
        if (yPos > 240) {
          doc.addPage();
          yPos = 20;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text(`${idx + 1}. Fecha: ${r.date} - Diagnóstico: ${r.diagnosis}`, 20, yPos);
        yPos += 6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(71, 85, 105);
        if (r.subjective) { doc.text(`   Anamnesis: ${r.subjective}`, 20, yPos); yPos += 6; }
        if (r.objective) { doc.text(`   Examen Físico: ${r.objective}`, 20, yPos); yPos += 6; }
        if (r.prescriptions && r.prescriptions.length > 0) {
          doc.text(`   Prescripción: ${r.prescriptions.map(p => p.medication + ' (' + p.dosage + ')').join(', ')}`, 20, yPos);
          yPos += 6;
        }
        yPos += 6;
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
            <User className="w-4 h-4 text-teal-400" /> Pacientes Registrados
          </h2>
          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300">
            {patients.length}
          </span>
        </div>

        {/* Search Bar */}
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

        {/* Patients List */}
        <div className="space-y-2 overflow-y-auto max-h-[600px] pr-1">
          {filteredPatients.map(p => {
            const isSelected = p.id === activePatient?.id;
            return (
              <button
                key={p.id}
                onClick={() => onSelectPatient(p.id)}
                className={`w-full p-3 rounded-2xl text-left transition-all border ${
                  isSelected
                    ? 'bg-slate-800/90 border-teal-500/50 shadow-md shadow-teal-500/5'
                    : 'bg-slate-900/40 border-slate-800/80 hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-white">{p.name}</h3>
                  <span className="text-[10px] font-bold text-teal-400 bg-teal-500/10 px-2 py-0.5 rounded-full">
                    {p.insuranceProvider}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1">
                  <span>DNI: {p.dni || "N/A"}</span>
                  <span>•</span>
                  <span>{p.phone}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Patient Profile & Health Record Detail */}
      <div className="lg:col-span-8 space-y-6">
        {activePatient && (
          <>
            {/* Patient Header Card */}
            <div className="glass-panel p-6 rounded-3xl border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 flex items-center justify-center font-extrabold text-xl text-slate-950 shadow-lg shadow-teal-500/20">
                  {activePatient.name.charAt(0)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-extrabold text-white">{activePatient.name}</h2>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/30">
                      {activePatient.insuranceProvider}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-400 mt-1 flex-wrap">
                    <span>DNI: <strong>{activePatient.dni}</strong></span>
                    <span>•</span>
                    <span>Afiliado N°: {activePatient.insuranceNumber || "-"}</span>
                    <span>•</span>
                    <span>Teléfono: {activePatient.phone}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end md:self-center flex-wrap">
                <button
                  onClick={exportFullHistoryPDF}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-teal-300 border border-slate-700 font-semibold text-xs transition-all"
                  title="Exportar Historia Clínica Completa en PDF"
                >
                  <Download className="w-4 h-4 text-teal-400" /> Exportar HC PDF
                </button>
                <button
                  onClick={() => setShowNewRecordForm(!showNewRecordForm)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-bold text-xs shadow-md shadow-teal-500/20 hover:from-teal-400 hover:to-emerald-400 transition-all"
                >
                  <Plus className="w-4 h-4 stroke-[3]" /> Nueva Consulta / Receta
                </button>
              </div>
            </div>

            {/* Medical Alerts Pill */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-2xl bg-rose-950/20 border border-rose-500/30 flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                <div>
                  <span className="font-bold text-rose-300">Alergias Registradas:</span>
                  <p className="text-slate-200 font-medium">{activePatient.allergies || "Ninguna conocida"}</p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center gap-3">
                <Stethoscope className="w-5 h-5 text-teal-400 shrink-0" />
                <div>
                  <span className="font-bold text-slate-300">Antecedentes Médicos:</span>
                  <p className="text-slate-200 font-medium">{activePatient.medicalHistory || "Sin antecedentes patológicos"}</p>
                </div>
              </div>
            </div>

            {/* Form for New Clinical Consultation / Prescription */}
            {showNewRecordForm && (
              <form onSubmit={handleSaveRecord} className="glass-panel p-6 rounded-3xl border border-teal-500/40 space-y-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h3 className="text-sm font-bold text-teal-300 flex items-center gap-2">
                    <FileText className="w-4 h-4" /> Registrar Nueva Consulta Médica y Emitir Receta
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowNewRecordForm(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">Diagnóstico (CIE-10)</label>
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

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Subjetivo (Anamnesis / Motivo)</label>
                  <textarea
                    rows={2}
                    placeholder="Refiere cefalea, tos seca de 3 días de evolución..."
                    value={subjective}
                    onChange={(e) => setSubjective(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Objetivo (Examen Físico / Signos Vitales)</label>
                  <textarea
                    rows={2}
                    placeholder="TA 120/80 mmHg, FC 72 lpm, T° 36.6°C, auscultación limpia..."
                    value={objective}
                    onChange={(e) => setObjective(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                  />
                </div>

                {/* Prescriptions Form Table */}
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-teal-300 flex items-center gap-1.5">
                      <Pill className="w-4 h-4" /> Receta de Medicamentos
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
                          onChange={(e) => {
                            const updated = [...prescriptions];
                            updated[idx].medication = e.target.value;
                            setPrescriptions(updated);
                          }}
                          className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
                        />
                      </div>
                      <div className="col-span-3">
                        <input
                          type="text"
                          placeholder="Dosis (Ej. 1 comp c/12h)"
                          value={p.dosage}
                          onChange={(e) => {
                            const updated = [...prescriptions];
                            updated[idx].dosage = e.target.value;
                            setPrescriptions(updated);
                          }}
                          className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
                        />
                      </div>
                      <div className="col-span-3">
                        <input
                          type="text"
                          placeholder="Indicaciones (Ej. Por 7 días)"
                          value={p.instructions}
                          onChange={(e) => {
                            const updated = [...prescriptions];
                            updated[idx].instructions = e.target.value;
                            setPrescriptions(updated);
                          }}
                          className="glass-input w-full px-2.5 py-1.5 rounded-lg text-xs"
                        />
                      </div>
                      <div className="col-span-1 text-center">
                        {prescriptions.length > 1 && (
                          <button
                            type="button"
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
                    placeholder="Hemograma completo&#10;Rx de Tórax Frente y Perfil"
                    value={labOrders}
                    onChange={(e) => setLabOrders(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded-xl focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => exportPrescriptionPDF()}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-teal-300 border border-teal-500/30 hover:bg-slate-700 font-semibold"
                  >
                    <Download className="w-4 h-4" /> Exportar Receta PDF
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-bold hover:from-teal-400 hover:to-emerald-400"
                  >
                    Guardar Ficha Médica
                  </button>
                </div>
              </form>
            )}

            {/* Past Consultations Timeline */}
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-teal-400" /> Historial de Consultas Atendidas
              </h3>

              {patientRecords.length === 0 ? (
                <div className="glass-panel p-8 rounded-2xl text-center text-xs text-slate-400">
                  Sin registros clínicos previos guardados para este paciente.
                </div>
              ) : (
                patientRecords.map((r) => (
                  <div key={r.id} className="glass-panel p-5 rounded-2xl border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm text-teal-300">{r.diagnosis}</span>
                        {r.diagnosisCode && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                            CIE-10: {r.diagnosisCode}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400 font-medium">{r.date}</span>
                        <button
                          onClick={() => exportPrescriptionPDF(r)}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-teal-400 border border-slate-700"
                          title="Descargar Receta en PDF"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {r.subjective && (
                      <p className="text-xs text-slate-300">
                        <strong className="text-slate-400">Anamnesis:</strong> {r.subjective}
                      </p>
                    )}

                    {r.objective && (
                      <p className="text-xs text-slate-300">
                        <strong className="text-slate-400">Examen Físico:</strong> {r.objective}
                      </p>
                    )}

                    {r.prescriptions && r.prescriptions.length > 0 && (
                      <div className="p-3 rounded-xl bg-slate-900/80 border border-teal-500/20 space-y-1">
                        <span className="text-[11px] font-bold text-teal-300 flex items-center gap-1">
                          <Pill className="w-3.5 h-3.5" /> Medicación Prescripta:
                        </span>
                        {r.prescriptions.map((pres, i) => (
                          <p key={i} className="text-xs text-slate-200">
                            • <strong>{pres.medication}</strong> ({pres.dosage}) - {pres.instructions}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
