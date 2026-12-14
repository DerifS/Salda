'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Sparkles, ArrowRight, ChefHat, QrCode, Delete } from 'lucide-react';

export default function HomePage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [searching, setSearching] = useState(false);
  const [creatingDemo, setCreatingDemo] = useState(false);

  const handleDigit = (d: string) => {
    setLookupError('');
    if (code.length < 4) {
      const next = code + d;
      setCode(next);
    }
  };

  const handleBackspace = () => {
    setLookupError('');
    setCode((prev) => prev.slice(0, -1));
  };

  const handleLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!code.trim()) return;
    setSearching(true);
    setLookupError('');
    try {
      const res = await fetch(`/api/bills/lookup?code=${encodeURIComponent(code.trim())}`);
      const data = await res.json();
      if (!res.ok || !data.billId) {
        setLookupError(data.error || 'No encontramos esa orden abierta');
      } else {
        router.push(`/mesa/${data.billId}`);
      }
    } catch {
      setLookupError('Error de conexión al buscar orden');
    } finally {
      setSearching(false);
    }
  };

  const handleCreateDemo = async () => {
    setCreatingDemo(true);
    try {
      const res = await fetch('/api/bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isDemo: true }),
      });
      const data = await res.json();
      if (res.ok && data.bill?.id) {
        router.push(`/mesa/${data.bill.id}`);
      } else {
        alert(data.error || 'No se pudo crear la demo');
      }
    } catch {
      alert('Error de conexión');
    } finally {
      setCreatingDemo(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 font-bold text-white shadow-sm">
              S
            </div>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900">Salda</span>
              <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                0% comisión · CoDi
              </span>
            </div>
          </div>

          <Link
            href="/mesero"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <ChefHat className="h-4 w-4 text-emerald-600" />
            Panel Mesero
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-8 md:py-12">
        {/* Hero */}
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Divide la cuenta y paga tu parte al instante con{' '}
            <span className="text-emerald-600">CoDi</span>
          </h1>
          <p className="mt-3 text-base text-slate-600">
            Sin esperar al mesero con la terminal, sin mandar capturas por WhatsApp y con{' '}
            <strong className="text-slate-800">$0.00 de comisión</strong> directo al comercio.
          </p>
        </div>

        {/* Grid principal */}
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {/* Tarjeta 1: Teclado de Taquería / Orden rápida */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-emerald-700">
              <QrCode className="h-4 w-4" />
              Soy comensal · Modo barra
            </div>
            <h2 className="mt-1 text-xl font-bold text-slate-900">Ingresa tu número de orden</h2>
            <p className="mt-1 text-sm text-slate-500">
              Si el taquero o mesero te dio un código de 3 dígitos, escríbelo aquí:
            </p>

            <form onSubmit={handleLookup} className="mt-4">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={code}
                onChange={(e) => {
                  setLookupError('');
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 4));
                }}
                placeholder="Ej. 427"
                aria-label="Número de orden"
                className="h-14 w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-4 text-center text-3xl font-extrabold tracking-[0.35em] text-slate-900 placeholder:text-base placeholder:font-medium placeholder:tracking-normal placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
              />

              {lookupError && (
                <p className="mt-2 text-center text-sm font-medium text-rose-600">{lookupError}</p>
              )}

              {/* Teclado numérico gigante para celular */}
              <div className="mt-4 grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => handleDigit(digit)}
                    className="h-12 rounded-xl border border-slate-200 bg-white text-lg font-bold text-slate-800 transition active:scale-95 hover:bg-slate-50"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleBackspace}
                  className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition active:scale-95 hover:bg-slate-100"
                  aria-label="Borrar"
                >
                  <Delete className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDigit('0')}
                  className="h-12 rounded-xl border border-slate-200 bg-white text-lg font-bold text-slate-800 transition active:scale-95 hover:bg-slate-50"
                >
                  0
                </button>
                <button
                  type="submit"
                  disabled={!code || searching}
                  className="flex h-12 items-center justify-center gap-1 rounded-xl bg-emerald-600 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-40"
                >
                  {searching ? '...' : 'Entrar'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>
          </section>

          {/* Tarjeta 2: Demo instantánea + Acceso a Mesas */}
          <div className="flex flex-col gap-6">
            <section className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-600 to-teal-700 p-6 text-white shadow-sm">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">
                <Sparkles className="h-3.5 w-3.5" />
                Prueba inmediata (Jurado y Demo)
              </div>
              <h2 className="mt-3 text-xl font-bold">Probar una cuenta de ejemplo</h2>
              <p className="mt-1.5 text-sm text-emerald-50">
                Abre al instante una mesa precargada con montos de prueba reales ($0.01 a $0.03 MXN)
                para probar el flujo completo con CoDi en segundos.
              </p>
              <button
                onClick={handleCreateDemo}
                disabled={creatingDemo}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-emerald-700 shadow-sm transition hover:bg-emerald-50 disabled:opacity-60"
              >
                {creatingDemo ? 'Creando mesa demo...' : 'Crear mesa demo ahora'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-base font-bold text-slate-900">
                Simulador de QRs fijos por mesa
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                En el restaurante cada mesa tiene pegado uno de estos enlaces permanentes:
              </p>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {['1', '2', '3', '4'].map((n) => (
                  <Link
                    key={n}
                    href={`/m/${n}`}
                    className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-center transition hover:border-emerald-400 hover:bg-emerald-50"
                  >
                    <span className="text-[11px] font-medium text-slate-500">Mesa</span>
                    <span className="text-lg font-extrabold text-slate-900">{n}</span>
                  </Link>
                ))}
              </div>
              <Link
                href="/mesero"
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                <ChefHat className="h-4 w-4" />
                Ir al Panel de Mesero / Abrir Mesa (PIN: 1234)
              </Link>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}