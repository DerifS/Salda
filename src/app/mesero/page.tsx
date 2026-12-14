'use client';

import { useEffect, useState } from 'react';
import TicketScanner, { ScannedItem } from '@/components/TicketScanner';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  ChefHat,
  Plus,
  Minus,
  Trash2,
  Printer,
  Utensils,
  Hash,
  ExternalLink,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { formatMxn, MenuItem, RestaurantTable } from '@/lib/types';

interface ActiveBillSummary {
  id: string;
  title: string;
  short_code: string | null;
  status: 'OPEN' | 'SETTLED';
  table_id: string | null;
}

export default function MeseroPage() {
  const router = useRouter();
  const [pinInput, setPinInput] = useState('');
  const [unlockedPin, setUnlockedPin] = useState<string | null>(null);
  const [pinError, setPinError] = useState('');

  const [tab, setTab] = useState<'mesas' | 'nueva' | 'catalogo' | 'qrs'>('mesas');
  const [venueName, setVenueName] = useState('Taquería El Güero');
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [activeBills, setActiveBills] = useState<ActiveBillSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [originUrl, setOriginUrl] = useState('https://salda-iota.vercel.app');

  // Estado para "Abrir Nueva Cuenta"
  const [targetType, setTargetType] = useState<'table' | 'code'>('table');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [customTitle, setCustomTitle] = useState('');
  const [orderMode, setOrderMode] = useState<'pos' | 'ticket' | 'total'>('pos');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [totalOnlyPesos, setTotalOnlyPesos] = useState('');
  const [submittingBill, setSubmittingBill] = useState(false);

  // Estado para agregar platillo al catálogo guardado
  const [newItemName, setNewItemName] = useState('');
  const [newItemCat, setNewItemCat] = useState('Tacos');
  const [newItemPrice, setNewItemPrice] = useState('');

  const fetchDashboard = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/menu');
      const data = await res.json();
      if (res.ok) {
        setVenueName(data.venue?.name || 'Taquería El Güero');
        setMenuItems(data.menuItems || []);
        setTables(data.tables || []);
        setActiveBills(data.activeBills || []);
        const firstFree = (data.tables || []).find((t: RestaurantTable) => !t.active_bill_id);
        if (firstFree && !selectedTableId) {
          setSelectedTableId(firstFree.id);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOriginUrl(window.location.origin);
      const savedPin = sessionStorage.getItem('salda_staff_pin');
      if (savedPin) setUnlockedPin(savedPin);
    }
    fetchDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === '1234') {
      sessionStorage.setItem('salda_staff_pin', pinInput.trim());
      setUnlockedPin(pinInput.trim());
      setPinError('');
    } else {
      setPinError('PIN incorrecto (para la demo usa: 1234)');
    }
  };

  const adjustCart = (itemId: string, delta: number) => {
    setCart((prev) => {
      const nextQty = Math.max(0, (prev[itemId] || 0) + delta);
      if (nextQty === 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: nextQty };
    });
  };

  const cartItemsList = Object.entries(cart)
    .map(([id, quantity]) => {
      const found = menuItems.find((m) => m.id === id);
      return found ? { ...found, quantity } : null;
    })
    .filter(Boolean) as (MenuItem & { quantity: number })[];

  const cartTotalCents = cartItemsList.reduce(
    (sum, it) => sum + it.price_cents * it.quantity,
    0
  );

  const handleCreateBill = async () => {
    setSubmittingBill(true);
    try {
      const payload: Record<string, unknown> = {
        tableId: targetType === 'table' ? selectedTableId : undefined,
        title: customTitle.trim() || undefined,
      };

      if (orderMode === 'pos') {
        if (cartItemsList.length === 0) {
          alert('Selecciona al menos un platillo del menú');
          setSubmittingBill(false);
          return;
        }
        payload.items = cartItemsList.map((i) => ({
          name: i.name,
          quantity: i.quantity,
          price_cents: i.price_cents,
        }));
      } else {
        const cents = Math.round(parseFloat(totalOnlyPesos || '0') * 100);
        if (!cents || cents < 1) {
          alert('Ingresa un monto total válido');
          setSubmittingBill(false);
          return;
        }
        payload.totalCents = cents;
      }

      const res = await fetch('/api/bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'No se pudo abrir la cuenta');
        return;
      }

      setCart({});
      setTotalOnlyPesos('');
      setCustomTitle('');
      router.push(`/mesa/${data.bill.id}`);
    } finally {
      setSubmittingBill(false);
    }
  };
  const handleCreateFromTicket = async (scannedItems: ScannedItem[]) => {
  setSubmittingBill(true);
  try {
    const res = await fetch('/api/bills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tableId: targetType === 'table' ? selectedTableId : undefined,
        title: customTitle.trim() || undefined,
        items: scannedItems,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'No se pudo abrir la cuenta');
      return;
    }
    router.push(`/mesa/${data.bill.id}`);
  } finally {
    setSubmittingBill(false);
  }
};

  const handleAddMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceCents = Math.round(parseFloat(newItemPrice || '0') * 100);
    if (!newItemName.trim() || priceCents < 1) return;

    const res = await fetch('/api/menu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newItemName.trim(),
        category: newItemCat.trim() || 'General',
        priceCents,
        staffPin: unlockedPin,
      }),
    });
    if (res.ok) {
      setNewItemName('');
      setNewItemPrice('');
      fetchDashboard();
    } else {
      const d = await res.json();
      alert(d.error || 'Error guardando');
    }
  };

  const handleDeleteMenuItem = async (id: string) => {
    const res = await fetch(`/api/menu?id=${id}&pin=${unlockedPin}`, { method: 'DELETE' });
    if (res.ok) fetchDashboard();
  };

  if (!unlockedPin) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-center text-xl font-bold text-slate-900">Panel de Mesero</h1>
          <p className="mt-1 text-center text-sm text-slate-500">
            Ingresa el PIN del restaurante para administrar mesas y cobros en efectivo.
          </p>
          <p className="mt-2 rounded-lg bg-emerald-50 py-1.5 text-center text-xs font-semibold text-emerald-700">
            PIN de prueba para Demo: 1234
          </p>

          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="••••"
            className="mt-4 w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-2xl font-bold tracking-[0.4em] focus:border-emerald-500 focus:outline-none"
          />
          {pinError && <p className="mt-2 text-center text-xs text-rose-600">{pinError}</p>}

          <button
            type="submit"
            className="mt-4 w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800"
          >
            Entrar al panel
          </button>
          <Link
            href="/"
            className="mt-3 block text-center text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            ← Volver al inicio
          </Link>
        </form>
      </main>
    );
  }

  // Agrupar menú por categoría
  const categories = Array.from(new Set(menuItems.map((m) => m.category)));

  return (
    <main className="min-h-screen bg-slate-50 pb-20 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">{venueName}</h1>
              <p className="text-xs text-slate-500">Panel de Mesero y Caja</p>
            </div>
          </div>

          <button
            onClick={() => setTab('nueva')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Nueva cuenta
          </button>
        </div>

        {/* Subnavegación */}
        <div className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4 pb-2">
          {[
            { id: 'mesas', label: 'Mesas y Órdenes' },
            { id: 'nueva', label: 'Abrir Cuenta (POS)' },
            { id: 'catalogo', label: 'Editar Menú' },
            { id: 'qrs', label: 'QRs del Local' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                tab === t.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-6">
        {/* TAB 1: MESAS Y ÓRDENES */}
        {tab === 'mesas' && (
          <div className="space-y-8">
            <section>
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                Mesas Fijas (QR Permanente)
              </h2>
              {loading ? (
                <p className="mt-3 text-sm text-slate-500">Cargando mesas...</p>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {tables.map((t) => {
                    const active = activeBills.find((b) => b.id === t.active_bill_id);
                    const isSettled = active?.status === 'SETTLED';
                    return (
                      <div
                        key={t.id}
                        className={`rounded-2xl border p-4 shadow-sm ${
                          active
                            ? isSettled
                              ? 'border-emerald-300 bg-emerald-50'
                              : 'border-amber-200 bg-white'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-lg font-extrabold text-slate-900">{t.label}</span>
                          {active ? (
                            isSettled ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                            ) : (
                              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                            )
                          ) : (
                            <span className="text-xs font-semibold text-slate-400">Libre</span>
                          )}
                        </div>

                        {active ? (
                          <div className="mt-3">
                            <p className="text-xs font-semibold text-slate-600">
                              {isSettled ? '¡100% Saldada!' : `Código #${active.short_code}`}
                            </p>
                            <Link
                              href={`/mesa/${active.id}`}
                              className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-xl bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800"
                            >
                              Ver cuenta <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setTargetType('table');
                              setSelectedTableId(t.id);
                              setTab('nueva');
                            }}
                            className="mt-4 inline-flex w-full items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                          >
                            <Plus className="h-3.5 w-3.5" /> Abrir aquí
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section>
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                Todas las Órdenes Abiertas (incluye Modo Barra / Taquería)
              </h2>
              {activeBills.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                  No hay cuentas abiertas en este momento.
                </p>
              ) : (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {activeBills.map((b) => (
                    <Link
                      key={b.id}
                      href={`/mesa/${b.id}`}
                      className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-emerald-400"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{b.title}</span>
                          {b.short_code && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-extrabold text-slate-700">
                              #{b.short_code}
                            </span>
                          )}
                        </div>
                        <span
                          className={`mt-1 inline-block text-xs font-semibold ${
                            b.status === 'SETTLED' ? 'text-emerald-600' : 'text-amber-600'
                          }`}
                        >
                          {b.status === 'SETTLED' ? '100% Saldada (lista para liberar)' : 'Abierta'}
                        </span>
                      </div>
                      <ExternalLink className="h-4 w-4 text-slate-400" />
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: ABRIR NUEVA CUENTA (POS RÁPIDO) */}
        {tab === 'nueva' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              {/* Destino */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="text-sm font-bold text-slate-900">1. ¿Dónde va esta cuenta?</h2>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTargetType('table')}
                    className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold ${
                      targetType === 'table'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Utensils className="h-4 w-4" />
                    Mesa Fija (QR en mesa)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetType('code')}
                    className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold ${
                      targetType === 'code'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Hash className="h-4 w-4" />
                    Orden Rápida (Código 3 dígitos)
                  </button>
                </div>

                {targetType === 'table' ? (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {tables.map((t) => {
                      const busy = Boolean(t.active_bill_id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={busy}
                          onClick={() => setSelectedTableId(t.id)}
                          className={`rounded-xl border py-2 text-xs font-bold ${
                            selectedTableId === t.id
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : busy
                              ? 'border-slate-100 bg-slate-100 text-slate-400 line-through'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {t.label} {busy ? '(Ocupada)' : ''}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Nombre opcional (ej. Barra - Chamarra roja)"
                    className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                )}
              </div>

              {/* Modo POS, Escanear Ticket o Solo Total */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">2. Agrega el consumo</h2>
                  <div className="flex rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setOrderMode('pos')}
                      className={`rounded-md px-3 py-1 text-xs font-bold ${
                        orderMode === 'pos' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                      }`}
                    >
                      Menú POS
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderMode('ticket')}
                      className={`rounded-md px-3 py-1 text-xs font-bold ${
                        orderMode === 'ticket' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                      }`}
                    >
                      Escanear Ticket
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderMode('total')}
                      className={`rounded-md px-3 py-1 text-xs font-bold ${
                        orderMode === 'total' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                      }`}
                    >
                      Solo Total ($)
                    </button>
                  </div>
                </div>

                {orderMode === 'pos' && (
                  <div className="mt-4 space-y-5">
                    {categories.map((cat) => (
                      <div key={cat}>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          {cat}
                        </h3>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {menuItems
                            .filter((m) => m.category === cat)
                            .map((item) => {
                              const qty = cart[item.id] || 0;
                              return (
                                <div
                                  key={item.id}
                                  className={`flex items-center justify-between rounded-xl border p-3 transition ${
                                    qty > 0
                                      ? 'border-emerald-500 bg-emerald-50/50'
                                      : 'border-slate-200 bg-white'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => adjustCart(item.id, 1)}
                                    className="flex-1 text-left"
                                  >
                                    <p className="text-sm font-bold text-slate-900">{item.name}</p>
                                    <p className="text-xs font-semibold text-emerald-700">
                                      {formatMxn(item.price_cents)}
                                    </p>
                                  </button>

                                  <div className="flex items-center gap-2">
                                    {qty > 0 && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => adjustCart(item.id, -1)}
                                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700"
                                        >
                                          <Minus className="h-3.5 w-3.5" />
                                        </button>
                                        <span className="w-4 text-center text-sm font-extrabold">
                                          {qty}
                                        </span>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => adjustCart(item.id, 1)}
                                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white"
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {orderMode === 'ticket' && (
                  <div className="mt-4">
                    <TicketScanner onConfirmItems={handleCreateFromTicket} />
                  </div>
                )}

                {orderMode === 'total' && (
                  <div className="mt-4">
                    <label className="text-xs font-semibold text-slate-600">
                      Monto total de la cuenta en pesos (ej. 640.00 o 0.05 para prueba)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={totalOnlyPesos}
                      onChange={(e) => setTotalOnlyPesos(e.target.value)}
                      placeholder="0.00"
                      className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-2xl font-extrabold text-slate-900 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Resumen para abrir */}
            <div className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-base font-bold text-slate-900">Resumen de orden</h3>

              {orderMode === 'ticket' ? (
                <p className="mt-3 text-sm text-slate-500">
                  Sube la foto del ticket impreso a la izquierda, revisa los renglones detectados y
                  presiona <strong>&quot;Confirmar y abrir mesa&quot;</strong>.
                </p>
              ) : (
                <>
                  {orderMode === 'pos' ? (
                    <>
                      {cartItemsList.length === 0 ? (
                        <p className="mt-3 text-sm text-slate-400">
                          Toca los platillos del menú para ir armando la cuenta.
                        </p>
                      ) : (
                        <ul className="mt-3 divide-y divide-slate-100 text-sm">
                          {cartItemsList.map((it) => (
                            <li key={it.id} className="flex justify-between py-2">
                              <span>
                                <strong>{it.quantity}x</strong> {it.name}
                              </span>
                              <span className="font-semibold">
                                {formatMxn(it.price_cents * it.quantity)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="mt-4 flex justify-between border-t border-slate-200 pt-3 text-base font-extrabold">
                        <span>Total</span>
                        <span className="text-emerald-700">{formatMxn(cartTotalCents)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="mt-4 flex justify-between text-base font-extrabold">
                      <span>Total directo</span>
                      <span className="text-emerald-700">
                        {formatMxn(Math.round(parseFloat(totalOnlyPesos || '0') * 100))}
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleCreateBill}
                    disabled={submittingBill}
                    className="mt-5 w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {submittingBill ? 'Abriendo cuenta...' : 'Abrir cuenta ahora'}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: EDITAR CATÁLOGO */}
        {tab === 'catalogo' && (
          <div className="grid gap-6 md:grid-cols-2">
            <form
              onSubmit={handleAddMenuItem}
              className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <h2 className="text-base font-bold text-slate-900">Agregar platillo al menú POS</h2>
              <div className="mt-4 space-y-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Nombre</label>
                  <input
                    required
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    placeholder="Ej. Quesadilla de chicharrón"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Categoría</label>
                    <input
                      value={newItemCat}
                      onChange={(e) => setNewItemCat(e.target.value)}
                      placeholder="Tacos / Bebidas"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Precio (MXN)</label>
                    <input
                      required
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={newItemPrice}
                      onChange={(e) => setNewItemPrice(e.target.value)}
                      placeholder="35.00"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
                >
                  Guardar en el menú
                </button>
              </div>
            </form>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">Platillos guardados</h2>
              <ul className="mt-3 divide-y divide-slate-100">
                {menuItems.map((m) => (
                  <li key={m.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <p className="font-semibold text-slate-900">{m.name}</p>
                      <p className="text-xs text-slate-400">
                        {m.category} · {formatMxn(m.price_cents)}
                      </p>
                    </div>
                    <button
                      onClick={() => handleDeleteMenuItem(m.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Quitar del menú"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* TAB 4: QRS IMPRIMIBLES DEL LOCAL */}
        {tab === 'qrs' && (
          <div>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">QRs fijos del restaurante</h2>
                <p className="text-xs text-slate-500">
                  Imprime y pega estos códigos. Nunca cambian aunque cambien los clientes.
                </p>
              </div>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white"
              >
                <Printer className="h-4 w-4" /> Imprimir
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {/* QR Único de Taquería / Barra */}
              <div className="flex flex-col items-center rounded-2xl border-2 border-emerald-500 bg-white p-5 text-center shadow-sm">
                <span className="rounded-full bg-emerald-100 px-3 py-0.5 text-[11px] font-bold text-emerald-800">
                  Modo Barra / Taquería
                </span>
                <h3 className="mt-2 text-lg font-extrabold">{venueName}</h3>
                <p className="mb-3 text-xs text-slate-500">Escanea e ingresa tu # de orden</p>
                <QRCodeSVG value={originUrl} size={150} />
                <p className="mt-3 text-[11px] font-semibold text-slate-400">{originUrl}</p>
              </div>

              {/* QRs por Mesa */}
              {tables.map((t) => {
                const tableUrl = `${originUrl}/m/${t.table_number}`;
                return (
                  <div
                    key={t.id}
                    className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm"
                  >
                    <span className="rounded-full bg-slate-100 px-3 py-0.5 text-[11px] font-bold text-slate-700">
                      QR Permanente
                    </span>
                    <h3 className="mt-2 text-lg font-extrabold">{t.label}</h3>
                    <p className="mb-3 text-xs text-slate-500">Escanea para dividir y pagar con CoDi</p>
                    <QRCodeSVG value={tableUrl} size={150} />
                    <p className="mt-3 text-[11px] font-semibold text-slate-400">{tableUrl}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}