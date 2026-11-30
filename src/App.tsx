import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { Header } from './components/Header';
import { Sidebar, TabType } from './components/Sidebar';
import { WhatsAppQrModal } from './components/WhatsAppQrModal';
import { LoginView } from './components/LoginView';
import { ToastContainer, ToastItem, ToastType } from './components/ToastContainer';
import { ConfirmDialog } from './components/ConfirmDialog';

import {
  DoctorConfig,
  Patient,
  Appointment,
  ClinicalRecord,
  WhatsAppMessage,
  AppointmentStatus,
  StatsSummary,
  AuthUser,
  SystemCapabilities
} from './types';
import { getTodayDateStr } from './utils/dateTime';
import { apiFetch } from './utils/api';
import { parseRouteFromLocation, pushRoute } from './utils/router';

// Lazy loading de módulos para mantener bundle inicial liviano (< 500 kB)
const AgendaView = lazy(() => import('./components/AgendaView').then(m => ({ default: m.AgendaView })));
const WhatsAppSimulator = lazy(() => import('./components/WhatsAppSimulator').then(m => ({ default: m.WhatsAppSimulator })));
const PatientMedicalRecord = lazy(() => import('./components/PatientMedicalRecord').then(m => ({ default: m.PatientMedicalRecord })));
const AiClinicalAssistant = lazy(() => import('./components/AiClinicalAssistant').then(m => ({ default: m.AiClinicalAssistant })));
const AnalyticsView = lazy(() => import('./components/AnalyticsView').then(m => ({ default: m.AnalyticsView })));
const SettingsView = lazy(() => import('./components/SettingsView').then(m => ({ default: m.SettingsView })));

const ViewFallback: React.FC = () => (
  <div className="glass-panel rounded-3xl p-8 border border-slate-800 space-y-4 animate-pulse">
    <div className="h-6 w-48 bg-slate-800 rounded-xl" />
    <div className="h-24 bg-slate-900 rounded-2xl" />
    <div className="h-24 bg-slate-900 rounded-2xl" />
  </div>
);

