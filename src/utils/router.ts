import type { TabType } from '../components/Sidebar';

export interface RouteState {
  tab: TabType;
  patientId?: string;
}

const TAB_TO_PATH: Record<TabType, string> = {
  agenda: '/agenda',
  whatsapp: '/whatsapp',
  patients: '/pacientes',
  ai_assistant: '/asistente-ia',
  analytics: '/analiticas',
  settings: '/configuracion'
};

export function parseRouteFromLocation(pathname = window.location.pathname): RouteState {
  const clean = pathname.replace(/\/+$/, '') || '/agenda';
  if (clean === '/' || clean === '/agenda') return { tab: 'agenda' };
  if (clean === '/whatsapp') return { tab: 'whatsapp' };
  if (clean === '/asistente-ia') return { tab: 'ai_assistant' };
  if (clean === '/analiticas') return { tab: 'analytics' };
  if (clean === '/configuracion') return { tab: 'settings' };
  if (clean === '/pacientes') return { tab: 'patients' };
  if (clean.startsWith('/pacientes/')) {
    const patientId = decodeURIComponent(clean.slice('/pacientes/'.length));
    return { tab: 'patients', patientId };
  }
  return { tab: 'agenda' };
}

export function buildPathFromRoute(state: RouteState): string {
  if (state.tab === 'patients' && state.patientId) {
    return `/pacientes/${encodeURIComponent(state.patientId)}`;
  }
  return TAB_TO_PATH[state.tab] || '/agenda';
}

export function pushRoute(state: RouteState): void {
  if (typeof window === 'undefined') return;
  const targetPath = buildPathFromRoute(state);
  if (window.location.pathname !== targetPath) {
    window.history.pushState(state, '', targetPath);
  }
}
