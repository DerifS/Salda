'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Sparkles,
  ArrowRight,
  Store,
  QrCode,
  Smartphone,
  CheckCircle2,
} from 'lucide-react';

export default function HomePage() {
  const router = useRouter();
  const [creatingDemo, setCreatingDemo] = useState(false);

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
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white transition hover:bg-slate-800"
          >
            <Store className="h-4 w-4 text-emerald-400" />
            Acceso Negocios
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-10 md:py-16">
        {/* Hero */}
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
            <Sparkles className="h-3.5 w-3.5" />
            Para restaurantes, bares y taquerías en México
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Divide la cuenta por mesa y cobra al instante con{' '}
            <span className="text-emerald-600">CoDi</span>
          </h1>
          <p className="mt-4 text-base text-slate-600 sm:text-lg">
            Cada comensal escanea el QR de su mesa, elige exactamente lo que consumió y paga
            directo a la cuenta de tu negocio con{' '}
            <strong className="text-slate-900">$0.00 de comisión</strong>, sin apps y sin esperar la
            terminal.
          </p>

          {/* CTAs principales */}
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-6 py-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-slate-800 sm:w-auto"
            >
              <Store className="h-4 w-4 text-emerald-400" />
              Iniciar sesión o Registrar mi negocio
              <ArrowRight className="h-4 w-4" />
            </Link>

            <button
              onClick={handleCreateDemo}
              disabled={creatingDemo}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-6 py-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60 sm:w-auto"
            >
              <Sparkles className="h-4 w-4" />
              {creatingDemo ? 'Abriendo cuenta demo...' : 'Probar Demo Comensal ($0.01)'}
            </button>
          </div>
        </div>

        {/* Cómo funciona */}
        <div className="mt-14 grid gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <QrCode className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-extrabold text-slate-900">
              1. Tu restaurante abre su panel
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Configura tu menú POS, escanea tickets impresos localmente sin APIs externas,
              administra tus mesas e imprime tus QRs fijos o tu código de barra.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Smartphone className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-extrabold text-slate-900">
              2. Comensales eligen sin registro
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Cada amigo selecciona sus platillos, divide platos al centro o aporta un monto y paga
              por QR CoDi o notificación Push directo a su banco.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-extrabold text-slate-900">
              3. Conciliación y pagos mixtos
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              La mesa se actualiza en vivo vía Webhooks, soporta pagos mixtos (CoDi + efectivo) y
              conecta la CLABE de cada comercio directo en Pey.
            </p>
          </div>
        </div>

        {/* Acceso demo visible para jurado */}
        <div className="mx-auto mt-10 max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Acceso rápido para Jurado · Panel de Restaurante Demo
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Entra a <Link href="/login" className="font-bold text-slate-900 underline">Acceso Negocios</Link> con{' '}
            <strong>demo@loscarnales.mx</strong> / <strong>SaldaDemo2026</strong> (Taquería Los
            Carnales) o registra un restaurante nuevo en segundos.
          </p>
        </div>
      </div>
    </main>
  );
}