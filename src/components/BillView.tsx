'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Share2,
  ChefHat,
  Plus,
  Minus,
  Trash2,
  Divide,
  Banknote,
  Sparkles,
  Copy,
  Check,
  X,
  Users,
  Lock,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { supabasePublic } from '@/lib/supabase';
import { Bill, BillItem, formatMxn, MenuItem, Payment } from '@/lib/types';
import CodiCheckoutModal from './CodiCheckoutModal';

interface GroupedAvailable {
  key: string;
  name: string;
  minCents: number;
  maxCents: number;
  splitLabel: string | null;
  items: BillItem[];
}

export default function BillView({ billId }: { billId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const cameFromMesero = searchParams.get('from') === 'mesero';
  const [venueSlug, setVenueSlug] = useState('');

  const [bill, setBill] = useState<Bill | null>(null);
  const [venueName, setVenueName] = useState('');
  const [items, setItems] = useState<BillItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selection, setSelection] = useState<Record<string, number>>({});
  const [customPayPesos, setCustomPayPesos] = useState('');
  const [tipPercent, setTipPercent] = useState<number>(0);

  const [showCheckout, setShowCheckout] = useState(false);
  const [checkoutCustomCents, setCheckoutCustomCents] = useState<number | undefined>(undefined);
  const [showShareModal, setShowShareModal] = useState(false);
  const [copied, setCopied] = useState(false);

  const [staffPin, setStaffPin] = useState<string | null>(null);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinChecking, setPinChecking] = useState(false);
  const [showAddRound, setShowAddRound] = useState(false);
  const [roundCart, setRoundCart] = useState<Record<string, number>>({});
  const [splitTargetItem, setSplitTargetItem] = useState<BillItem | null>(null);
  const [customSplitParts, setCustomSplitParts] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const loadBillData = useCallback(async () => {
    const [{ data: billRow }, { data: itemRows }, { data: payRows }] = await Promise.all([
      supabasePublic.from('bills').select('*, venues(name, slug)').eq('id', billId).single(),
      supabasePublic.from('bill_items').select('*').eq('bill_id', billId).order('created_at'),
      supabasePublic
        .from('payments')
        .select('*')
        .eq('bill_id', billId)
        .order('created_at', { ascending: false }),
    ]);

    if (billRow) {
   setBill(billRow as Bill);
   const v = billRow.venues as unknown as { name: string; slug: string };
   setVenueName(v?.name || 'Salda');
   setVenueSlug(v?.slug || '');
   if (v?.slug) {
     if (typeof window !== 'undefined') {
       try {
         const raw = localStorage.getItem('salda_waiter_session');
         if (raw) {
           const ws = JSON.parse(raw) as { venueSlug: string; pin: string };
           if (ws.venueSlug === v.slug && ws.pin) {
             setStaffPin(ws.pin);
           }
         }
       } catch {}
     }
     fetch(`/api/menu?venue=${encodeURIComponent(v.slug)}`)
       .then((r) => r.json())
       .then((d) => setMenuItems(d.menuItems || []))
       .catch(() => {});
   }
 }
    setItems((itemRows as BillItem[]) || []);
    setPayments((payRows as Payment[]) || []);
    setLoading(false);
  }, [billId]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedPin = sessionStorage.getItem('salda_staff_pin');
      if (savedPin) setStaffPin(savedPin);
    }
    loadBillData();


    const channel = supabasePublic
      .channel(`bill-live-${billId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bills', filter: `id=eq.${billId}` },
        () => loadBillData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bill_items', filter: `bill_id=eq.${billId}` },
        () => loadBillData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payments', filter: `bill_id=eq.${billId}` },
        () => loadBillData()
      )
      .subscribe();

    return () => {
      supabasePublic.removeChannel(channel);
    };
  }, [billId, loadBillData]);

  const totalCents = useMemo(() => items.reduce((s, i) => s + i.amount_cents, 0), [items]);
  const paidItems = useMemo(() => items.filter((i) => i.status === 'PAID'), [items]);
  const reservedItems = useMemo(() => items.filter((i) => i.status === 'RESERVED'), [items]);
  const availableItems = useMemo(() => items.filter((i) => i.status === 'AVAILABLE'), [items]);

  const paidCents = useMemo(() => paidItems.reduce((s, i) => s + i.amount_cents, 0), [paidItems]);
  const remainingCents = totalCents - paidCents;
  const availableCents = useMemo(
    () => availableItems.reduce((s, i) => s + i.amount_cents, 0),
    [availableItems]
  );
  const progressPct = totalCents > 0 ? Math.min(100, Math.round((paidCents / totalCents) * 100)) : 0;

  // Agrupación inteligente: si comparten split_group_id van juntos aunque difieran por 1 centavo
  const groupedAvailable: GroupedAvailable[] = useMemo(() => {
    const map = new Map<string, GroupedAvailable>();
    for (const it of availableItems) {
      const key = it.split_group_id
        ? `group__${it.split_group_id}`
        : `${it.name}__${it.amount_cents}__${it.split_label || ''}`;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(it);
        existing.minCents = Math.min(existing.minCents, it.amount_cents);
        existing.maxCents = Math.max(existing.maxCents, it.amount_cents);
      } else {
        map.set(key, {
          key,
          name: it.name,
          minCents: it.amount_cents,
          maxCents: it.amount_cents,
          splitLabel: it.split_label,
          items: [it],
        });
      }
    }
    return Array.from(map.values());
  }, [availableItems]);

  const selectedIds = useMemo(() => {
    const ids: string[] = [];
    for (const g of groupedAvailable) {
      const count = Math.min(selection[g.key] || 0, g.items.length);
      for (let i = 0; i < count; i++) {
        ids.push(g.items[i].id);
      }
    }
    return ids;
  }, [groupedAvailable, selection]);

  const selectedSubtotalCents = useMemo(() => {
    const idSet = new Set(selectedIds);
    return availableItems
      .filter((i) => idSet.has(i.id))
      .reduce((s, i) => s + i.amount_cents, 0);
  }, [availableItems, selectedIds]);

  const tipCents = Math.round((selectedSubtotalCents * tipPercent) / 100);

  const settledPayments = useMemo(() => payments.filter((p) => p.status === 'PAID'), [payments]);
  const codiCollectedCents = useMemo(
    () =>
      settledPayments
        .filter((p) => p.method === 'CODI_QR' || p.method === 'CODI_PN')
        .reduce((s, p) => s + p.subtotal_cents, 0),
    [settledPayments]
  );
  const cashCollectedCents = useMemo(
    () => settledPayments.filter((p) => p.method === 'CASH').reduce((s, p) => s + p.subtotal_cents, 0),
    [settledPayments]
  );

  const adjustSelection = (key: string, max: number, delta: number) => {
    setSelection((prev) => {
      const next = Math.max(0, Math.min(max, (prev[key] || 0) + delta));
      return { ...prev, [key]: next };
    });
  };

  const handleSelectAllRemaining = () => {
    const next: Record<string, number> = {};
    for (const g of groupedAvailable) {
      next[g.key] = g.items.length;
    }
    setSelection(next);
  };

  const handleOpenCodiForSelected = () => {
    setCheckoutCustomCents(undefined);
    setShowCheckout(true);
  };

  const handleOpenCodiForCustomAmount = (cents: number) => {
    if (cents < 1 || cents > availableCents) {
      alert('El monto debe ser mayor a $0.00 y no superar lo disponible');
      return;
    }
    setCheckoutCustomCents(cents);
    setShowCheckout(true);
  };

  const handleSplitDish = async (parts: number) => {
    if (!splitTargetItem || !Number.isFinite(parts) || parts < 1 || parts > 20) {
      alert('Ingresa un número válido entre 1 y 20');
      return;
    }
    setBusyAction(true);
    try {
      const res = await fetch(`/api/bills/${billId}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'split', itemId: splitTargetItem.id, parts }),
      });
      const d = await res.json();
      if (!res.ok) alert(d.error || 'No se pudo dividir');
      setSplitTargetItem(null);
      setCustomSplitParts('');
      setSelection({});
      loadBillData();
    } finally {
      setBusyAction(false);
    }
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinChecking(true);
    try {
      const res = await fetch('/api/venue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify-pin', pin: pinInput.trim(), billId }),
      });
      if (res.ok) {
        sessionStorage.setItem('salda_staff_pin', pinInput.trim());
        setStaffPin(pinInput.trim());
        setShowPinModal(false);
        setPinInput('');
      } else {
        alert('PIN incorrecto');
      }
    } finally {
      setPinChecking(false);
    }
  };

  const handlePayCash = async (payAllRemaining = false) => {
    if (!staffPin) return;
    const ids = payAllRemaining ? availableItems.map((i) => i.id) : selectedIds;
    if (ids.length === 0) return;

    const ok = confirm(
      `¿Confirmar pago en EFECTIVO por ${formatMxn(
        payAllRemaining ? availableCents : selectedSubtotalCents
      )}?`
    );
    if (!ok) return;

    setBusyAction(true);
    try {
      const res = await fetch('/api/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billId,
          itemIds: ids,
          payerName: 'Efectivo (Mesero)',
          method: 'CASH',
          staffPin,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        alert(d.error || 'Error registrando efectivo');
      } else {
        setSelection({});
        loadBillData();
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!staffPin) return;
    if (!confirm('¿Quitar este platillo de la cuenta?')) return;
    await fetch(`/api/bills/${billId}/items?itemId=${itemId}&pin=${staffPin}`, {
      method: 'DELETE',
    });
    setSelection({});
    loadBillData();
  };

  const handleAddRound = async () => {
    if (!staffPin) return;
    const itemsToSend = Object.entries(roundCart)
      .map(([id, quantity]) => {
        const m = menuItems.find((x) => x.id === id);
        return m && quantity > 0 ? { name: m.name, quantity, price_cents: m.price_cents } : null;
      })
      .filter(Boolean);

    if (itemsToSend.length === 0) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/bills/${billId}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', staffPin, items: itemsToSend }),
      });
      if (res.ok) {
        setRoundCart({});
        setShowAddRound(false);
        loadBillData();
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleCloseTable = async () => {
    if (!staffPin) return;
    if (!confirm('¿Liberar esta mesa y cerrar la cuenta?')) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/bills/${billId}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffPin }),
      });
      if (res.ok) {
        router.push('/mesero');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopyUrl = () => {
    if (typeof window === 'undefined') return;
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Cargando cuenta en vivo...
      </main>
    );
  }

  if (!bill) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
        <h1 className="text-xl font-bold text-slate-900">Cuenta no encontrada</h1>
        <Link href="/" className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">
          Ir al inicio
        </Link>
      </main>
    );
  }

  if (bill.status === 'CLOSED') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
        <div className="max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="mt-3 text-xl font-extrabold text-slate-900">Cuenta cerrada</h1>
          <p className="mt-1 text-sm text-slate-500">
            Esta cuenta ya fue saldada y liberada por el mesero.
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <Link href="/" className="rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white">
              Volver al inicio
            </Link>
            <Link href="/mesero" className="text-xs font-semibold text-slate-500">
              Ir al panel de mesero
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  return (
    <main className="min-h-screen bg-slate-50 pb-40 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Link
              href={cameFromMesero || staffPin ? '/mesero' : venueSlug ? `/ir/${venueSlug}` : '/'}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold text-slate-900">{bill.title}</h1>
                {bill.short_code && (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-extrabold text-slate-700">
                    #{bill.short_code}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">{venueName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowShareModal(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Share2 className="h-3.5 w-3.5" /> QR
            </button>
            <button
              onClick={() => {
                if (staffPin) {
                  sessionStorage.removeItem('salda_staff_pin');
                  setStaffPin(null);
                } else {
                  setShowPinModal(true);
                }
              }}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold ${
                staffPin
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ChefHat className="h-3.5 w-3.5" />
              {staffPin ? 'Mesero ON' : 'Soy Mesero'}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-2xl space-y-5 px-4 pt-5">
        <section
          className={`rounded-2xl border p-5 shadow-sm ${
            remainingCents === 0
              ? 'border-emerald-300 bg-gradient-to-br from-emerald-50 to-teal-50'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {remainingCents === 0 ? '¡Cuenta 100% Saldada!' : 'Falta por pagar'}
              </span>
              <p className="mt-0.5 text-3xl font-extrabold text-slate-900">
                {formatMxn(remainingCents)}
              </p>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-500">Total mesa</span>
              <p className="text-sm font-bold text-slate-800">{formatMxn(totalCents)}</p>
              {bill.tip_cents > 0 && (
                <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                  + {formatMxn(bill.tip_cents)} propinas
                </p>
              )}
            </div>
          </div>

          <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="mt-2 flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Pagado: {formatMxn(paidCents)} ({progressPct}%)</span>
            {availableCents > 0 && (
              <button
                onClick={handleSelectAllRemaining}
                className="text-emerald-700 hover:underline"
              >
                Seleccionar todo lo que falta
              </button>
            )}
          </div>
        </section>

        {staffPin && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-white shadow-sm">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                <ChefHat className="h-4 w-4" /> Controles de Mesero / Caja
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowAddRound(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-bold hover:bg-white/25"
                >
                  <Plus className="h-3.5 w-3.5" /> Otra ronda
                </button>
                <button
                  onClick={handleCloseTable}
                  disabled={busyAction}
                  className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold hover:bg-emerald-500"
                >
                  Liberar mesa
                </button>
              </div>
            </div>

            {availableCents > 0 && (
              <button
                onClick={() => handlePayCash(true)}
                disabled={busyAction}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
              >
                <Banknote className="h-4 w-4" />
                Marcar todo lo restante ({formatMxn(availableCents)}) como EFECTIVO
              </button>
            )}
          </section>
        )}

        {bill.is_total_only && availableCents > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Dividir saldo disponible</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Paga una fracción igual o escribe el monto que tú quieras aportar:
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {[2, 3, 4].map((n) => {
                const partCents = Math.ceil(availableCents / n);
                return (
                  <button
                    key={n}
                    onClick={() => handleOpenCodiForCustomAmount(partCents)}
                    className="rounded-xl border border-slate-200 bg-slate-50 py-2 text-center hover:border-emerald-500 hover:bg-emerald-50"
                  >
                    <span className="block text-[11px] font-semibold text-slate-500">
                      Entre {n}
                    </span>
                    <span className="text-sm font-extrabold text-slate-900">
                      {formatMxn(partCents)}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex gap-2">
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={customPayPesos}
                onChange={(e) => setCustomPayPesos(e.target.value)}
                placeholder="Otro monto (ej. 150.00)"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold focus:border-emerald-500 focus:outline-none"
              />
              <button
                onClick={() =>
                  handleOpenCodiForCustomAmount(
                    Math.round(parseFloat(customPayPesos || '0') * 100)
                  )
                }
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Pagar monto
              </button>
            </div>
          </section>
        )}

        {groupedAvailable.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">¿Qué vas a pagar tú?</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Toca <strong>+</strong> en lo que consumiste o divide un platillo compartido.
            </p>

            <div className="mt-3 divide-y divide-slate-100">
              {groupedAvailable.map((g) => {
                const count = Math.min(selection[g.key] || 0, g.items.length);
                const firstItem = g.items[0];
                const hasLockedSibling = Boolean(
                  firstItem.split_group_id &&
                    items.some(
                      (other) =>
                        other.split_group_id === firstItem.split_group_id &&
                        other.status !== 'AVAILABLE'
                    )
                );
                const canSplitOrEdit =
                  !bill.is_total_only &&
                  (g.minCents >= 2 ||
                    (!hasLockedSibling && Boolean(g.splitLabel) && g.items.length >= 2));
                return (
                  <div key={g.key} className="flex items-center justify-between gap-2 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-slate-900">{g.name}</p>
                        {g.splitLabel && (
                          <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                            {g.splitLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        <strong className="text-slate-700">
                          {g.minCents === g.maxCents
                            ? formatMxn(g.minCents)
                            : `~${formatMxn(g.minCents)}`}
                        </strong>{' '}
                        c/u ·{' '}
                        {g.items.length === 1
                          ? '1 disponible'
                          : `${g.items.length} disponibles`}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {canSplitOrEdit && (
                        <button
                          type="button"
                          onClick={() => setSplitTargetItem(g.items[0])}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                        >
                          <Divide className="h-3 w-3" />
                          {g.splitLabel ? 'Cambiar ÷' : 'Dividir'}
                        </button>
                      )}

                      {staffPin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(g.items[0].id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Eliminar ítem"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}

                      <div className="ml-1 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => adjustSelection(g.key, g.items.length, -1)}
                          disabled={count === 0}
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 disabled:opacity-30"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-5 text-center text-sm font-extrabold">{count}</span>
                        <button
                          type="button"
                          onClick={() => adjustSelection(g.key, g.items.length, 1)}
                          disabled={count >= g.items.length}
                          className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white disabled:opacity-30"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {reservedItems.length > 0 && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800">
              <Clock className="h-3.5 w-3.5" />
              Pagándose en este momento
            </h3>
            <ul className="mt-2 space-y-1.5 text-xs text-amber-900">
              {reservedItems.map((it) => (
                <li key={it.id} className="flex justify-between">
                  <span>
                    {it.name} {it.split_label ? `(${it.split_label})` : ''} ·{' '}
                    <strong>{it.reserved_by}</strong> está pagando...
                  </span>
                  <span className="font-bold">{formatMxn(it.amount_cents)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {paidItems.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Ya pagados ({paidItems.length})
            </h3>
            <ul className="mt-2 divide-y divide-slate-100 text-xs">
              {paidItems.map((it) => (
                <li key={it.id} className="flex items-center justify-between py-2">
                  <div>
                    <span className="font-semibold text-slate-500 line-through">
                      {it.name} {it.split_label ? `(${it.split_label})` : ''}
                    </span>
                    <span className="ml-2 font-bold text-slate-800">· {it.paid_by}</span>
                    <span
                      className={`ml-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                        it.payment_method === 'CASH'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {it.payment_method === 'CASH' ? 'Efectivo' : 'CoDi'}
                    </span>
                  </div>
                  <span className="font-bold text-slate-600">{formatMxn(it.amount_cents)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {settledPayments.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
            <h3 className="font-bold uppercase tracking-wider text-slate-400">
              Resumen de pagos en tiempo real
            </h3>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-emerald-50 p-3">
                <span className="text-emerald-700">Recibido en CoDi ($0 com.)</span>
                <p className="mt-0.5 text-base font-extrabold text-emerald-900">
                  {formatMxn(codiCollectedCents)}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <span className="text-amber-700">Recibido en Efectivo</span>
                <p className="mt-0.5 text-base font-extrabold text-amber-900">
                  {formatMxn(cashCollectedCents)}
                </p>
              </div>
            </div>
          </section>
        )}
      </div>

      {selectedIds.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-4px_20px_rgba(0,0,0,0.08)]">
          <div className="mx-auto max-w-2xl">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600">Propina opcional:</span>
              <div className="flex gap-1.5">
                {[0, 10, 15].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setTipPercent(pct)}
                    className={`rounded-lg px-2.5 py-1 font-bold ${
                      tipPercent === pct ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {pct === 0 ? 'Sin propina' : `${pct}%`}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleOpenCodiForSelected}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700"
              >
                <Sparkles className="h-4 w-4" />
                Pagar {formatMxn(selectedSubtotalCents + tipCents)} con CoDi
              </button>

              {staffPin && (
                <button
                  type="button"
                  onClick={() => handlePayCash(false)}
                  disabled={busyAction}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-3.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                >
                  <Banknote className="h-4 w-4" />
                  Efectivo
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showCheckout && (
        <CodiCheckoutModal
          billId={billId}
          selectedItemIds={checkoutCustomCents ? undefined : selectedIds}
          customAmountCents={checkoutCustomCents}
          subtotalCents={checkoutCustomCents ?? selectedSubtotalCents}
          tipCents={checkoutCustomCents ? 0 : tipCents}
          onClose={() => {
            setShowCheckout(false);
            setSelection({});
            loadBillData();
          }}
          onSuccess={() => {
            setSelection({});
            loadBillData();
          }}
        />
      )}

      {/* MODAL DIVIDIR PLATILLO MEJORADO (2..6 + PERSONALIZADO + QUITAR DIVISIÓN) */}
      {splitTargetItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-xs rounded-2xl bg-white p-5 text-center shadow-xl">
            <Users className="mx-auto h-8 w-8 text-indigo-600" />
            <h3 className="mt-2 text-base font-extrabold text-slate-900">
              Dividir {splitTargetItem.name}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {splitTargetItem.split_group_id
                ? 'Si nadie ha pagado aún, se re-dividirá el platillo completo.'
                : `Costo: ${formatMxn(splitTargetItem.amount_cents)}. ¿Entre cuántas personas?`}
            </p>

            <div className="mt-4 grid grid-cols-5 gap-1.5">
              {[2, 3, 4, 5, 6].map((n) => (
                <button
                  key={n}
                  disabled={busyAction}
                  onClick={() => handleSplitDish(n)}
                  className="rounded-xl border border-slate-200 py-2 text-sm font-extrabold hover:border-indigo-500 hover:bg-indigo-50"
                >
                  ÷{n}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSplitDish(parseInt(customSplitParts || '0', 10));
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="number"
                min={2}
                max={20}
                value={customSplitParts}
                onChange={(e) => setCustomSplitParts(e.target.value)}
                placeholder="Otro # (ej. 8)"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyAction || !customSplitParts}
                className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                Dividir
              </button>
            </form>

            {splitTargetItem.split_group_id && !items.some((o) => o.split_group_id === splitTargetItem.split_group_id && o.status !== 'AVAILABLE') && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleSplitDish(1)}
                className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Volver a 1 entero (quitar división)
              </button>
            )}

            <button
              onClick={() => {
                setSplitTargetItem(null);
                setCustomSplitParts('');
              }}
              className="mt-3 text-xs font-semibold text-slate-400"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {showShareModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-xs rounded-2xl bg-white p-6 text-center shadow-xl">
            <div className="flex justify-end">
              <button onClick={() => setShowShareModal(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <h3 className="text-base font-extrabold text-slate-900">Invita a la mesa</h3>
            <p className="mt-1 text-xs text-slate-500">
              {bill.short_code
                ? `Código de orden: #${bill.short_code}`
                : 'Escanea para entrar a esta cuenta'}
            </p>
            <div className="my-4 inline-block rounded-2xl border border-slate-200 p-3">
              <QRCodeSVG value={currentUrl} size={180} />
            </div>
            <button
              onClick={handleCopyUrl}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {copied ? '¡Link copiado!' : 'Copiar enlace de la mesa'}
            </button>
          </div>
        </div>
      )}

      {showPinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleVerifyPin}
            className="w-full max-w-xs rounded-2xl bg-white p-5 text-center shadow-xl"
          >
            <Lock className="mx-auto h-8 w-8 text-slate-900" />
            <h3 className="mt-2 text-base font-extrabold">Modo Mesero</h3>
            <p className="mt-1 text-xs text-emerald-700">PIN inicial de prueba: 1234</p>
            <input
              autoFocus
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••"
              className="mt-3 w-full rounded-xl border border-slate-300 py-2.5 text-center text-xl font-bold tracking-[0.35em]"
            />
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setShowPinModal(false)}
                className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={pinChecking}
                className="flex-1 rounded-xl bg-slate-900 py-2 text-xs font-bold text-white"
              >
                {pinChecking ? '...' : 'Activar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {showAddRound && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4">
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold">Agregar otra ronda</h3>
              <button onClick={() => setShowAddRound(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <div className="mt-3 divide-y divide-slate-100">
              {menuItems.map((m) => {
                const q = roundCart[m.id] || 0;
                return (
                  <div key={m.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <p className="font-bold">{m.name}</p>
                      <p className="text-xs text-slate-500">{formatMxn(m.price_cents)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          setRoundCart((p) => ({ ...p, [m.id]: Math.max(0, (p[m.id] || 0) - 1) }))
                        }
                        className="flex h-7 w-7 items-center justify-center rounded-lg border"
                      >
                        -
                      </button>
                      <span className="w-4 text-center font-bold">{q}</span>
                      <button
                        onClick={() => setRoundCart((p) => ({ ...p, [m.id]: (p[m.id] || 0) + 1 }))}
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              onClick={handleAddRound}
              disabled={busyAction}
              className="mt-4 w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white"
            >
              {busyAction ? 'Agregando...' : 'Agregar a la mesa'}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}