import React, { useState } from 'react';
import { QrCode, Smartphone, CheckCircle2, RefreshCw, ShieldCheck, X, Wifi } from 'lucide-react';

interface WhatsAppQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  doctorPhone?: string;
}

export const WhatsAppQrModal: React.FC<WhatsAppQrModalProps> = ({ isOpen, onClose, doctorPhone }) => {
  const [isConnected, setIsConnected] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleRefreshQr = () => {
    setIsRefreshing(true);
    setTimeout(() => setIsRefreshing(false), 1200);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="glass-panel p-6 rounded-3xl max-w-lg w-full border border-slate-700 shadow-2xl relative space-y-5 text-xs animate-in fade-in zoom-in duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">Vincular Línea de WhatsApp</h3>
              <p className="text-slate-400 text-[11px]">Conexión oficial de la Secretaria IA al teléfono del consultorio</p>
            </div>
          </div>
          <button
            onClick={onClose}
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
              <div className="w-3.5 h-3.5 rounded-full bg-emerald-500 animate-ping absolute opacity-75"></div>
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-400"></div>
            </div>
            <div>
              <span className="font-bold text-white block">
                {isConnected ? 'Línea de WhatsApp Vinculada' : 'Pendiente de Escaneo QR'}
              </span>
              <span className="text-[11px] opacity-80">
                {isConnected ? `Conectado a ${doctorPhone || '+54 9 11 4582-9910'}` : 'Escaneá el código QR abajo para vincular'}
              </span>
            </div>
          </div>
          <button
            onClick={() => setIsConnected(!isConnected)}
            className="px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700 text-xs font-bold text-white hover:bg-slate-800 transition-all shrink-0"
          >
            {isConnected ? 'Simular Re-escaneo' : 'Marcar Vinculado'}
          </button>
        </div>

        {/* QR Code Container */}
        <div className="flex flex-col items-center justify-center p-6 rounded-3xl bg-slate-900/90 border border-slate-800 space-y-4">
          <div className="relative p-4 rounded-2xl bg-white shadow-xl flex items-center justify-center border-4 border-emerald-500/40">
            {/* Dynamic QR Code Image */}
            {(() => {
              const cleanPhone = (doctorPhone || '5491168124490').replace(/\D/g, '');
              const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=https://wa.me/${cleanPhone}&color=0f172a&bgcolor=ffffff`;
              
              return (
                <img
                  src={qrUrl}
                  alt="Código QR de Vinculación de WhatsApp"
                  className={`w-48 h-48 rounded-lg object-contain transition-all duration-300 ${
                    isRefreshing ? 'opacity-20 scale-95' : 'opacity-100 scale-100'
                  }`}
                />
              );
            })()}

            {isRefreshing && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/80 backdrop-blur-xs rounded-2xl">
                <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin" />
              </div>
            )}
          </div>

          <button
            onClick={handleRefreshQr}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} /> Actualizar Código QR
          </button>
        </div>

        {/* Step by Step Instructions */}
        <div className="space-y-2 bg-slate-900/60 p-4 rounded-2xl border border-slate-800">
          <h4 className="font-bold text-white flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-teal-400" /> Instrucciones de Vinculación en el Celular:
          </h4>
          <ol className="list-decimal list-inside space-y-1.5 text-slate-300 text-[11px] leading-relaxed">
            <li>Abrí **WhatsApp** (Normal o Business) en el celular del consultorio.</li>
            <li>Tocá el menú de opciones (tres puntos arriba a la derecha o *Configuración*).</li>
            <li>Seleccioná **Dispositivos vinculados** y luego **Vincular un dispositivo**.</li>
            <li>Apuntá la cámara de tu celular hacia este **Código QR**.</li>
          </ol>
        </div>

        {/* Footer */}
        <div className="flex justify-end pt-2">
          <button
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
