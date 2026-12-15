'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  Clock,
  Divide,
  QrCode,
  Smartphone,
  Banknote,
  Share2,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
  Sparkles,
} from 'lucide-react';
import { supabasePublic } from '@/lib/supabase';
import { Bill, BillItem, Payment, formatMxn } from '@/types';

function BillPageContent() {
  const params = useParams<{ billId: string }>();
  const billId = params.billId;

  const [bill, setBill] = useState<Bill | null>(null);
  const [items, setItems] = useState<BillItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // Datos del comensal
  const [payerName, setPayerName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customAmountMxn, setCustomAmountMxn] = useState('');
  const [tipPercent, setTipPercent] = useState<number>(10);

  // Modal de dividir platillo al centro
  const [splitTarget, setSplitTarget] = useState<BillItem | null>(null);
  const [splitLoading, setSplitLoading] = useState(false);

  // Modal de pago y estado de cobro CoDi
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [payMethod, setPayMethod] = useState<'CODI_QR' | 'CODI_PN' | 'CASH'>('CODI_QR');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [staffPin, setStaffPin] = useState('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const [activePayment, setActivePayment] = useState<Payment | null>(null);
  const [paymentSuccess, setPaymentSuccess] = useState(false);

  // Compartir mesa
  const [shareOpen, setShareOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Cargar nombre guardado
  useEffect(() => {
    const saved = window.localStorage.getItem('salda_payer_name');
    if (saved) setPayerName(saved);
  }, []);

  function updatePayerName(val: string) {
    setPayerName(val);
    window.localStorage.setItem('salda_payer_name', val);
  }

  // Cargar cuenta e ítems
  const fetchBillData = useCallback(async () => {
    const [{ data: billData, error: billErr }, { data: itemsData }] = await Promise.all([
      supabasePublic.from('bills').select('*').eq('id', billId).single(),
      supabasePublic
        .from('bill_items')
        .select('*')
        .eq('bill_id', billId)
        .order('id', { ascending: true }),
    ]);

    if (billErr || !billData) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    const typedBill = billData as Bill;
    const typedItems = (itemsData ?? []) as BillItem[];

    setBill(typedBill);
    setItems(typedItems);
    setLoading(false);

    // Limpiar selección de ítems que ya no estén disponibles
    setSelectedIds((prev) =>
      prev.filter((id) => typedItems.some((it) => it.id === id && it.status === 'AVAILABLE'))
    );
  }, [billId]);

  useEffect(() => {
    fetchBillData();

    // Suscripción en tiempo real a cambios de la cuenta y sus platillos
    const channel = supabasePublic
      .channel(`bill-live-${billId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bills', filter: `id=eq.${billId}` },
        () => fetchBillData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bill_items', filter: `bill_id=eq.${billId}` },
        () => fetchBillData()
      )
      .subscribe();

    return () => {
      supabasePublic.removeChannel(channel);
    };
  }, [billId, fetchBillData]);

  // Escuchar en tiempo real cuando el pago activo pasa a PAID
  useEffect(() => {
    if (!activePayment || activePayment.status === 'PAID') return;

    const payChannel = supabasePublic
      .channel(`payment-${activePayment.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'payments', filter: `id=eq.${activePayment.id}` },
        (payload) => {
          const updated = payload.new as Payment;
          setActivePayment(updated);
          if (updated.status === 'PAID') {
            setPaymentSuccess(true);
            setSelectedIds([]);
            setCustomAmountMxn('');
            fetchBillData();
          }
        }
      )
      .subscribe();

    return () => {
      supabasePublic.removeChannel(payChannel);
    };
  }, [activePayment, fetchBillData]);

  // Cálculos de totales
  const summary = useMemo(() => {
    const totalCents = items.reduce((acc, it) => acc + it.amount_cents, 0);
    const paidCents = items
      .filter((it) => it.status === 'PAID')
      .reduce((acc, it) => acc + it.amount_cents, 0);
    const reservedCents = items
      .filter((it) => it.status === 'RESERVED')
      .reduce((acc, it) => acc + it.amount_cents, 0);
    const availableCents = items
      .filter((it) => it.status === 'AVAILABLE')
      .reduce((acc, it) => acc + it.amount_cents, 0);
    const progress = totalCents > 0 ? Math.round((paidCents / totalCents) * 100) : 0;
    return { totalCents, paidCents, reservedCents, availableCents, progress };
  }, [items]);

  const subtotalCents = useMemo(() => {
    if (!bill) return 0;
    if (bill.is_total_only) {
      const parsed = Math.round((parseFloat(customAmountMxn) || 0) * 100);
      return Math.min(Math.max(0, parsed), summary.availableCents);
    }
    return items
      .filter((it) => selectedIds.includes(it.id) && it.status === 'AVAILABLE')
      .reduce((acc, it) => acc + it.amount_cents, 0);
  }, [bill, customAmountMxn, items, selectedIds, summary.availableCents]);

  const tipCents = Math.round((subtotalCents * tipPercent) / 100);
  const grandTotalCents = subtotalCents + tipCents;

  function toggleItem(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function selectAllAvailable() {
    const allAvail = items.filter((it) => it.status === 'AVAILABLE').map((it) => it.id);
    setSelectedIds(allAvail);
  }

  async function handleSplitItem(parts: number) {
    if (!splitTarget) return;
    setSplitLoading(true);
    try {
      const res = await fetch(`/api/bills/${billId}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'split',
          itemId: splitTarget.id,
          parts,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo dividir');
      setSplitTarget(null);
      await fetchBillData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Error dividiendo platillo');
    } finally {
      setSplitLoading(false);
    }
  }

  async function handleStartPayment() {
    if (!payerName.trim()) {
      setPayError('Escribe tu nombre para identificar tu pago en la mesa');
      return;
    }
    if (subtotalCents < 1) {
      setPayError('Selecciona al menos un platillo o monto válido');
      return;
    }

    setPayError('');
    setPaying(true);
    try {
      const payload: Record<string, unknown> = {
        billId,
        payerName: payerName.trim(),
        method: payMethod,
        tipCents,
      };

      if (bill?.is_total_only) {
        payload.customAmountCents = subtotalCents;
      } else {
        payload.itemIds = selectedIds;
      }

      if (payMethod === 'CODI_PN') {
        payload.phoneNumber = phoneNumber;
      }
      if (payMethod === 'CASH') {
        payload.staffPin = staffPin;
      }

      const res = await fetch('/api/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error iniciando el cobro');

      const createdPay = data.payment as Payment;
      setActivePayment(createdPay);

      if (createdPay.status === 'PAID') {
        setPaymentSuccess(true);
        setSelectedIds([]);
        setCustomAmountMxn('');
      }
      await fetchBillData();
    } catch (err: unknown) {
      setPayError(err instanceof Error ? err.message : 'Error procesando pago');
    } finally {
      setPaying(false);
    }
  }

  async function handleCancelPendingPayment() {
    if (!activePayment) return;
    const payId = activePayment.id;
    setActivePayment(null);
    setPaymentSuccess(false);
    setCheckoutOpen(false);
    try {
      await fetch(`/api/pay/${payId}/cancel`, { method: 'POST' });
      await fetchBillData();
    } catch {
      // Ignorar error de red al cancelar
    }
  }

  function closeModalReset() {
    if (activePayment && activePayment.status === 'PENDING') {
      handleCancelPendingPayment();
      return;
    }
    setActivePayment(null);
    setPaymentSuccess(false);
    setPayError('');
    setCheckoutOpen(false);
  }

  function copyShareUrl() {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-900">
        <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
      </div>
    );
  }

  if (notFound || !bill) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">Cuenta no encontrada</h1>
        <p className="text-slate-600">Verifica el código o pide ayuda al mesero.</p>
        <Link
          href="/"
          className="px-5 py-2.5 rounded-xl bg-slate-900 text-white font-medium text-sm"
        >
          Volver al inicio
        </Link>
      </div>
    );
  }

  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-36">
      {/* Header superior */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-2xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="p-2 rounded-xl hover:bg-slate-100 text-slate-700 transition shrink-0"
              title="Inicio"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-bold text-lg text-slate-900 truncate">{bill.title}</h1>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-mono text-xs font-bold shrink-0">
                  #{bill.short_code}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                {bill.status === 'SETTLED' || bill.status === 'CLOSED'
                  ? 'Cuenta saldada al 100%'
                  : `Pendiente: ${formatMxn(summary.availableCents)}`}
              </p>
            </div>
          </div>

          <button
            onClick={() => setShareOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-xs transition cursor-pointer shrink-0"
          >
            <Share2 className="w-4 h-4" />
            Invitar mesa
          </button>
        </div>

        {/* Barra de progreso de la cuenta */}
        <div className="max-w-2xl mx-auto px-4 pb-3">
          <div className="flex justify-between text-xs font-medium text-slate-600 mb-1">
            <span>Pagado: {formatMxn(summary.paidCents)}</span>
            <span>Total: {formatMxn(summary.totalCents)} ({summary.progress}%)</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${summary.progress}%` }}
            />
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-5 space-y-5">
        {/* Banner cuenta liquidada */}
        {(bill.status === 'SETTLED' || bill.status === 'CLOSED') && (
          <div className="p-5 rounded-2xl bg-emerald-600 text-white flex items-center gap-4 shadow-lg shadow-emerald-600/20">
            <CheckCircle2 className="w-10 h-10 shrink-0" />
            <div>
              <h2 className="font-bold text-lg text-white">¡Toda la cuenta está pagada!</h2>
              <p className="text-emerald-100 text-sm">
                Gracias por usar Salda. Ya pueden retirarse cuando gusten.
              </p>
            </div>
          </div>
        )}

        {/* Tu nombre */}
        {bill.status === 'OPEN' && (
          <div className="p-4 rounded-2xl bg-white text-slate-900 border border-slate-200 shadow-xs space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
              Tu nombre (para que la mesa vea qué pagaste)
            </label>
            <input
              type="text"
              placeholder="Ej. Alejandro"
              value={payerName}
              onChange={(e) => updatePayerName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 font-medium focus:outline-none focus:border-emerald-500"
            />
          </div>
        )}

        {/* Modo Solo Total vs Lista de Platillos */}
        {bill.is_total_only ? (
          <div className="p-5 rounded-2xl bg-white text-slate-900 border border-slate-200 space-y-4">
            <div>
              <h2 className="font-bold text-base text-slate-900">¿Cuánto vas a abonar de esta cuenta?</h2>
              <p className="text-xs text-slate-600">
                Saldo disponible por pagar: <strong className="text-slate-900">{formatMxn(summary.availableCents)}</strong>
              </p>
            </div>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 font-bold">$</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={customAmountMxn}
                onChange={(e) => setCustomAmountMxn(e.target.value)}
                className="w-full pl-9 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 text-xl font-bold focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="flex gap-2">
              {[2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() =>
                    setCustomAmountMxn(((summary.availableCents / n) / 100).toFixed(2))
                  }
                  className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  Dividir ÷ {n} ({formatMxn(Math.ceil(summary.availableCents / n))})
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">Platillos y bebidas</h2>
              {summary.availableCents > 0 && (
                <button
                  type="button"
                  onClick={selectAllAvailable}
                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  Seleccionar todo lo disponible
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {items.map((item) => {
                const isSelected = selectedIds.includes(item.id);
                const isPaid = item.status === 'PAID';
                const isReserved = item.status === 'RESERVED';

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (item.status === 'AVAILABLE') toggleItem(item.id);
                    }}
                    className={`p-4 rounded-2xl border transition flex items-center justify-between gap-3 ${
                      isPaid
                        ? 'bg-slate-100/80 border-slate-200 opacity-75'
                        : isReserved
                        ? 'bg-amber-50/70 border-amber-200'
                        : isSelected
                        ? 'bg-emerald-50/80 border-emerald-500 ring-1 ring-emerald-500 cursor-pointer'
                        : 'bg-white border-slate-200 hover:border-slate-300 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Checkbox visual */}
                      <div
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border ${
                          isPaid
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : isReserved
                            ? 'bg-amber-400 border-amber-400 text-white'
                            : isSelected
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isPaid && <Check className="w-4 h-4" />}
                        {isReserved && <Clock className="w-3.5 h-3.5" />}
                        {!isPaid && !isReserved && isSelected && <Check className="w-4 h-4" />}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p
                            className={`font-semibold text-sm truncate ${
                              isPaid ? 'line-through text-slate-500' : 'text-slate-900'
                            }`}
                          >
                            {item.name}
                          </p>
                          {item.split_label && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[11px] font-bold shrink-0">
                              {item.split_label}
                            </span>
                          )}
                        </div>

                        {isPaid && (
                          <p className="text-xs text-emerald-700 font-medium">
                            Pagado por {item.paid_by} ({item.payment_method})
                          </p>
                        )}
                        {isReserved && (
                          <p className="text-xs text-amber-800 font-medium">
                            {item.reserved_by} está pagando esto...
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {item.status === 'AVAILABLE' && item.amount_cents >= 2 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSplitTarget(item);
                          }}
                          title="Dividir platillo al centro"
                          className="p-2 rounded-xl bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-700 transition cursor-pointer"
                        >
                          <Divide className="w-4 h-4" />
                        </button>
                      )}
                      <span className="font-bold text-sm text-slate-900 font-mono">
                        {formatMxn(item.amount_cents)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Barra inferior flotante para pagar */}
      {subtotalCents > 0 && bill.status === 'OPEN' && (
        <div className="fixed bottom-0 inset-x-0 z-30 bg-white text-slate-900 border-t border-slate-200 shadow-2xl">
          <div className="max-w-2xl mx-auto px-4 py-3.5 space-y-3">
            {/* Selector de propina */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Propina:</span>
              <div className="flex gap-1.5">
                {[0, 10, 15, 20].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setTipPercent(pct)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                      tipPercent === pct
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {pct === 0 ? 'Sin propina' : `${pct}%`}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setPayError('');
                setActivePayment(null);
                setPaymentSuccess(false);
                setCheckoutOpen(true);
              }}
              className="w-full py-3.5 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-base flex items-center justify-between shadow-lg shadow-emerald-600/25 transition cursor-pointer"
            >
              <span>Pagar mi parte</span>
              <span className="font-mono text-lg">{formatMxn(grandTotalCents)}</span>
            </button>
          </div>
        </div>
      )}

      {/* Modal: Dividir platillo al centro */}
      {splitTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="bg-white text-slate-900 w-full max-w-sm rounded-3xl p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-lg text-slate-900">Dividir al centro</h3>
                <p className="text-sm text-slate-600">
                  {splitTarget.name} · {formatMxn(splitTarget.amount_cents)}
                </p>
              </div>
              <button
                onClick={() => setSplitTarget(null)}
                className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              ¿Entre cuántas personas se va a repartir este platillo?
            </p>

            <div className="grid grid-cols-3 gap-2.5">
              {[2, 3, 4, 5, 6, 8].map((parts) => (
                <button
                  key={parts}
                  disabled={splitLoading}
                  onClick={() => handleSplitItem(parts)}
                  className="py-3 rounded-2xl bg-slate-100 text-slate-900 hover:bg-indigo-600 hover:text-white font-bold text-sm transition cursor-pointer disabled:opacity-50"
                >
                  ÷ {parts}
                  <span className="block text-[11px] font-normal opacity-80">
                    {formatMxn(Math.ceil(splitTarget.amount_cents / parts))} c/u
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Compartir mesa / QR */}
      {shareOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 w-full max-w-sm rounded-3xl p-6 text-center space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900">Comparte esta cuenta</h3>
              <button
                onClick={() => setShareOpen(false)}
                className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Tus acompañantes pueden escanear este código o entrar con el código{' '}
              <strong className="font-mono text-slate-900">#{bill.short_code}</strong>.
            </p>
            <div className="p-4 bg-white border border-slate-200 rounded-2xl inline-block">
              <QRCodeSVG value={shareUrl} size={180} />
            </div>
            <button
              onClick={copyShareUrl}
              className="w-full py-3 rounded-xl bg-slate-900 text-white font-semibold text-sm hover:bg-slate-800 transition cursor-pointer"
            >
              {copiedLink ? '¡Enlace copiado!' : 'Copiar enlace de la mesa'}
            </button>
          </div>
        </div>
      )}

      {/* Modal: Checkout CoDi / Efectivo */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="bg-white text-slate-900 w-full max-w-md rounded-3xl p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg text-slate-900">Completar pago</h3>
                <p className="text-xs text-slate-600">
                  Consumo {formatMxn(subtotalCents)} + Propina {formatMxn(tipCents)}
                </p>
              </div>
              <button
                onClick={closeModalReset}
                className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Pantalla 3: Pago confirmado */}
            {paymentSuccess ? (
              <div className="py-6 text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-10 h-10" />
                </div>
                <h4 className="text-2xl font-extrabold text-slate-900">
                  ¡Pago recibido por {formatMxn(activePayment?.total_cents ?? grandTotalCents)}!
                </h4>
                <p className="text-sm text-slate-600">
                  Tus platillos ya aparecen como pagados en toda la mesa.
                </p>
                <button
                  onClick={closeModalReset}
                  className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                >
                  Listo
                </button>
              </div>
            ) : activePayment && activePayment.status === 'PENDING' ? (
              /* Pantalla 2: Esperando confirmación CoDi */
              <div className="space-y-4 text-center">
                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <span className="text-xs text-emerald-800 font-semibold">Total a transferir</span>
                  <p className="text-3xl font-black text-emerald-950 font-mono">
                    {formatMxn(activePayment.total_cents)}
                  </p>
                </div>

                {activePayment.method === 'CODI_QR' && activePayment.pey_qr_string ? (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-700">
                      Abre la app de tu banco (BBVA, Santander, Banorte, Nu, Mercado Pago, etc.), entra a{' '}
                      <strong className="text-slate-900">CoDi → Pagar con QR</strong> y escanea este código:
                    </p>
                    <div className="p-4 bg-white border-2 border-slate-200 rounded-2xl inline-block">
                      <QRCodeSVG value={activePayment.pey_qr_string} size={210} />
                    </div>
                  </div>
                ) : (
                  <div className="py-4 space-y-2">
                    <Smartphone className="w-10 h-10 text-emerald-600 mx-auto animate-bounce" />
                    <p className="font-bold text-base text-slate-900">Notificación enviada a tu celular</p>
                    <p className="text-xs text-slate-600">
                      Revisa la notificación de CoDi en tu banco para autorizar el pago.
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 py-2.5 px-3 rounded-xl">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Tus platillos están apartados por 6 min. Esperando confirmación...</span>
                </div>

                <button
                  onClick={handleCancelPendingPayment}
                  className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
                >
                  Cancelar y liberar platillos
                </button>
              </div>
            ) : (
              /* Pantalla 1: Elegir método de pago */
              <div className="space-y-4">
                {!payerName.trim() && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tu nombre
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Alejandro"
                      value={payerName}
                      onChange={(e) => updatePayerName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPayMethod('CODI_QR')}
                    className={`p-3 rounded-2xl border text-center space-y-1 transition cursor-pointer ${
                      payMethod === 'CODI_QR'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <QrCode className="w-5 h-5 mx-auto text-emerald-600" />
                    <span className="block text-xs font-bold">CoDi QR</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayMethod('CODI_PN')}
                    className={`p-3 rounded-2xl border text-center space-y-1 transition cursor-pointer ${
                      payMethod === 'CODI_PN'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Smartphone className="w-5 h-5 mx-auto text-emerald-600" />
                    <span className="block text-xs font-bold">CoDi Celular</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayMethod('CASH')}
                    className={`p-3 rounded-2xl border text-center space-y-1 transition cursor-pointer ${
                      payMethod === 'CASH'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Banknote className="w-5 h-5 mx-auto text-emerald-600" />
                    <span className="block text-xs font-bold">Efectivo</span>
                  </button>
                </div>

                {payMethod === 'CODI_PN' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Número celular registrado en CoDi (10 dígitos)
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="Ej. 8991234567"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ''))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 font-mono text-base focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                )}

                {payMethod === 'CASH' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      PIN del mesero para confirmar efectivo
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="••••"
                      value={staffPin}
                      onChange={(e) => setStaffPin(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 font-mono text-base focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                )}

                {payError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{payError}</span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={paying}
                  onClick={handleStartPayment}
                  className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-base flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  {paying
                    ? 'Generando cobro...'
                    : `Confirmar ${formatMxn(grandTotalCents)}`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function BillPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-900">
          <Loader2 className="w-8 h-8 text-emerald-600 animate-spin" />
        </div>
      }
    >
      <BillPageContent />
    </Suspense>
  );
}