import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { Sidebar, TabType } from './components/Sidebar';
import { AgendaView } from './components/AgendaView';
import { WhatsAppSimulator } from './components/WhatsAppSimulator';
import { PatientMedicalRecord } from './components/PatientMedicalRecord';
import { AiClinicalAssistant } from './components/AiClinicalAssistant';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';
import { WhatsAppQrModal } from './components/WhatsAppQrModal';

import { DoctorConfig, Patient, Appointment, ClinicalRecord, WhatsAppMessage, AppointmentStatus } from './types';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabType>('agenda');
  const [isQrModalOpen, setIsQrModalOpen] = useState<boolean>(false);

  // App Data States
  const [config, setConfig] = useState<DoctorConfig | null>(null);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [records, setRecords] = useState<ClinicalRecord[]>([]);
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [insuranceData, setInsuranceData] = useState<{ name: string; value: number }[]>([]);

  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [activeWhatsAppPhone, setActiveWhatsAppPhone] = useState<string>('+5491168124490');
  const [loading, setLoading] = useState<boolean>(true);

  // Fetch initial data from backend API
  const fetchAllData = async () => {
    try {
      const [configRes, patientsRes, apptsRes, recordsRes, msgsRes, statsRes] = await Promise.all([
        fetch('/api/config').then(r => r.json()),
        fetch('/api/patients').then(r => r.json()),
        fetch('/api/appointments').then(r => r.json()),
        fetch('/api/clinical-records').then(r => r.json()),
        fetch('/api/whatsapp/messages').then(r => r.json()),
        fetch('/api/stats').then(r => r.json())
      ]);

      setConfig(configRes);
      setPatients(patientsRes);
      setAppointments(apptsRes);
      setRecords(recordsRes);
      setMessages(msgsRes);
      setInsuranceData(statsRes.insuranceData || []);

      if (patientsRes.length > 0 && !selectedPatientId) {
        setSelectedPatientId(patientsRes[0].id);
      }

      setLoading(false);
    } catch (err) {
      console.error("Error al cargar datos del backend:", err);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  // Update appointment status
  const handleUpdateStatus = async (id: string, status: AppointmentStatus) => {
    try {
      const res = await fetch(`/api/appointments/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (res.ok) {
        fetchAllData();
      }
    } catch (err) {
      console.error("Error al actualizar estado del turno:", err);
    }
  };

  // Create manual appointment
  const handleCreateAppointment = async (apptData: Partial<Appointment>) => {
    try {
      const res = await fetch('/api/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apptData)
      });
      if (res.ok) {
        fetchAllData();
      }
    } catch (err) {
      console.error("Error al crear turno:", err);
    }
  };

  // Process message in WhatsApp Simulator
  const handleSendMessage = async (phone: string, text: string, name?: string) => {
    try {
      const res = await fetch('/api/whatsapp/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientPhone: phone, patientName: name, text })
      });
      if (res.ok) {
        fetchAllData();
      }
    } catch (err) {
      console.error("Error al procesar chat de WhatsApp:", err);
    }
  };

  // Doctor direct manual reply on WhatsApp
  const handleSendDoctorReply = async (phone: string, text: string) => {
    try {
      const res = await fetch('/api/whatsapp/doctor-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientPhone: phone, text })
      });
      if (res.ok) {
        fetchAllData();
      }
    } catch (err) {
      console.error("Error al enviar respuesta del médico:", err);
    }
  };

  // Create clinical record
  const handleCreateRecord = async (record: Omit<ClinicalRecord, 'id'>) => {
    try {
      const res = await fetch('/api/clinical-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record)
      });
      if (res.ok) {
        fetchAllData();
      }
    } catch (err) {
      console.error("Error al crear ficha médica:", err);
    }
  };

  // Save config
  const handleSaveConfig = async (updatedConfig: DoctorConfig) => {
    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedConfig)
      });
      if (res.ok) {
        const data = await res.json();
        setConfig(data);
      }
    } catch (err) {
      console.error("Error al guardar configuración:", err);
    }
  };

  const [draftWhatsAppText, setDraftWhatsAppText] = useState<string>('');
  const [whatsappInitialMode, setWhatsappInitialMode] = useState<'patient' | 'doctor'>('doctor');

  // Navigation helpers
  const handleOpenPatientRecord = (patientId: string) => {
    setSelectedPatientId(patientId);
    setActiveTab('patients');
  };

  const handleOpenWhatsApp = (phone: string, text?: string, mode: 'patient' | 'doctor' = 'doctor') => {
    setActiveWhatsAppPhone(phone);
    if (text !== undefined) {
      setDraftWhatsAppText(text);
    }
    setWhatsappInitialMode(mode);
    setActiveTab('whatsapp');
  };

  if (loading || !config) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-teal-500/20 border border-teal-500/40 text-teal-400 flex items-center justify-center mx-auto animate-bounce">
            🩺
          </div>
          <p className="text-sm font-bold text-slate-300">Cargando MediSecretaria AI Commercial Pro...</p>
        </div>
      </div>
    );
  }

  const todayStr = new Date().toISOString().split('T')[0];
  const todayApptsCount = appointments.filter(a => a.date === todayStr && a.status !== 'cancelled').length;
  const triagesCount = appointments.filter(a => a.triageSummary && a.triageSummary.symptoms !== 'Pendiente de triaje en conversación').length;

  return (
    <div className="min-h-screen flex flex-col bg-[#090d16] text-slate-100 selection:bg-teal-500 selection:text-slate-950">
      <Header
        config={config}
        todayApptsCount={todayApptsCount}
        triagesCount={triagesCount}
        onOpenQrModal={() => setIsQrModalOpen(true)}
      />

      <div className="flex-1 flex flex-col md:flex-row">
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          unreadCount={messages.length}
        />

        <main className="flex-1 p-4 md:p-8 overflow-y-auto max-w-7xl mx-auto w-full">
          {activeTab === 'agenda' && (
            <AgendaView
              appointments={appointments}
              patients={patients}
              onUpdateStatus={handleUpdateStatus}
              onOpenPatientRecord={handleOpenPatientRecord}
              onOpenWhatsApp={handleOpenWhatsApp}
              onCreateAppointment={handleCreateAppointment}
            />
          )}

          {activeTab === 'whatsapp' && (
            <WhatsAppSimulator
              messages={messages}
              patients={patients}
              config={config}
              activePhone={activeWhatsAppPhone}
              setActivePhone={setActiveWhatsAppPhone}
              onSendMessage={handleSendMessage}
              onSendDoctorReply={handleSendDoctorReply}
              draftText={draftWhatsAppText}
              setDraftText={setDraftWhatsAppText}
              initialMode={whatsappInitialMode}
            />
          )}

          {activeTab === 'patients' && (
            <PatientMedicalRecord
              patients={patients}
              records={records}
              config={config}
              selectedPatientId={selectedPatientId}
              onSelectPatient={setSelectedPatientId}
              onCreateRecord={handleCreateRecord}
            />
          )}

          {activeTab === 'ai_assistant' && (
            <AiClinicalAssistant
              patients={patients}
              appointments={appointments}
              config={config}
              onSendWhatsApp={handleOpenWhatsApp}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsView
              appointments={appointments}
              patients={patients}
              config={config}
              insuranceData={insuranceData}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              config={config}
              onSaveConfig={handleSaveConfig}
              onOpenQrModal={() => setIsQrModalOpen(true)}
            />
          )}
        </main>
      </div>

      {/* Modal Vincular WhatsApp Business QR */}
      <WhatsAppQrModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        doctorPhone={config.consultoryPhone}
      />
    </div>
  );
};

export default App;
