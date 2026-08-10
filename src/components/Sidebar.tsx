import React from 'react';
import { Calendar, MessageSquare, UserCheck, Sparkles, BarChart3, Settings } from 'lucide-react';

export type TabType = 'agenda' | 'whatsapp' | 'patients' | 'ai_assistant' | 'analytics' | 'settings';

interface SidebarProps {
  activeTab: TabType;
  setActiveTab: (tab: TabType) => void;
  unreadCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab, unreadCount = 0 }) => {
  const menuItems = [
    { id: 'agenda' as TabType, label: 'Agenda y Turnos', icon: Calendar, badge: null },
    { id: 'whatsapp' as TabType, label: 'WhatsApp & Simulador IA', icon: MessageSquare, badge: unreadCount > 0 ? unreadCount : 'IA' },
    { id: 'patients' as TabType, label: 'Historias Clínicas', icon: UserCheck, badge: null },
    { id: 'ai_assistant' as TabType, label: 'Asistente Clínico IA', icon: Sparkles, badge: 'PRO' },
    { id: 'analytics' as TabType, label: 'Reportes y Métricas', icon: BarChart3, badge: null },
    { id: 'settings' as TabType, label: 'Configuración', icon: Settings, badge: null }
  ];

  return (
    <aside className="w-full md:w-64 glass-panel border-r border-slate-800/80 p-4 flex flex-row md:flex-col justify-between shrink-0">
      <nav className="flex flex-row md:flex-col gap-1 w-full overflow-x-auto md:overflow-x-visible pb-2 md:pb-0">
        <div className="hidden md:block px-3 py-2 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
          Módulos Principales
        </div>

        {menuItems.map(item => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex items-center gap-3 px-3.5 py-3 rounded-xl font-semibold text-sm transition-all duration-200 shrink-0 ${
                isActive
                  ? 'bg-gradient-to-r from-teal-500/20 to-emerald-500/10 text-teal-300 border border-teal-500/30 shadow-md shadow-teal-500/5'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? 'text-teal-400' : 'text-slate-400'}`} />
              <span className="truncate">{item.label}</span>

              {item.badge && (
                <span className={`ml-auto text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                  item.badge === 'PRO'
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950'
                    : 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                }`}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="hidden md:block p-3.5 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950/40 border border-slate-800 text-xs">
        <div className="flex items-center gap-2 font-bold text-teal-400 mb-1">
          <Sparkles className="w-4 h-4" /> MediSecretaria Pro
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          Tu asistente IA organiza agendas, atiende WhatsApp y resume antecedentes en tiempo real.
        </p>
      </div>
    </aside>
  );
};
