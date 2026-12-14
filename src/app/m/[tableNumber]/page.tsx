'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Utensils, RefreshCw, ChefHat } from 'lucide-react';

function FixedTableContent() {
  const params = useParams<{ tableNumber: string }>();
  const router = useRouter();
  const tableNumber = params.tableNumber;

  const [status, setStatus] = useState<'loading' | 'empty' | 'error'>('loading');
  const [tableLabel, setTableLabel] = useState(`Mesa ${tableNumber}`);
  const [venueName, setVenueName] = useState('');

  const checkTable = async () => {
    setStatus('loading');
    try {
      const res = await fetch(`/api/bills/lookup?table=${encodeURIComponent(tableNumber)}`);
      const data = await res.json();
      if (!res.ok) {
        setStatus('error');
        return;
      }
      setVenueName(data.venue?.name || '');
      setTableLabel(data.table?.label || `Mesa ${tableNumber}`);

      if (data.billId) {
        router.replace(`/mesa/${data.billId}`);
      } else {
        setStatus('empty');
      }
    } catch {
      setStatus('error');
    }
  };

  useEffect(() => {
    checkTable();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableNumber]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <Utensils className="h-7 w-7" />
        </div>

        {status === 'loading' && (
          <>
            <h1 className="mt-4 text-xl font-bold text-slate-900">Buscando {tableLabel}...</h1>
            <p className="mt-1 text-sm text-slate-500">Conectando con tu cuenta en Salda.</p>
          </>
        )}

        {status === 'empty' && (
          <>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-emerald-600">
              {venueName}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900">{tableLabel} libre</h1>
            <p className="mt-2 text-sm text-slate-600">
              El mesero aún no ha cargado una cuenta a esta mesa. Cuando cargue tu orden, presiona
              actualizar.
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={checkTable}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700"
              >
                <RefreshCw className="h-4 w-4" />
                Actualizar mesa
              </button>
              <Link
                href="/mesero"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ChefHat className="h-4 w-4" />
                Soy mesero (Abrir cuenta aquí)
              </Link>
            </div>
          </>
        )}

        {status === 'error' && (
          <>
            <h1 className="mt-4 text-xl font-bold text-slate-900">Mesa no encontrada</h1>
            <p className="mt-2 text-sm text-slate-500">
              Verifica el código QR o regresa al inicio.
            </p>
            <Link
              href="/"
              className="mt-5 inline-block rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white"
            >
              Volver al inicio
            </Link>
          </>
        )}
      </div>
    </main>
  );
}

export default function FixedTablePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <FixedTableContent />
    </Suspense>
  );
}