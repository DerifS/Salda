'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Sparkles, Hash, Store, ArrowRight, Zap, ShieldCheck, Users } from 'lucide-react';

export default function HomePage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [loadingCode, setLoadingCode] = useState(false);
  const [error, setError] = useState('');

  async function handleCreateDemo() {
    setError('');
    setLoadingDemo(true);
    try {
      const res = await fetch('/api/bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isDemo: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo crear la demo');
      router.push(`/b/${data.bill.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error inesperado');
      setLoadingDemo(false);
    }
  }

  async function handleLookupCode(e: React.FormEvent) {
    e.preventDefault();
    const clean = code.trim();
    if (!clean) return;
    setError('');
    setLoadingCode(true);
    try {
      const res = await fetch(`/api/bills/lookup?code=${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cuenta no encontrada');
      router.push(`/b/${data.billId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Código inválido');
      setLoadingCode(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-between bg-gradient-to-b from-emerald-950 via-slate-900 to-slate-950 text-white">
      <header className="max-w-5xl w-full mx-auto px-5 py-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-emerald-500 flex items-center justify-center font-black text-slate-950 text-lg shadow-lg shadow-emerald-500/20">
            S
          </div>
          <span className="text-xl font-bold tracking-tight">Salda</span>
        </div>
        <Link
          href="/pos"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium transition"
        >
          <Store className="w-4 h-4 text-emerald-400" />
          Modo Mesero / POS
        </Link>
      </header>

      <main className="max-w-xl w-full mx-auto px-5 py-8 space-y-8">
        <div className="text-center space-y-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-medium">
            <Zap className="w-3.5 h-3.5" />
            Pagos CoDi en tiempo real · 0% comisiones bancarias
          </span>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-tight">
            Divide la cuenta en segundos, <span className="text-emerald-400">sin calculadora.</span>
          </h1>
          <p className="text-slate-300 text-base sm:text-lg">
            Cada persona elige lo que consumió y paga directo desde su banco con CoDi QR o notificación a su celular.
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-sm text-center">
            {error}
          </div>
        )}

        {/* Tarjeta Demo Instantánea */}
        <div className="p-6 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-sm space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-bold text-lg text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-400" />
                Demo Interactiva ($0.01 MXN)
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                Abre una cuenta de prueba lista para dividir platillos y probar un cobro real con CoDi.
              </p>
            </div>
          </div>
          <button
            onClick={handleCreateDemo}
            disabled={loadingDemo}
            className="w-full py-3.5 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-base flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-500/20"
          >
            {loadingDemo ? 'Creando mesa demo...' : 'Abrir cuenta demo ahora'}
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>

        {/* Buscar por código de 3 dígitos */}
        <form
          onSubmit={handleLookupCode}
          className="p-6 rounded-2xl bg-white/5 border border-white/10 space-y-4"
        >
          <label className="block text-sm font-medium text-slate-200">
            ¿Te dieron un código de cuenta en caja o mesa?
          </label>
          <div className="flex gap-2.5">
            <div className="relative flex-1">
              <Hash className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="Ej. 427"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-900/90 border border-white/15 text-white placeholder:text-slate-500 font-mono text-lg tracking-widest focus:outline-none focus:border-emerald-400"
              />
            </div>
            <button
              type="submit"
              disabled={loadingCode || code.length < 3}
              className="px-6 py-3 rounded-xl bg-white text-slate-950 font-bold hover:bg-slate-200 disabled:opacity-40 transition cursor-pointer"
            >
              {loadingCode ? 'Buscando...' : 'Entrar'}
            </button>
          </div>
        </form>

        <div className="grid grid-cols-2 gap-3 text-xs text-slate-400">
          <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 flex items-center gap-2.5">
            <Users className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Sincronización en vivo entre todos los celulares</span>
          </div>
          <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Bloqueo automático para evitar pagos duplicados</span>
          </div>
        </div>
      </main>

      <footer className="text-center text-xs text-slate-500 py-5">
        Salda · Powered by CoDi &amp; Pey
      </footer>
    </div>
  );
}