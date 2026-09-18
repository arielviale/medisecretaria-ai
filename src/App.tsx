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
import { LoginView } from './components/LoginView';

import { DoctorConfig, Patient, Appointment, ClinicalRecord, WhatsAppMessage, AppointmentStatus } from './types';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabType>('agenda');
  const [isQrModalOpen, setIsQrModalOpen] = useState<boolean>(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => localStorage.getItem('medi_auth') === 'true');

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
  const [error, setError] = useState<string | null>(null);

  // Fetch initial data from backend API with automatic retry
  const fetchAllData = async (retries = 3) => {
    try {
      setError(null);
      const fetchJson = async (url: string) => {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${res.statusText || 'Error de conexión con el backend'}`);
        }
        return res.json();
      };

      const [configRes, patientsRes, apptsRes, recordsRes, msgsRes, statsRes] = await Promise.all([
        fetchJson('/api/config'),
        fetchJson('/api/patients'),
        fetchJson('/api/appointments'),
        fetchJson('/api/clinical-records'),
        fetchJson('/api/whatsapp/messages'),
        fetchJson('/api/stats')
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
    } catch (err: any) {
      console.error("Error al cargar datos del backend, intentos restantes:", retries, err);
      if (retries > 1) {
        // Reintentar en 1.5 segundos (útil cuando el servidor en Render se está despertando)
        await new Promise(r => setTimeout(r, 1500));
        return fetchAllData(retries - 1);
      }
      setError(err?.message || "No se pudo conectar con el servidor backend.");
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

  // Reset demo data to factory defaults
  const handleResetDemo = async () => {
    if (window.confirm("¿Estás seguro de que deseas reiniciar todos los turnos, conversaciones e historias clínicas de prueba a su estado inicial de fábrica?")) {
      try {
        setLoading(true);
        const res = await fetch('/api/reset-demo', { method: 'POST' });
        if (res.ok) {
          await fetchAllData();
        }
      } catch (err) {
        console.error("Error al reiniciar datos demo:", err);
      } finally {
        setLoading(false);
      }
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

  const handleLoginSuccess = () => {
    localStorage.setItem('medi_auth', 'true');
    setIsAuthenticated(true);
  };

  const handleLogout = () => {
    localStorage.removeItem('medi_auth');
    setIsAuthenticated(false);
  };

  if (!isAuthenticated) {
    return <LoginView onLoginSuccess={handleLoginSuccess} />;
  }

  if (loading) {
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

  if (error || !config) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-red-500/30 rounded-2xl p-6 text-center space-y-4 shadow-xl">
          <div className="w-12 h-12 rounded-2xl bg-red-500/20 text-red-400 flex items-center justify-center mx-auto text-xl font-bold">
            ⚠️
          </div>
          <h2 className="text-lg font-bold text-white">Error de conexión con el Backend</h2>
          <p className="text-sm text-slate-400">
            {error || "El servidor backend no entregó la configuración esperada."}
          </p>
          <div className="bg-slate-950 p-3 rounded-lg text-left text-xs font-mono text-slate-300 border border-slate-800">
            <p className="text-slate-400 mb-1">// Para resolverlo, ejecuta en la terminal:</p>
            <p className="text-teal-400 font-bold">npm run start</p>
            <p className="text-slate-400 mt-1 text-[11px]">Esto iniciará tanto el Frontend Vite como el Backend Express en el puerto 3001.</p>
          </div>
          <button
            onClick={() => {
              setLoading(true);
              fetchAllData();
            }}
            className="w-full py-2.5 px-4 bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold rounded-xl transition text-sm"
          >
            Reintentar Conexión
          </button>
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
        onLogout={handleLogout}
        onResetDemo={handleResetDemo}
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
              acceptedInsurances={config?.acceptedInsurances}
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
              onResetDemo={handleResetDemo}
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
