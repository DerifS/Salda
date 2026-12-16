'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Lock, Store, Sparkles, Loader2, ChefHat } from 'lucide-react';
import { supabasePublic } from '@/lib/supabase';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<'waiter' | 'login' | 'register'>('login');

  // Mesero (Slug + PIN)
  const [waiterSlug, setWaiterSlug] = useState('');
  const [waiterPin, setWaiterPin] = useState('');

  // Login Dueño
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Registro de negocio nuevo
  const [businessName, setBusinessName] = useState('');
  const [tablesCount, setTablesCount] = useState('4');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const meseroParam = searchParams.get('mesero');
    if (meseroParam) {
      setMode('waiter');
      setWaiterSlug(meseroParam);
    }
  }, [searchParams]);

  const fillOwnerDemo = () => {
    setMode('login');
    setEmail('demo@loscarnales.mx');
    setPassword('SaldaDemo2026');
    setError('');
  };

  const fillWaiterDemo = () => {
    setMode('waiter');
    setWaiterSlug('los-carnales');
    setWaiterPin('1234');
    setError('');
  };

  const handleWaiterLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const slugClean = waiterSlug.trim().toLowerCase();
      const pinClean = waiterPin.trim();
      const res = await fetch('/api/venue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify-pin', venueSlug: slugClean, pin: pinClean }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Código de negocio o PIN incorrecto');
        return;
      }
      // Guardar sesión persistente de mesero
      // Cerrar cualquier sesión previa de Dueño antes de iniciar turno de Mesero
      await supabasePublic.auth.signOut();

      // Guardar sesión persistente de mesero
      localStorage.setItem(
        'salda_waiter_session',
        JSON.stringify({ venueSlug: slugClean, pin: pinClean, venueName: data.venueName })
      );
      window.location.href = '/mesero';
    } catch {
      setError('Error conectando con el servidor');
    } finally {
      setLoading(false);
    }
  };

  const handleOwnerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { error: authErr } = await supabasePublic.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authErr) {
        setError('Correo o contraseña incorrectos');
        return;
      }
      localStorage.removeItem('salda_waiter_session');
      window.location.href = '/mesero';
    } catch {
      setError('Error conectando con el servidor');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/setup-venue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName,
          tablesCount: parseInt(tablesCount || '4', 10),
          email: regEmail,
          password: regPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'No se pudo crear el negocio');
        return;
      }

      const { error: signInErr } = await supabasePublic.auth.signInWithPassword({
        email: regEmail.trim().toLowerCase(),
        password: regPassword,
      });
      if (signInErr) {
        setError('Negocio creado, pero hubo un error al iniciar sesión. Intenta entrar.');
        setMode('login');
        return;
      }
      localStorage.removeItem('salda_waiter_session');
      window.location.href = '/mesero';
    } catch {
      setError('Error de conexión al registrar');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900">
      <div className="mx-auto max-w-md">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Volver al inicio
        </Link>

        <div className="mt-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 font-extrabold text-white">
              S
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900">Salda para Negocios</h1>
              <p className="text-xs text-slate-500">
                Entra como Administrador o como Mesero de piso.
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-3 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-bold ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <Lock className="h-3.5 w-3.5" /> Dueño
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('waiter');
                setError('');
              }}
              className={`flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-bold ${
                mode === 'waiter' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <ChefHat className="h-3.5 w-3.5" /> Mesero
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-bold ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <Store className="h-3.5 w-3.5" /> Registrar
            </button>
          </div>

          {mode === 'login' && (
            <>
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-800">
                    <Sparkles className="h-3.5 w-3.5" /> Dueño Demo (Los Carnales)
                  </span>
                  <button
                    type="button"
                    onClick={fillOwnerDemo}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                  >
                    Autocompletar
                  </button>
                </div>
                <p className="mt-1.5 text-emerald-900">
                  Correo: <strong>demo@loscarnales.mx</strong> · Pass: <strong>SaldaDemo2026</strong>
                </p>
              </div>

              <form onSubmit={handleOwnerLogin} className="mt-4 space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700">Correo electrónico</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="dueno@negocio.mx"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Contraseña</label>
                  <input
                    required
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                {error && (
                  <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {loading ? 'Entrando...' : 'Entrar como Administrador'}
                </button>
              </form>
            </>
          )}

          {mode === 'waiter' && (
            <>
              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                    <ChefHat className="h-3.5 w-3.5 text-emerald-600" /> Mesero Demo (Los Carnales)
                  </span>
                  <button
                    type="button"
                    onClick={fillWaiterDemo}
                    className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                  >
                    Autocompletar
                  </button>
                </div>
                <p className="mt-1.5 text-slate-600">
                  Negocio: <strong>los-carnales</strong> · PIN: <strong>1234</strong>
                </p>
              </div>

              <form onSubmit={handleWaiterLogin} className="mt-4 space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-700">
                    Identificador del restaurante
                  </label>
                  <input
                    required
                    value={waiterSlug}
                    onChange={(e) => setWaiterSlug(e.target.value)}
                    placeholder="Ej. los-carnales"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">PIN de mesero</label>
                  <input
                    required
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={waiterPin}
                    onChange={(e) => setWaiterPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center text-xl font-bold tracking-[0.35em] focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                {error && (
                  <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {loading ? 'Validando...' : 'Entrar a turno de Mesero'}
                </button>
              </form>
            </>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700">
                  Nombre de tu restaurante o negocio
                </label>
                <input
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Ej. Café La Palma"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">
                  ¿Cuántas mesas iniciales quieres crear? (1 a 30)
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  max={30}
                  value={tablesCount}
                  onChange={(e) => setTablesCount(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Correo electrónico</label>
                <input
                  required
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="contacto@negocio.mx"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">
                  Contraseña (mínimo 6 caracteres)
                </label>
                <input
                  required
                  type="password"
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="••••••"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
              {error && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {loading ? 'Creando espacio...' : 'Crear cuenta y entrar'}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <LoginContent />
    </Suspense>
  );
}