export const App: React.FC = () => {
  const initialRoute = parseRouteFromLocation();
  const [activeTab, setActiveTabState] = useState<TabType>(initialRoute.tab);
  const [isQrModalOpen, setIsQrModalOpen] = useState<boolean>(false);
  const [isResetDialogOpen, setIsResetDialogOpen] = useState<boolean>(false);

  const [checkingAuth, setCheckingAuth] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [systemInfo, setSystemInfo] = useState<SystemCapabilities | null>(null);

  // App Data States
  const [config, setConfig] = useState<DoctorConfig | null>(null);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [records, setRecords] = useState<ClinicalRecord[]>([]);
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [stats, setStats] = useState<StatsSummary | null>(null);

  const [selectedPatientId, setSelectedPatientIdState] = useState<string>(initialRoute.patientId || '');
  const [activeWhatsAppPhone, setActiveWhatsAppPhone] = useState<string>('+5491168124490');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [lastSeenPatientMsgIds, setLastSeenPatientMsgIds] = useState<Set<string>>(() => new Set());
  const initializedSeenRef = useRef<boolean>(false);

  const [draftWhatsAppText, setDraftWhatsAppText] = useState<string>('');
  const [whatsappInitialMode, setWhatsappInitialMode] = useState<'patient' | 'doctor'>('doctor');

  const setActiveTab = useCallback((tab: TabType) => {
    setActiveTabState(tab);
    pushRoute({ tab, patientId: tab === 'patients' ? selectedPatientId : undefined });
  }, [selectedPatientId]);

  const setSelectedPatientId = useCallback((id: string) => {
    setSelectedPatientIdState(id);
    if (activeTab === 'patients') {
      pushRoute({ tab: 'patients', patientId: id });
    }
  }, [activeTab]);

  // Escuchar navegación del navegador (Atrás / Adelante)
  useEffect(() => {
    const onPopState = () => {
      const next = parseRouteFromLocation();
      setActiveTabState(next.tab);
      if (next.patientId) {
        setSelectedPatientIdState(next.patientId);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const addToast = useCallback((type: ToastType, message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts(prev => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const resetSensitiveState = useCallback(() => {
    setIsAuthenticated(false);
    setAuthUser(null);
    setConfig(null);
    setPatients([]);
    setAppointments([]);
    setRecords([]);
    setMessages([]);
    setStats(null);
    setSelectedPatientIdState('');
    setError(null);
    initializedSeenRef.current = false;
  }, []);

  const handleSessionExpired = useCallback(() => {
    resetSensitiveState();
    addToast('warning', 'Tu sesión expiró. Por favor iniciá sesión nuevamente.');
  }, [resetSensitiveState, addToast]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch('/api/auth/me');
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json();
          setAuthUser(data.user);
          setSystemInfo(data.system || null);
          setIsAuthenticated(true);
        } else {
          setIsAuthenticated(false);
        }
      } catch {
        if (!cancelled) {
          setIsAuthenticated(false);
        }
      } finally {
        if (!cancelled) setCheckingAuth(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const fetchAllData = useCallback(async (retries = 3) => {
    try {
      setError(null);
      const fetchJson = async (url: string) => {
        const res = await apiFetch(url);
        if (res.status === 401) {
          throw new Error('UNAUTHORIZED');
        }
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
      setStats(statsRes);

      if (!initializedSeenRef.current) {
        initializedSeenRef.current = true;
        const patientIds = (msgsRes as WhatsAppMessage[])
          .filter(m => m.sender === 'patient')
          .map(m => m.id);
        setLastSeenPatientMsgIds(new Set(patientIds));
      }

      setSelectedPatientIdState(prev => {
        if (prev && (patientsRes as Patient[]).some(p => p.id === prev)) return prev;
        return patientsRes.length > 0 ? patientsRes[0].id : '';
      });

      setLoading(false);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED') {
        handleSessionExpired();
        setLoading(false);
        return;
      }
      if (retries > 1) {
        await new Promise(r => setTimeout(r, 1500));
        return fetchAllData(retries - 1);
      }
      const message = err instanceof Error ? err.message : 'No se pudo conectar con el servidor backend.';
      setError(message);
      setLoading(false);
    }
  }, [handleSessionExpired]);

  useEffect(() => {
    if (isAuthenticated) {
      setLoading(true);
      fetchAllData();
    }
  }, [isAuthenticated, fetchAllData]);

  useEffect(() => {
    if (activeTab === 'whatsapp' && messages.length > 0) {
      const ids = messages.filter(m => m.sender === 'patient').map(m => m.id);
      setLastSeenPatientMsgIds(new Set(ids));
    }
  }, [activeTab, messages]);

  const unreadCount = activeTab === 'whatsapp'
    ? 0
    : messages.filter(m => m.sender === 'patient' && !lastSeenPatientMsgIds.has(m.id)).length;

  const parseErrorResponse = async (res: Response, fallback: string): Promise<string> => {
    if (res.status === 401) {
      handleSessionExpired();
      return 'Sesión expirada.';
    }
    try {
      const body = await res.json();
      return body?.error || fallback;
    } catch {
      return fallback;
    }
  };

  const handleUpdateStatus = async (id: string, status: AppointmentStatus): Promise<boolean> => {
    try {
      const res = await apiFetch(`/api/appointments/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (!res.ok) {
        addToast('error', await parseErrorResponse(res, 'No se pudo actualizar el estado del turno.'));
        return false;
      }
      await fetchAllData(1);
      addToast('success', 'Estado del turno actualizado.');
      return true;
    } catch {
      addToast('error', 'Error de red al actualizar el turno.');
      return false;
    }
  };

  const handleCreateAppointment = async (apptData: Partial<Appointment>): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await apiFetch('/api/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apptData)
      });
      if (!res.ok) {
        const msg = await parseErrorResponse(res, 'No se pudo crear el turno.');
        addToast('error', msg);
        return { ok: false, error: msg };
      }
      await fetchAllData(1);
      addToast('success', 'Turno agendado correctamente.');
      return { ok: true };
    } catch {
      const msg = 'Error de red al crear el turno.';
      addToast('error', msg);
      return { ok: false, error: msg };
    }
  };

  const handleCreatePatient = async (patientData: Omit<Patient, 'id' | 'clinicId' | 'createdAt'>): Promise<Patient | null> => {
    try {
      const res = await apiFetch('/api/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patientData)
      });
      if (!res.ok) {
        addToast('error', await parseErrorResponse(res, 'No se pudo registrar el paciente.'));
        return null;
      }
      const created: Patient = await res.json();
      await fetchAllData(1);
      setSelectedPatientId(created.id);
      addToast('success', `Paciente ${created.name} registrado.`);
      return created;
    } catch {
      addToast('error', 'Error de red al crear el paciente.');
      return null;
    }
  };

  const handleUpdatePatient = async (id: string, patientData: Partial<Patient>): Promise<Patient | null> => {
    try {
      const res = await apiFetch(`/api/patients/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patientData)
      });
      if (!res.ok) {
        addToast('error', await parseErrorResponse(res, 'No se pudo actualizar el paciente.'));
        return null;
      }
      const updated: Patient = await res.json();
      await fetchAllData(1);
      addToast('success', `Datos de ${updated.name} actualizados.`);
      return updated;
    } catch {
      addToast('error', 'Error de red al actualizar el paciente.');
      return null;
    }
  };

  const handleSendMessage = async (phone: string, text: string, name?: string) => {
    try {
      const res = await apiFetch('/api/whatsapp/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientPhone: phone, patientName: name, text })
      });
      if (!res.ok) {
        addToast('error', await parseErrorResponse(res, 'Error al procesar el mensaje en el simulador.'));
        return;
      }
      const data = await res.json();
      if (data.botActive === false) {
        addToast('warning', 'El bot de WhatsApp está pausado en Configuración. El mensaje quedó registrado para respuesta manual.');
      }
      await fetchAllData(1);
    } catch {
      addToast('error', 'Error de conexión al enviar mensaje de WhatsApp.');
    }
  };

  const handleSendDoctorReply = async (phone: string, text: string) => {
    try {
      const res = await apiFetch('/api/whatsapp/doctor-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientPhone: phone, text })
      });
      if (!res.ok) {
        addToast('error', await parseErrorResponse(res, 'No se pudo enviar la respuesta del médico.'));
        return;
      }
      await fetchAllData(1);
    } catch {
      addToast('error', 'Error de red al enviar la respuesta del médico.');
    }
  };

  const handleCreateRecord = async (
    record: Omit<ClinicalRecord, 'id' | 'clinicId' | 'folioNumber' | 'contentHash' | 'createdAt'>
  ): Promise<boolean> => {
    try {
      const res = await apiFetch('/api/clinical-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record)
      });
      if (!res.ok) {
        addToast('error', await parseErrorResponse(res, 'No se pudo guardar la evolución clínica.'));
        return false;
      }
      await fetchAllData(1);
      addToast('success', 'Consulta médica guardada en Historia Clínica.');
      return true;
    } catch {
      addToast('error', 'Error de red al guardar la evolución clínica.');
      return false;
    }
  };

  const handleSaveConfig = async (updatedConfig: DoctorConfig): Promise<boolean> => {
    try {
      const res = await apiFetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedConfig)
      });
      if (!res.ok) {
        addToast('error', await parseErrorResponse(res, 'No se pudo guardar la configuración.'));
        return false;
      }
      const data = await res.json();
      setConfig(data);
      addToast('success', 'Configuración del consultorio actualizada.');
      return true;
    } catch {
      addToast('error', 'Error de red al guardar la configuración.');
      return false;
    }
  };

  const confirmResetDemo = async () => {
    setIsResetDialogOpen(false);
    try {
      setLoading(true);
      const res = await apiFetch('/api/reset-demo', { method: 'POST' });
      if (!res.ok) {
        addToast('error', await parseErrorResponse(res, 'No se pudieron reiniciar los datos de prueba.'));
        return;
      }
      initializedSeenRef.current = false;
      await fetchAllData(1);
      addToast('success', 'Datos de demostración restablecidos al estado inicial.');
    } catch {
      addToast('error', 'Error de red al reiniciar los datos de prueba.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenPatientRecord = (patientId: string) => {
    if (patientId) {
      setSelectedPatientIdState(patientId);
      pushRoute({ tab: 'patients', patientId });
    } else {
      pushRoute({ tab: 'patients' });
    }
    setActiveTabState('patients');
  };

  const handleOpenWhatsApp = (phone: string, text?: string, mode: 'patient' | 'doctor' = 'doctor') => {
    setActiveWhatsAppPhone(phone);
    if (text !== undefined) {
      setDraftWhatsAppText(text);
    }
    setWhatsappInitialMode(mode);
    setActiveTab('whatsapp');
  };

  const handleLoginSuccess = (user: AuthUser, system?: SystemCapabilities) => {
    setAuthUser(user);
    if (system) setSystemInfo(system);
    setIsAuthenticated(true);
    setActiveTab('agenda');
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      resetSensitiveState();
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-teal-500/20 border border-teal-500/40 text-teal-400 flex items-center justify-center mx-auto animate-pulse">
            🩺
          </div>
          <p className="text-sm font-bold text-slate-300">Verificando sesión segura...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <LoginView onLoginSuccess={handleLoginSuccess} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-teal-500/20 border border-teal-500/40 text-teal-400 flex items-center justify-center mx-auto animate-bounce">
            🩺
          </div>
          <p className="text-sm font-bold text-slate-300">Cargando MediSecretaria AI Pro...</p>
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
            {error || 'El servidor backend no entregó la configuración esperada.'}
          </p>
          <div className="bg-slate-950 p-3 rounded-lg text-left text-xs font-mono text-slate-300 border border-slate-800">
            <p className="text-slate-400 mb-1">// Para desarrollo local, ejecutá en la terminal:</p>
            <p className="text-teal-400 font-bold">npm run dev</p>
            <p className="text-slate-400 mt-1 text-[11px]">Esto iniciará el Frontend Vite (5173) y el Backend Express (3001).</p>
          </div>
          <button
            type="button"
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

  const todayStr = getTodayDateStr();
  const todayApptsCount = appointments.filter(a => a.date === todayStr && a.status !== 'cancelled').length;
  const triagesCount = appointments.filter(
    a => a.triageSummary && a.triageSummary.symptoms !== 'Pendiente de triaje en conversación'
  ).length;

  const canResetDemo = Boolean(authUser && authUser.role !== 'secretary' && systemInfo?.demoMode === true);

  return (
    <div className="min-h-screen flex flex-col bg-[#090d16] text-slate-100 selection:bg-teal-500 selection:text-slate-950">
      <Header
        config={config}
        authUser={authUser}
        todayApptsCount={todayApptsCount}
        triagesCount={triagesCount}
        onOpenQrModal={() => setIsQrModalOpen(true)}
        onLogout={handleLogout}
        onResetDemo={canResetDemo ? () => setIsResetDialogOpen(true) : undefined}
      />

      {authUser?.mustChangePassword && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-xs text-amber-200 flex items-center justify-between gap-3">
          <span>⚠️ Estás usando una contraseña temporal. Por seguridad, actualizala en <strong>Configuración → Seguridad de Mi Cuenta</strong>.</span>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold shrink-0"
          >
            Cambiar ahora
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col md:flex-row">
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          unreadCount={unreadCount}
        />

        <main className="flex-1 p-4 md:p-8 overflow-y-auto max-w-7xl mx-auto w-full">
          <Suspense fallback={<ViewFallback />}>
            {activeTab === 'agenda' && (
              <AgendaView
                appointments={appointments}
                patients={patients}
                config={config}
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
                userRole={authUser?.role}
                selectedPatientId={selectedPatientId}
                onSelectPatient={setSelectedPatientId}
                onCreateRecord={handleCreateRecord}
                onCreatePatient={handleCreatePatient}
                onUpdatePatient={handleUpdatePatient}
                onNotify={addToast}
              />
            )}

            {activeTab === 'ai_assistant' && (
              <AiClinicalAssistant
                patients={patients}
                appointments={appointments}
                config={config}
                authUser={authUser}
                systemInfo={systemInfo}
                onSendWhatsApp={handleOpenWhatsApp}
                onCreateRecord={handleCreateRecord}
                onOpenPatientRecord={handleOpenPatientRecord}
                onNotify={addToast}
              />
            )}

            {activeTab === 'analytics' && (
              <AnalyticsView
                appointments={appointments}
                patients={patients}
                config={config}
                stats={stats}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                config={config}
                authUser={authUser}
                systemInfo={systemInfo}
                onSaveConfig={handleSaveConfig}
                onOpenQrModal={() => setIsQrModalOpen(true)}
                onResetDemo={canResetDemo ? () => setIsResetDialogOpen(true) : undefined}
                onNotify={addToast}
                onDataRefresh={() => fetchAllData(1)}
              />
            )}
          </Suspense>
        </main>
      </div>

      <WhatsAppQrModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        doctorPhone={config.consultoryPhone}
      />

      <ConfirmDialog
        isOpen={isResetDialogOpen}
        title="Restablecer datos de demostración"
        message="¿Estás seguro de que deseas reiniciar todos los turnos, conversaciones de WhatsApp e historias clínicas de prueba a su estado inicial?"
        confirmLabel="Sí, restablecer"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={confirmResetDemo}
        onCancel={() => setIsResetDialogOpen(false)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

export default App;
