'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { UtensilsCrossed, ArrowLeft, Loader2 } from 'lucide-react';

function TableQrContent() {
  const params = useParams<{ tableNumber: string }>();
  const router = useRouter();
  const tableNumber = params.tableNumber;

  const [status, setStatus] = useState<'loading' | 'empty' | 'error'>('loading');
  const [tableLabel, setTableLabel] = useState(`Mesa ${tableNumber}`);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    async function checkTable() {
      try {
        const res = await fetch(`/api/bills/lookup?table=${encodeURIComponent(tableNumber)}`);
        const data = await res.json();
        if (!active) return;

        if (!res.ok) {
          setErrorMsg(data.error || 'Mesa no encontrada');
          setStatus('error');
          return;
        }

        if (data.table?.label) {
          setTableLabel(data.table.label);
        }

        if (data.billId) {
          router.replace(`/b/${data.billId}`);
        } else {
          setStatus('empty');
        }
      } catch {
        if (active) {
          setErrorMsg('No se pudo verificar la mesa');
          setStatus('error');
        }
      }
    }
    checkTable();
    return () => {
      active = false;
    };
  }, [tableNumber, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white px-5">
      <div className="max-w-md w-full p-7 rounded-2xl bg-white/5 border border-white/10 text-center space-y-5">
        {status === 'loading' && (
          <>
            <Loader2 className="w-10 h-10 text-emerald-400 animate-spin mx-auto" />
            <h1 className="text-xl font-bold">Buscando cuenta de {tableLabel}...</h1>
            <p className="text-sm text-slate-400">Conectando con la mesa en tiempo real.</p>
          </>
        )}

        {status === 'empty' && (
          <>
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-400 flex items-center justify-center mx-auto">
              <UtensilsCrossed className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold">{tableLabel} aún no tiene cuenta abierta</h1>
            <p className="text-sm text-slate-400">
              Pídele a tu mesero que abra la orden de esta mesa o entra al Modo Mesero para abrirla ahora.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <Link
                href="/pos"
                className="flex-1 py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition"
              >
                Abrir en Modo Mesero
              </Link>
              <Link
                href="/"
                className="py-3 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium transition"
              >
                Inicio
              </Link>
            </div>
          </>
        )}

        {status === 'error' && (
          <>
            <h1 className="text-xl font-bold text-rose-400">{errorMsg}</h1>
            <Link
              href="/"
              className="inline-flex items-center gap-2 py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver al inicio
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function TableQrRedirectPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white">
          <Loader2 className="w-10 h-10 text-emerald-400 animate-spin" />
        </div>
      }
    >
      <TableQrContent />
    </Suspense>
  );
}