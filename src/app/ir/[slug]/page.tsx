'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { QrCode, ArrowRight, Delete } from 'lucide-react';
import { supabasePublic } from '@/lib/supabase';

function VenueKeypadContent() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = params.slug;

  const [venueName, setVenueName] = useState('Salda');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    supabasePublic
      .from('venues')
      .select('name')
      .eq('slug', slug)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.name) setVenueName(data.name);
      });
  }, [slug]);

  const handleDigit = (d: string) => {
    setError('');
    if (code.length < 4) setCode((p) => p + d);
  };

  const handleLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!code.trim()) return;
    setSearching(true);
    setError('');
    try {
      const res = await fetch(
        `/api/bills/lookup?code=${encodeURIComponent(code.trim())}&venue=${encodeURIComponent(slug)}`
      );
      const data = await res.json();
      if (!res.ok || !data.billId) {
        setError(data.error || 'No encontramos esa orden abierta');
      } else {
        router.push(`/mesa/${data.billId}`);
      }
    } catch {
      setError('Error de conexión');
    } finally {
      setSearching(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
          <QrCode className="h-4 w-4" />
          {venueName}
        </div>
        <h1 className="mt-1 text-xl font-extrabold text-slate-900">Ingresa tu número de orden</h1>
        <p className="mt-1 text-xs text-slate-500">
          Escribe el código de 3 dígitos que te indicó el taquero o cajero:
        </p>

        <form onSubmit={handleLookup} className="mt-4">
          <input
            type="text"
            inputMode="numeric"
            maxLength={4}
            value={code}
            onChange={(e) => {
              setError('');
              setCode(e.target.value.replace(/\D/g, '').slice(0, 4));
            }}
            placeholder="Ej. 427"
            className="h-14 w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-4 text-center text-3xl font-extrabold tracking-[0.35em] text-slate-900 placeholder:text-base placeholder:font-medium placeholder:tracking-normal placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
          {error && <p className="mt-2 text-center text-xs font-semibold text-rose-600">{error}</p>}

          <div className="mt-4 grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDigit(d)}
                className="h-12 rounded-xl border border-slate-200 bg-white text-lg font-bold active:scale-95"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCode((p) => p.slice(0, -1))}
              className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50"
            >
              <Delete className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="h-12 rounded-xl border border-slate-200 bg-white text-lg font-bold active:scale-95"
            >
              0
            </button>
            <button
              type="submit"
              disabled={!code || searching}
              className="flex h-12 items-center justify-center gap-1 rounded-xl bg-emerald-600 text-sm font-bold text-white disabled:opacity-40"
            >
              {searching ? '...' : 'Entrar'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>

        <Link
          href="/"
          className="mt-5 block text-center text-xs font-semibold text-slate-400 hover:text-slate-700"
        >
          Ir a Salda inicio
        </Link>
      </div>
    </main>
  );
}

export default function VenueKeypadPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <VenueKeypadContent />
    </Suspense>
  );
}