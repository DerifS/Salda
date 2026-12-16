'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Plus,
  Minus,
  Trash2,
  Printer,
  Utensils,
  Hash,
  ExternalLink,
  CheckCircle2,
  Pencil,
  Check,
  X,
  Building2,
  RefreshCw,
  LogOut,
  ChefHat,
} from 'lucide-react';
import { supabasePublic } from '@/lib/supabase';
import { formatMxn, MenuItem, RestaurantTable, Venue } from '@/lib/types';
import TicketScanner, { ScannedItem } from '@/components/TicketScanner';

interface ActiveBillSummary {
  id: string;
  title: string;
  short_code: string | null;
  status: 'OPEN' | 'SETTLED';
  table_id: string | null;
}

interface WaiterSession {
  venueSlug: string;
  pin: string;
  venueName?: string;
}

export default function MeseroPage() {
  const router = useRouter();
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [role, setRole] = useState<'owner' | 'waiter'>('waiter');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [waiterSession, setWaiterSession] = useState<WaiterSession | null>(null);
  const [userSubtitle, setUserSubtitle] = useState('');

  const [tab, setTab] = useState<'mesas' | 'nueva' | 'catalogo' | 'qrs' | 'ajustes'>('mesas');
  const [venue, setVenue] = useState<Venue | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [activeBills, setActiveBills] = useState<ActiveBillSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [originUrl, setOriginUrl] = useState('https://salda-iota.vercel.app');

  // Abrir Nueva Cuenta
  const [targetType, setTargetType] = useState<'table' | 'code'>('table');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [customTitle, setCustomTitle] = useState('');
  const [orderMode, setOrderMode] = useState<'pos' | 'ticket' | 'total'>('pos');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [totalOnlyPesos, setTotalOnlyPesos] = useState('');
  const [submittingBill, setSubmittingBill] = useState(false);

  // Agregar / Editar Platillos en Catálogo (solo Dueño)
  const [newItemName, setNewItemName] = useState('');
  const [newItemCat, setNewItemCat] = useState('Tacos');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editCat, setEditCat] = useState('');
  const [editPrice, setEditPrice] = useState('');

  // Ajustes del local, Banco CoDi y Mesas (solo Dueño)
  const [venueNameInput, setVenueNameInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [savingVenue, setSavingVenue] = useState(false);
  const [holderName, setHolderName] = useState('');
  const [clabe, setClabe] = useState('');
  const [entityType, setEntityType] = useState<'PERSON' | 'BUSINESS'>('PERSON');
  const [taxId, setTaxId] = useState('');
  const [savingBank, setSavingBank] = useState(false);
  const [newTableNum, setNewTableNum] = useState('');
  const [newTableLabel, setNewTableLabel] = useState('');
  const [savingTable, setSavingTable] = useState(false);

  const venueName = venue?.name || waiterSession?.venueName || 'Mi Negocio';
  const venueSlug = venue?.slug || waiterSession?.venueSlug || 'los-carnales';

  const authHeaders = (tokenOverride?: string | null, waiterOverride?: WaiterSession | null) => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const tok = tokenOverride !== undefined ? tokenOverride : accessToken;
  let ws = waiterOverride !== undefined ? waiterOverride : waiterSession;

  if (!ws && typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('salda_waiter_session');
      if (raw) ws = JSON.parse(raw) as WaiterSession;
    } catch {}
  }

  if (tok && !ws) {
    headers.Authorization = `Bearer ${tok}`;
  } else if (ws) {
    headers['x-venue-slug'] = ws.venueSlug;
    headers['x-staff-pin'] = ws.pin;
  }
  return headers;
};

  const fetchDashboard = async (
    tokenOverride?: string | null,
    waiterOverride?: WaiterSession | null
  ) => {
    setLoading(true);
    try {
      const res = await fetch('/api/menu', {
        headers: authHeaders(tokenOverride, waiterOverride),
      });
      if (res.status === 401 || res.status === 404) {
        localStorage.removeItem('salda_waiter_session');
        router.replace('/login');
        return;
      }
      const data = await res.json();
      if (res.ok) {
        if (data.role === 'owner' || data.role === 'waiter') {
          setRole(data.role);
        }
        setVenue(data.venue || null);
        setVenueNameInput(data.venue?.name || '');
        setMenuItems(data.menuItems || []);
        const sortedTables = [...(data.tables || [])].sort((a, b) =>
          a.table_number.localeCompare(b.table_number, undefined, { numeric: true })
        );
        setTables(sortedTables);
        setActiveBills(data.activeBills || []);
        const firstFree = sortedTables.find((t: RestaurantTable) => !t.active_bill_id);
        if (firstFree) {
          setSelectedTableId((prev) => prev || firstFree.id);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOriginUrl(window.location.origin);
    }

    supabasePublic.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setRole('owner');
        setAccessToken(session.access_token);
        setUserSubtitle(session.user.email || 'Administrador');
        setCheckingAuth(false);
        fetchDashboard(session.access_token, null);
        return;
      }

      // Si no hay sesión de Dueño, revisar si hay sesión persistente de Mesero
      try {
        const raw = localStorage.getItem('salda_waiter_session');
        if (raw) {
          const parsed = JSON.parse(raw) as WaiterSession;
          if (parsed.venueSlug && parsed.pin) {
            setRole('waiter');
            setWaiterSession(parsed);
            setUserSubtitle('Turno Mesero');
            setCheckingAuth(false);
            fetchDashboard(null, parsed);
            return;
          }
        }
      } catch {}

      router.replace('/login');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = async () => {
  localStorage.removeItem('salda_waiter_session');
  sessionStorage.removeItem('salda_staff_pin');
  await supabasePublic.auth.signOut();
  window.location.href = '/login';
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
        headers: authHeaders(),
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
      router.push(`/mesa/${data.bill.id}?from=mesero`);
    } finally {
      setSubmittingBill(false);
    }
  };

  const handleCreateFromTicket = async (scannedItems: ScannedItem[]) => {
    setSubmittingBill(true);
    try {
      const res = await fetch('/api/bills', {
        method: 'POST',
        headers: authHeaders(),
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
      router.push(`/mesa/${data.bill.id}?from=mesero`);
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
      headers: authHeaders(),
      body: JSON.stringify({
        name: newItemName.trim(),
        category: newItemCat.trim() || 'General',
        priceCents,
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

  const startEditingItem = (m: MenuItem) => {
    setEditingId(m.id);
    setEditName(m.name);
    setEditCat(m.category);
    setEditPrice((m.price_cents / 100).toFixed(2));
  };

  const handleSaveMenuItem = async (id: string) => {
    const priceCents = Math.round(parseFloat(editPrice || '0') * 100);
    if (!editName.trim() || priceCents < 1) {
      alert('Nombre y precio válido requeridos');
      return;
    }
    const res = await fetch('/api/menu', {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({
        id,
        name: editName.trim(),
        category: editCat.trim() || 'General',
        priceCents,
      }),
    });
    if (res.ok) {
      setEditingId(null);
      fetchDashboard();
    } else {
      const d = await res.json();
      alert(d.error || 'No se pudo actualizar');
    }
  };

  const handleDeleteMenuItem = async (id: string) => {
    const res = await fetch(`/api/menu?id=${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (res.ok) fetchDashboard();
  };

  const handleUpdateVenueInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingVenue(true);
    try {
      const res = await fetch('/api/venue', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          action: 'update-info',
          name: venueNameInput.trim(),
          newPin: newPinInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'No se pudo guardar');
        return;
      }
      if (data.newPin) setNewPinInput('');
      alert('Datos del restaurante actualizados');
      fetchDashboard();
    } finally {
      setSavingVenue(false);
    }
  };

  const handleRegisterBank = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBank(true);
    try {
      const res = await fetch('/api/venue', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          action: 'register-bank',
          holderName,
          clabe,
          entity: entityType,
          taxId: taxId.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'No se pudo registrar la CLABE');
        return;
      }
      alert(
        `CLABE registrada en Pey (estado: ${data.status}). Banxico tarda hasta 5 días hábiles en activarla; mientras tanto tus cobros siguen funcionando.`
      );
      setClabe('');
      fetchDashboard();
    } finally {
      setSavingBank(false);
    }
  };

  const handleRefreshBankStatus = async () => {
    const res = await fetch('/api/venue', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ action: 'refresh-bank-status' }),
    });
    if (res.ok) fetchDashboard();
  };

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableNum.trim()) return;
    setSavingTable(true);
    try {
      const res = await fetch('/api/venue', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          action: 'add-table',
          tableNumber: newTableNum.trim(),
          label: newTableLabel.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'No se pudo agregar la mesa');
        return;
      }
      setNewTableNum('');
      setNewTableLabel('');
      fetchDashboard();
    } finally {
      setSavingTable(false);
    }
  };

  const handleDeleteTable = async (tableId: string, label: string) => {
    if (!confirm(`¿Eliminar ${label}?`)) return;
    const res = await fetch('/api/venue', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        action: 'delete-table',
        tableId,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'No se pudo eliminar');
    } else {
      fetchDashboard();
    }
  };

  if (checkingAuth) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verificando sesión...
      </main>
    );
  }

  const categories = Array.from(new Set(menuItems.map((m) => m.category)));
  const availableTabs: { id: typeof tab; label: string }[] = [
    { id: 'mesas', label: 'Mesas y Órdenes' },
    { id: 'nueva', label: 'Abrir Cuenta (POS)' },
    ...(role === 'owner' ? [{ id: 'catalogo' as const, label: 'Editar Menú' }] : []),
    { id: 'qrs', label: 'QRs del Local' },
    ...(role === 'owner' ? [{ id: 'ajustes' as const, label: 'Ajustes y Banco' }] : []),
  ];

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
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold text-slate-900">{venueName}</h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    role === 'owner'
                      ? 'bg-slate-900 text-white'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {role === 'owner' ? (
                    'Administrador'
                  ) : (
                    <>
                      <ChefHat className="h-3 w-3" /> Mesero
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-slate-500">{userSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('nueva')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              Nueva cuenta
            </button>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100"
              title="Cerrar sesión"
            >
              <LogOut className="h-4 w-4" />
              Salir
            </button>
          </div>
        </div>

        <div className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4 pb-2">
          {availableTabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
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
                              href={`/mesa/${active.id}?from=mesero`}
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
                      href={`/mesa/${b.id}?from=mesero`}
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

        {/* TAB 2: ABRIR NUEVA CUENTA */}
        {tab === 'nueva' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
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

        {/* TAB 3: EDITAR CATÁLOGO (SOLO DUEÑO) */}
        {tab === 'catalogo' && role === 'owner' && (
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
              <p className="mt-0.5 text-xs text-slate-500">
                Edita precios o nombres al instante con el lápiz.
              </p>
              <ul className="mt-3 divide-y divide-slate-100">
                {menuItems.map((m) => (
                  <li key={m.id} className="py-2.5 text-sm">
                    {editingId === m.id ? (
                      <div className="space-y-2 rounded-xl bg-slate-50 p-2.5">
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                          placeholder="Nombre"
                        />
                        <div className="flex gap-2">
                          <input
                            value={editCat}
                            onChange={(e) => setEditCat(e.target.value)}
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            placeholder="Categoría"
                          />
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={editPrice}
                            onChange={(e) => setEditPrice(e.target.value)}
                            className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right text-xs font-bold"
                          />
                        </div>
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600"
                          >
                            <X className="h-3.5 w-3.5" /> Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveMenuItem(m.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white"
                          >
                            <Check className="h-3.5 w-3.5" /> Guardar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-semibold text-slate-900">{m.name}</p>
                          <p className="text-xs text-slate-400">
                            {m.category} · {formatMxn(m.price_cents)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => startEditingItem(m)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            title="Editar platillo o precio"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteMenuItem(m.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Quitar del menú"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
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
                <h2 className="text-base font-bold text-slate-900">QRs fijos de {venueName}</h2>
                <p className="text-xs text-slate-500">
                  Imprime y pega estos códigos exclusivos de tu negocio. Nunca cambian.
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
              <div className="flex flex-col items-center rounded-2xl border-2 border-emerald-500 bg-white p-5 text-center shadow-sm">
                <span className="rounded-full bg-emerald-100 px-3 py-0.5 text-[11px] font-bold text-emerald-800">
                  Modo Barra / Taquería
                </span>
                <h3 className="mt-2 text-lg font-extrabold">{venueName}</h3>
                <p className="mb-3 text-xs text-slate-500">Escanea e ingresa tu # de orden</p>
                <QRCodeSVG value={`${originUrl}/ir/${venueSlug}`} size={150} />
                <Link
                  href={`/ir/${venueSlug}`}
                  target="_blank"
                  className="mt-3 inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                >
                  Abrir teclado de barra <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>

              {tables.map((t) => {
                const tableUrl = `${originUrl}/m/${venueSlug}/${t.table_number}`;
                return (
                  <div
                    key={t.id}
                    className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm"
                  >
                    <span className="rounded-full bg-slate-100 px-3 py-0.5 text-[11px] font-bold text-slate-700">
                      QR Permanente
                    </span>
                    <h3 className="mt-2 text-lg font-extrabold">{t.label}</h3>
                    <p className="mb-3 text-xs text-slate-500">
                      Escanea para dividir y pagar con CoDi
                    </p>
                    <QRCodeSVG value={tableUrl} size={150} />
                    <Link
                      href={`/m/${venueSlug}/${t.table_number}`}
                      target="_blank"
                      className="mt-3 inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
                    >
                      Abrir {t.label} <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 5: AJUSTES DEL LOCAL, BANCO Y MESAS (SOLO DUEÑO) */}
        {tab === 'ajustes' && role === 'owner' && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs">
              <p className="font-bold text-emerald-900">
                Acceso rápido para tus meseros (sin darles tu contraseña de dueño):
              </p>
              <p className="mt-1 text-emerald-800">
                Identificador: <strong>{venueSlug}</strong> · Enlace directo:{' '}
                <span className="underline">{originUrl}/login?mesero={venueSlug}</span> (entran con
                el PIN configurado abajo).
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <form
                onSubmit={handleUpdateVenueInfo}
                className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <h2 className="text-base font-bold text-slate-900">Datos del restaurante y PIN</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  El PIN permite a tus meseros iniciar su turno, cobrar en efectivo o liberar mesas
                  sin acceso a menú ni cuenta bancaria.
                </p>

                <div className="mt-4 space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-600">
                      Nombre del restaurante / negocio
                    </label>
                    <input
                      required
                      value={venueNameInput}
                      onChange={(e) => setVenueNameInput(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">
                      Nuevo PIN de mesero (opcional, 4 a 6 dígitos)
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={newPinInput}
                      onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="Dejar vacío para mantener el actual"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingVenue}
                    className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
                  >
                    {savingVenue ? 'Guardando...' : 'Guardar cambios'}
                  </button>
                </div>
              </form>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-1.5 text-base font-bold text-slate-900">
                  <Building2 className="h-4 w-4 text-emerald-600" />
                  Cuenta bancaria destino (CoDi)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Conecta la CLABE de tu comercio vía Pey (<code className="text-[11px]">/bank-account</code>) para recibir los pagos directo sin intermediarios.
                </p>

                {venue?.pey_bank_account_id && (
                  <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div>
                      <span className="font-semibold text-slate-600">
                        CLABE terminación ****{venue.bank_clabe_last4}
                      </span>
                      <span
                        className={`ml-2 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          venue.pey_bank_status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {venue.pey_bank_status}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRefreshBankStatus}
                      className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Verificar
                    </button>
                  </div>
                )}

                <form onSubmit={handleRegisterBank} className="mt-4 space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-600">
                      Nombre completo del titular o Razón Social
                    </label>
                    <input
                      required
                      value={holderName}
                      onChange={(e) => setHolderName(e.target.value)}
                      placeholder="Ej. Taquería Los Carnales SA de CV"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Tipo</label>
                      <select
                        value={entityType}
                        onChange={(e) => setEntityType(e.target.value as 'PERSON' | 'BUSINESS')}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="PERSON">Persona Física</option>
                        <option value="BUSINESS">Empresa (Moral)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">RFC (Opcional)</label>
                      <input
                        value={taxId}
                        onChange={(e) => setTaxId(e.target.value.toUpperCase())}
                        placeholder="XAXX010101000"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">
                      CLABE Interbancaria (18 dígitos)
                    </label>
                    <input
                      required
                      type="tel"
                      inputMode="numeric"
                      maxLength={18}
                      value={clabe}
                      onChange={(e) => setClabe(e.target.value.replace(/\D/g, ''))}
                      placeholder="18 dígitos SPEI"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold tracking-wider"
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Nota: Banxico tarda hasta 5 días hábiles en activar una CLABE nueva. Mientras
                    está en validación, Salda sigue operando con la cuenta activa de respaldo.
                  </p>
                  <button
                    type="submit"
                    disabled={savingBank}
                    className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
                  >
                    {savingBank ? 'Conectando con Pey...' : 'Registrar CLABE en Pey'}
                  </button>
                </form>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">
                Mesas del local ({tables.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Agrega o quita mesas. Al agregar una mesa, su QR permanente aparece de inmediato en
                la pestaña &quot;QRs del Local&quot;.
              </p>

              <form onSubmit={handleAddTable} className="mt-4 flex flex-wrap gap-2">
                <input
                  required
                  maxLength={12}
                  value={newTableNum}
                  onChange={(e) => setNewTableNum(e.target.value.replace(/\s+/g, '-'))}
                  placeholder="# o código (ej. 5 o Terraza)"
                  className="w-48 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                />
                <input
                  value={newTableLabel}
                  onChange={(e) => setNewTableLabel(e.target.value)}
                  placeholder="Nombre visible opcional (ej. Mesa 5)"
                  className="min-w-[200px] flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={savingTable}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {savingTable ? 'Creando...' : 'Agregar mesa'}
                </button>
              </form>

              <div className="mt-4 grid gap-2 sm:grid-cols-2 md:grid-cols-4">
                {tables.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-bold text-slate-900">{t.label}</p>
                      <p className="text-[11px] text-slate-500">
                        /m/{venueSlug}/{t.table_number} · {t.active_bill_id ? 'Ocupada' : 'Libre'}
                      </p>
                    </div>
                    {!t.active_bill_id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTable(t.id, t.label)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Eliminar mesa"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}