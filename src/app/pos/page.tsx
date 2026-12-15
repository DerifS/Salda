'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Plus,
  Minus,
  Trash2,
  ExternalLink,
  CheckCircle2,
  Utensils,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { Bill, MenuItem, RestaurantTable, Venue, formatMxn } from '@/types';

export default function PosPage() {
  const [venue, setVenue] = useState<Venue | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [activeBills, setActiveBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);

  // Constructor de orden
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [customTitle, setCustomTitle] = useState('');
  const [targetBillIdForRound, setTargetBillIdForRound] = useState<string>('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [totalOnlyMode, setTotalOnlyMode] = useState(false);
  const [totalOnlyMxn, setTotalOnlyMxn] = useState('');
  const [staffPin, setStaffPin] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Gestión rápida de catálogo
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('Tacos');
  const [newItemPriceMxn, setNewItemPriceMxn] = useState('');
  const [addingMenuItem, setAddingMenuItem] = useState(false);

  const loadPosData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/menu');
      const data = await res.json();
      if (res.ok) {
        setVenue(data.venue);
        setMenuItems(data.menuItems ?? []);
        setTables(data.tables ?? []);
        setActiveBills(data.activeBills ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPosData();
  }, [loadPosData]);

  function changeQty(itemId: string, delta: number) {
    setCart((prev) => {
      const next = (prev[itemId] ?? 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: next };
    });
  }

  const cartItemsList = Object.entries(cart)
    .map(([id, qty]) => {
      const item = menuItems.find((m) => m.id === id);
      return item ? { item, qty } : null;
    })
    .filter(Boolean) as { item: MenuItem; qty: number }[];

  const cartTotalCents = cartItemsList.reduce(
    (acc, entry) => acc + entry.item.price_cents * entry.qty,
    0
  );

  async function handleSubmitOrder(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingOrder(true);
    try {
      // Caso A: Agregar ronda a cuenta existente
      if (targetBillIdForRound) {
        if (cartItemsList.length === 0) {
          alert('Selecciona al menos un platillo para agregar a la ronda');
          return;
        }
        const res = await fetch(`/api/bills/${targetBillIdForRound}/items`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            staffPin,
            items: cartItemsList.map(({ item, qty }) => ({
              name: item.name,
              quantity: qty,
              price_cents: item.price_cents,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo agregar la ronda');

        setCart({});
        setTargetBillIdForRound('');
        alert('¡Ronda agregada a la cuenta!');
        await loadPosData();
        return;
      }

    // Caso B: Crear nueva cuenta
      const body: Record<string, unknown> = {
        staffPin,
        tableId: selectedTableId || undefined,
        title: customTitle.trim() || undefined,
        isTotalOnly: totalOnlyMode,
      };

      if (totalOnlyMode) {
        const cents = Math.round((parseFloat(totalOnlyMxn) || 0) * 100);
        if (cents < 1) {
          alert('Ingresa un monto total válido');
          return;
        }
        body.totalCents = cents;
        body.totalOnlyCents = cents;
      } else {
        if (cartItemsList.length === 0) {
          alert('Agrega platillos del menú o activa el modo "Solo total"');
          return;
        }
        body.items = cartItemsList.map(({ item, qty }) => ({
          name: item.name,
          quantity: qty,
          price_cents: item.price_cents,
        }));
      }

      const res = await fetch('/api/bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error creando cuenta');

      setCart({});
      setCustomTitle('');
      setSelectedTableId('');
      setTotalOnlyMxn('');
      await loadPosData();
      alert(`Cuenta creada: #${data.bill.short_code} (${data.bill.title})`);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Error en operación');
    } finally {
      setSubmittingOrder(false);
    }
  }

  async function handleCloseBill(billId: string) {
    const pin = window.prompt('Ingresa el PIN de mesero para liberar/cerrar esta cuenta:');
    if (!pin) return;
    const res = await fetch(`/api/bills/${billId}/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ staffPin: pin }),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'No se pudo cerrar la cuenta');
      return;
    }
    await loadPosData();
  }

  async function handleAddMenuItem(e: React.FormEvent) {
    e.preventDefault();
    const priceCents = Math.round((parseFloat(newItemPriceMxn) || 0) * 100);
    if (!newItemName.trim() || priceCents < 1 || !staffPin) {
      alert('Completa nombre, precio y PIN de mesero');
      return;
    }
    setAddingMenuItem(true);
    try {
      const res = await fetch('/api/menu', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newItemName.trim(),
          category: newItemCategory.trim() || 'General',
          priceCents,
          staffPin,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error guardando platillo');
      setNewItemName('');
      setNewItemPriceMxn('');
      await loadPosData();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Error agregando platillo');
    } finally {
      setAddingMenuItem(false);
    }
  }

  async function handleDeleteMenuItem(itemId: string) {
    if (!staffPin) {
      alert('Escribe tu PIN de mesero arriba antes de eliminar platillos');
      return;
    }
    const res = await fetch(
      `/api/menu?id=${encodeURIComponent(itemId)}&pin=${encodeURIComponent(staffPin)}`,
      { method: 'DELETE' }
    );
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'PIN incorrecto');
      return;
    }
    await loadPosData();
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-16">
      <header className="bg-slate-900 text-white px-5 py-4">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/" className="p-2 rounded-xl bg-white/10 hover:bg-white/15">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="font-bold text-lg">
                POS · {venue?.name || 'Salda'}
              </h1>
              <p className="text-xs text-slate-400">Gestión de mesas, comandas y menú</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-xl">
              <Lock className="w-4 h-4 text-emerald-400" />
              <input
                type="password"
                inputMode="numeric"
                placeholder="PIN Mesero"
                value={staffPin}
                onChange={(e) => setStaffPin(e.target.value)}
                className="bg-transparent text-sm w-24 focus:outline-none placeholder:text-slate-400 font-mono"
              />
            </div>
            <button
              onClick={loadPosData}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/15 cursor-pointer"
              title="Actualizar"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Columna Izquierda: Mesas y Cuentas Activas */}
        <div className="lg:col-span-5 space-y-6">
          {/* Mapa rápido de Mesas */}
          <section className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
            <h2 className="font-bold text-base">Mesas del local</h2>
            {tables.length === 0 ? (
              <p className="text-xs text-slate-500">No hay mesas registradas aún.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2.5">
                {tables.map((t) => {
                  const occupied = Boolean(t.active_bill_id);
                  return (
                    <div
                      key={t.id}
                      className={`p-3 rounded-xl border text-center space-y-1 ${
                        occupied
                          ? 'bg-amber-50 border-amber-300'
                          : 'bg-emerald-50/60 border-emerald-200'
                      }`}
                    >
                      <p className="font-bold text-sm">{t.label}</p>
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                          occupied
                            ? 'bg-amber-200 text-amber-900'
                            : 'bg-emerald-200 text-emerald-900'
                        }`}
                      >
                        {occupied ? 'Ocupada' : 'Libre'}
                      </span>
                      {occupied && t.active_bill_id && (
                        <Link
                          href={`/b/${t.active_bill_id}`}
                          className="block text-[11px] font-bold text-indigo-600 hover:underline pt-1"
                        >
                          Ver cuenta →
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Órdenes Activas */}
          <section className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
            <h2 className="font-bold text-base">Cuentas abiertas ({activeBills.length})</h2>
            {activeBills.length === 0 ? (
              <p className="text-xs text-slate-500">No hay cuentas abiertas en este momento.</p>
            ) : (
              <div className="space-y-2.5">
                {activeBills.map((b) => (
                  <div
                    key={b.id}
                    className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-slate-900 text-white">
                          #{b.short_code}
                        </span>
                        <span className="font-bold text-sm">{b.title}</span>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          b.status === 'SETTLED' ? 'text-emerald-600' : 'text-amber-600'
                        }`}
                      >
                        {b.status === 'SETTLED' ? 'Pagada al 100% (lista para cerrar)' : 'En consumo'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        href={`/b/${b.id}`}
                        target="_blank"
                        className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                        title="Abrir vista del cliente"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </Link>
                      <button
                        onClick={() => handleCloseBill(b.id)}
                        className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                      >
                        Cerrar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Columna Derecha: Nueva Comanda / Ronda y Menú */}
        <div className="lg:col-span-7 space-y-6">
          <form
            onSubmit={handleSubmitOrder}
            className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-lg flex items-center gap-2">
                <Utensils className="w-5 h-5 text-emerald-600" />
                {targetBillIdForRound ? 'Agregar ronda a cuenta existente' : 'Nueva orden'}
              </h2>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={totalOnlyMode}
                  disabled={Boolean(targetBillIdForRound)}
                  onChange={(e) => setTotalOnlyMode(e.target.checked)}
                />
                Modo Solo Total (sin desglose)
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Agregar ronda a cuenta abierta (opcional)
                </label>
                <select
                  value={targetBillIdForRound}
                  onChange={(e) => {
                    setTargetBillIdForRound(e.target.value);
                    if (e.target.value) setTotalOnlyMode(false);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">-- Crear cuenta nueva --</option>
                  {activeBills
                    .filter((b) => !b.is_total_only)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        #{b.short_code} - {b.title}
                      </option>
                    ))}
                </select>
              </div>

              {!targetBillIdForRound && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    Asignar a Mesa (opcional)
                  </label>
                  <select
                    value={selectedTableId}
                    onChange={(e) => setSelectedTableId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Para llevar / Mostrador</option>
                    {tables
                      .filter((t) => !t.active_bill_id)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>

            {!targetBillIdForRound && (
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Nombre o identificador de orden (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej. Familia Pérez / Barra 2"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            )}

            {totalOnlyMode ? (
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Monto total de la cuenta (MXN)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="Ej. 450.00"
                  value={totalOnlyMxn}
                  onChange={(e) => setTotalOnlyMxn(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold text-lg"
                />
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {menuItems.map((item) => {
                  const qty = cart[item.id] ?? 0;
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-sm">{item.name}</p>
                        <p className="text-xs text-slate-500">
                          {item.category} · {formatMxn(item.price_cents)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => changeQty(item.id, -1)}
                          className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-6 text-center font-bold text-sm">{qty}</span>
                        <button
                          type="button"
                          onClick={() => changeQty(item.id, 1)}
                          className="w-8 h-8 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMenuItem(item.id)}
                          title="Quitar del catálogo (requiere PIN)"
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="submit"
              disabled={submittingOrder}
              className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5" />
              {submittingOrder
                ? 'Guardando...'
                : targetBillIdForRound
                ? `Agregar ronda (${formatMxn(cartTotalCents)})`
                : totalOnlyMode
                ? 'Abrir cuenta con monto total'
                : `Abrir cuenta (${formatMxn(cartTotalCents)})`}
            </button>
          </form>

          {/* Agregar nuevo platillo al catálogo */}
          <form
            onSubmit={handleAddMenuItem}
            className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3"
          >
            <h3 className="font-bold text-sm text-slate-700">
              Agregar platillo nuevo al catálogo (requiere PIN arriba)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                placeholder="Nombre (ej. Quesadilla)"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                placeholder="Categoría"
                value={newItemCategory}
                onChange={(e) => setNewItemCategory(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Precio MXN"
                value={newItemPriceMxn}
                onChange={(e) => setNewItemPriceMxn(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={addingMenuItem}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              {addingMenuItem ? 'Guardando...' : '+ Guardar en menú'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}