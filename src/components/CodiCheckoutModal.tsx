'use client';

import { useEffect, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  X,
  Smartphone,
  QrCode,
  Download,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { supabasePublic } from '@/lib/supabase';
import { formatMxn, Payment } from '@/lib/types';

interface CodiCheckoutModalProps {
  billId: string;
  selectedItemIds?: string[];
  customAmountCents?: number;
  subtotalCents: number;
  tipCents: number;
  onClose: () => void;
  onSuccess: () => void;
}

export default function CodiCheckoutModal({
  billId,
  selectedItemIds,
  customAmountCents,
  subtotalCents,
  tipCents,
  onClose,
  onSuccess,
}: CodiCheckoutModalProps) {
  const totalCents = subtotalCents + tipCents;

  const [payerName, setPayerName] = useState('');
  const [method, setMethod] = useState<'CODI_PN' | 'CODI_QR'>('CODI_QR');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [activePayment, setActivePayment] = useState<Payment | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(360);
  const [isPaid, setIsPaid] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // Detectar móvil para sugerir Push por defecto y recordar nombre
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedName = localStorage.getItem('salda_payer_name');
      if (savedName) setPayerName(savedName);

      const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
      if (isMobile) setMethod('CODI_PN');
    }
  }, []);

  // Escuchar en tiempo real cuando el webhook de Pey confirme este pago
  useEffect(() => {
    if (!activePayment?.id || isPaid) return;

    const channel = supabasePublic
      .channel(`payment-${activePayment.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'payments',
          filter: `id=eq.${activePayment.id}`,
        },
        (payload) => {
          const updated = payload.new as Payment;
          if (updated.status === 'PAID') {
            setIsPaid(true);
            onSuccess();
          }
        }
      )
      .subscribe();

    // Respaldo cada 2.5s por si la red móvil pausa el websocket
    const interval = setInterval(async () => {
      const { data } = await supabasePublic
        .from('payments')
        .select('status')
        .eq('id', activePayment.id)
        .single();
      if (data?.status === 'PAID') {
        setIsPaid(true);
        onSuccess();
      }
    }, 2500);

    return () => {
      supabasePublic.removeChannel(channel);
      clearInterval(interval);
    };
  }, [activePayment?.id, isPaid, onSuccess]);

  // Cuenta regresiva visual
  useEffect(() => {
    if (!activePayment || isPaid) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [activePayment, isPaid]);

  const handleStartPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = payerName.trim();
    if (!cleanName) {
      setError('Escribe tu nombre para que la mesa sepa quién pagó');
      return;
    }

    if (method === 'CODI_PN' && !/^[0-9]{10}$/.test(phoneNumber.replace(/\D/g, ''))) {
      setError('Ingresa un número celular válido a 10 dígitos');
      return;
    }

    localStorage.setItem('salda_payer_name', cleanName);
    setSubmitting(true);

    try {
      const res = await fetch('/api/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billId,
          itemIds: selectedItemIds,
          customAmountCents,
          payerName: cleanName,
          method,
          phoneNumber: method === 'CODI_PN' ? phoneNumber.replace(/\D/g, '') : undefined,
          tipCents,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'No se pudo iniciar el cobro CoDi');
        return;
      }

      setActivePayment(data.payment);
      setSecondsLeft(360);
    } catch {
      setError('Error de conexión con el servidor');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelPayment = async () => {
    if (!activePayment) {
      onClose();
      return;
    }
    setCancelling(true);
    try {
      await fetch(`/api/pay/${activePayment.id}/cancel`, { method: 'POST' });
    } finally {
      setCancelling(false);
      onClose();
    }
  };

  const handleDownloadQr = () => {
    const canvas = document.getElementById('codi-qr-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `salda-codi-${(totalCents / 100).toFixed(2)}.png`;
    a.click();
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-xl sm:rounded-3xl">
        {/* PANTALLA DE PAGO CONFIRMADO */}
        {isPaid ? (
          <div className="py-4 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-10 w-10" />
            </div>
            <h2 className="mt-4 text-2xl font-extrabold text-slate-900">
              ¡Pago confirmado!
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Gracias <strong>{payerName}</strong>, tu pago de{' '}
              <strong className="text-emerald-700">{formatMxn(totalCents)}</strong> llegó al instante.
            </p>
            <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
              <ShieldCheck className="h-4 w-4" />
              $0.00 de comisión · Procesado con CoDi
            </div>
            <button
              onClick={onClose}
              className="mt-6 w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800"
            >
              Volver a la mesa
            </button>
          </div>
        ) : !activePayment ? (
          /* PASO 1: CONFIGURAR NOMBRE Y MÉTODO CODI */
          <>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Pagar con CoDi</h2>
                <p className="text-xs text-slate-500">
                  Total a pagar:{' '}
                  <strong className="text-emerald-700">{formatMxn(totalCents)}</strong>
                  {tipCents > 0 && ` (incluye ${formatMxn(tipCents)} de propina)`}
                </p>
              </div>
              <button
                onClick={onClose}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleStartPayment} className="mt-5 space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700">Tu nombre o apodo</label>
                <input
                  required
                  type="text"
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="Ej. Ana"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700">
                  ¿Cómo quieres recibir el cobro CoDi?
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMethod('CODI_PN')}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-center transition ${
                      method === 'CODI_PN'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Smartphone className="h-5 w-5" />
                    <span className="text-xs font-bold">A mi celular</span>
                    <span className="text-[10px] opacity-75">Notificación Push</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod('CODI_QR')}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-center transition ${
                      method === 'CODI_QR'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <QrCode className="h-5 w-5" />
                    <span className="text-xs font-bold">Código QR</span>
                    <span className="text-[10px] opacity-75">Escanear con banco</span>
                  </button>
                </div>
              </div>

              {method === 'CODI_PN' && (
                <div>
                  <label className="text-xs font-bold text-slate-700">
                    Número celular registrado en tu banco (10 dígitos)
                  </label>
                  <input
                    required
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ''))}
                    placeholder="5512345678"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-bold tracking-wider focus:border-emerald-500 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Tu número no se guarda ni se muestra a la mesa; solo se usa para enviar la
                    solicitud CoDi a tu banco.
                  </p>
                </div>
              )}

              {error && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting
                  ? 'Conectando con CoDi...'
                  : method === 'CODI_PN'
                  ? `Mandar cobro de ${formatMxn(totalCents)} a mi banco`
                  : `Generar QR por ${formatMxn(totalCents)}`}
              </button>
            </form>
          </>
        ) : (
          /* PASO 2: ESPERANDO PAGO (QR O PUSH ENVIADO) */
          <div className="text-center">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">
                <Clock className="h-3.5 w-3.5" />
                {formatTimer(secondsLeft)}
              </span>
              <span className="text-sm font-extrabold text-slate-900">
                {formatMxn(totalCents)}
              </span>
            </div>

            {activePayment.method === 'CODI_QR' && activePayment.pey_qr_string ? (
              <div className="mt-4">
                <h3 className="text-base font-extrabold text-slate-900">
                  Escanea con la app de tu banco
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Abre tu banco → <strong>CoDi → Pagar con QR</strong> y escanea este código:
                </p>
                <div className="mt-4 inline-block rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
                  <QRCodeCanvas
                    id="codi-qr-canvas"
                    value={activePayment.pey_qr_string}
                    size={210}
                    includeMargin
                  />
                </div>
                <div>
                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Descargar imagen QR
                  </button>
                </div>
              </div>
            ) : (
              <div className="my-6">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <Smartphone className="h-8 w-8 animate-pulse" />
                </div>
                <h3 className="mt-4 text-lg font-extrabold text-slate-900">
                  ¡Revisa las notificaciones de tu celular!
                </h3>
                <p className="mt-1.5 text-sm text-slate-600">
                  Enviamos una solicitud de cobro CoDi por{' '}
                  <strong>{formatMxn(totalCents)}</strong> a tu banco. Toca la notificación y
                  confirma el pago.
                </p>
              </div>
            )}

            <div className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-slate-50 py-2.5 text-xs font-semibold text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              Esperando confirmación automática de tu banco...
            </div>

            <button
              type="button"
              onClick={handleCancelPayment}
              disabled={cancelling}
              className="mt-4 w-full rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              {cancelling ? 'Liberando platillos...' : 'Cancelar y liberar platillos'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}