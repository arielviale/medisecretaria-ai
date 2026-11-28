import React, { useState, useEffect } from 'react';
import { QrCode, Smartphone, RefreshCw, X, Info } from 'lucide-react';
import { phoneDigits } from '../utils/dateTime';

interface WhatsAppQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  doctorPhone?: string;
}

export const WhatsAppQrModal: React.FC<WhatsAppQrModalProps> = ({ isOpen, onClose, doctorPhone }) => {
  const [isConnected, setIsConnected] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const cleanPhone = phoneDigits(doctorPhone || '5493434257920') || '5493434257920';
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(`https://wa.me/${cleanPhone}`)}&color=0f172a&bgcolor=ffffff`;

  const handleRefreshQr = () => {
    setIsRefreshing(true);
    setTimeout(() => setIsRefreshing(false), 700);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-qr-modal-title"
    >
      <div className="glass-panel p-6 rounded-3xl max-w-lg w-full border border-slate-700 shadow-2xl relative space-y-5 text-xs">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <h3 id="wa-qr-modal-title" className="text-base font-extrabold text-white">
                Canal WhatsApp del Consultorio
              </h3>
              <p className="text-slate-400 text-[11px]">
                Código QR de acceso directo para pacientes ({doctorPhone || '+54 9 343 425-7920'})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de QR"
            className="p-1.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status Indicator Banner */}
        <div className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
          isConnected
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
        }`}>
          <div className="flex items-center gap-3">
            <div className="relative flex items-center justify-center">
              {isConnected && <div className="w-3.5 h-3.5 rounded-full bg-emerald-500 animate-ping absolute opacity-75" />}
              <div className={`w-2.5 h-2.5 rounded-full ${isConnected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            </div>
            <div>
              <span className="font-bold text-white block">
                {isConnected ? 'Simulador y Canal Directo Listo' : 'Modo Espera de Vinculación'}
              </span>
              <span className="text-[11px] opacity-80">
                {isConnected ? `Enlace wa.me/${cleanPhone}` : 'Escaneá el QR para abrir chat con el consultorio'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsConnected(!isConnected)}
            className="px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700 text-xs font-bold text-white hover:bg-slate-800 transition-all shrink-0"
          >
            {isConnected ? 'Simular Pausa' : 'Marcar Activo'}
          </button>
        </div>

        {/* QR Code Container */}
        <div className="flex flex-col items-center justify-center p-6 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-4">
          <div className="relative p-4 rounded-2xl bg-white shadow-xl flex items-center justify-center border-4 border-emerald-500/40">
            <img
              src={qrUrl}
              alt="Código QR de WhatsApp del consultorio"
              className={`w-48 h-48 rounded-lg object-contain transition-all duration-300 ${
                isRefreshing ? 'opacity-20 scale-95' : 'opacity-100 scale-100'
              }`}
            />

            {isRefreshing && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/80 rounded-2xl">
                <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin" />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleRefreshQr}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} /> Regenerar Código QR
          </button>
        </div>

        {/* Instructions */}
        <div className="space-y-2 bg-slate-900/60 p-4 rounded-2xl border border-slate-800">
          <h4 className="font-bold text-white flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-teal-400" /> Cómo probar el canal en consultorio:
          </h4>
          <ol className="list-decimal list-inside space-y-1.5 text-slate-300 text-[11px] leading-relaxed">
            <li>Imprimí o mostrá este código QR en la recepción para que el paciente abra <strong>WhatsApp</strong> directo con tu línea.</li>
            <li>Para probar respuestas automáticas de agenda y triaje sin consumo externo, usá el módulo <em>WhatsApp &amp; Simulador IA</em>.</li>
            <li className="flex items-start gap-1.5 text-slate-400 pt-1 list-none">
              <Info className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
              <span>La automatización en tiempo real sobre la línea comercial se habilita al conectar WhatsApp Business Cloud API (Meta).</span>
            </li>
          </ol>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold transition-all"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
