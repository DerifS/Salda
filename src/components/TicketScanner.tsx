'use client';

import { useState } from 'react';
import { Camera, Loader2, Plus, Trash2, Check, AlertCircle } from 'lucide-react';
import { formatMxn } from '@/lib/types';

export interface ScannedItem {
  name: string;
  quantity: number;
  price_cents: number; // precio unitario en centavos
}

interface TicketScannerProps {
  onConfirmItems: (items: ScannedItem[]) => void;
}

const IGNORE_KEYWORDS = [
  'subtotal',
  'sub-total',
  'total',
  'iva',
  'propina',
  'efectivo',
  'cambio',
  'tarjeta',
  'rfc',
  'folio',
  'ticket',
  'fecha',
  'hora',
  'gracias',
  'cajero',
  'mesero',
  'mesa',
  'cuenta',
  'descuento',
  'importe',
  'sucursal',
  'tel',
];

function parseReceiptText(rawText: string): ScannedItem[] {
  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 4);

  const results: ScannedItem[] = [];

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (IGNORE_KEYWORDS.some((kw) => lower.includes(kw))) continue;

    // Busca precio al final del renglón (ej. "100.00", "$25.50", "85")
    const priceMatch = line.match(/\$?\s*(\d{1,5}[.,]\d{2})\s*$/);
    if (!priceMatch) continue;

    const lineTotalPesos = parseFloat(priceMatch[1].replace(',', '.'));
    if (!Number.isFinite(lineTotalPesos) || lineTotalPesos <= 0) continue;

    // Lo que queda antes del precio
    let rest = line.slice(0, priceMatch.index).trim();

    // Si había otro precio unitario antes (ej. "2 TACO 25.00 50.00"), limpiarlo
    const secondPrice = rest.match(/\$?\s*(\d{1,5}[.,]\d{2})\s*$/);
    let explicitUnitPesos: number | null = null;
    if (secondPrice) {
      explicitUnitPesos = parseFloat(secondPrice[1].replace(',', '.'));
      rest = rest.slice(0, secondPrice.index).trim();
    }

    // Buscar cantidad al inicio (ej. "4 TACOS" o "4x TACOS")
    let qty = 1;
    const qtyMatch = rest.match(/^(\d{1,2})\s*[xX*]?\s+(.+)$/);
    if (qtyMatch) {
      qty = Math.max(1, parseInt(qtyMatch[1], 10));
      rest = qtyMatch[2].trim();
    }

    const cleanName = rest.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ\s.-]/g, '').trim();
    if (cleanName.length < 2) continue;

    const unitPesos = explicitUnitPesos ?? lineTotalPesos / qty;
    const priceCents = Math.max(1, Math.round(unitPesos * 100));

    results.push({
      name: cleanName.slice(0, 40),
      quantity: qty,
      price_cents: priceCents,
    });
  }

  return results;
}

// Preprocesa la imagen en blanco y negro con alto contraste para ayudar al OCR
async function preprocessImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      const maxWidth = 1400;
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('No canvas context'));
        return;
      }

      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;

      // Escala de grises + aumento de contraste
      for (let i = 0; i < data.length; i += 4) {
        const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const contrasted = gray < 150 ? Math.max(0, gray * 0.6) : Math.min(255, gray * 1.15);
        data[i] = contrasted;
        data[i + 1] = contrasted;
        data[i + 2] = contrasted;
      }

      ctx.putImageData(imgData, 0, 0);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/png'));
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Error leyendo imagen'));
    };
    img.src = url;
  });
}

export default function TicketScanner({ onConfirmItems }: TicketScannerProps) {
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [rawText, setRawText] = useState('');
  const [detected, setDetected] = useState<ScannedItem[]>([]);
  const [error, setError] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setScanning(true);
    setProgress(0);
    setError('');
    setDetected([]);

    try {
      const processedDataUrl = await preprocessImage(file);
      const { createWorker } = await import('tesseract.js');

      const worker = await createWorker('spa', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text') {
            setProgress(Math.round(m.progress * 100));
          }
        },
      });

      const {
        data: { text },
      } = await worker.recognize(processedDataUrl);
      await worker.terminate();

      setRawText(text);
      const parsed = parseReceiptText(text);
      if (parsed.length === 0) {
        setError(
          'No detectamos renglones claros con precios. Intenta con más luz o agrega los platillos manualmente abajo.'
        );
      }
      setDetected(parsed);
    } catch (err) {
      console.error(err);
      setError('No se pudo procesar la foto del ticket.');
    } finally {
      setScanning(false);
    }
  };

  const updateRow = (idx: number, patch: Partial<ScannedItem>) => {
    setDetected((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const addEmptyRow = () => {
    setDetected((prev) => [...prev, { name: 'Platillo', quantity: 1, price_cents: 2500 }]);
  };

  const removeRow = (idx: number) => {
    setDetected((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-4">
      <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center transition hover:border-emerald-500 hover:bg-emerald-50/40">
        {scanning ? (
          <>
            <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
            <p className="mt-2 text-sm font-bold text-slate-800">
              Leyendo ticket localmente... {progress}%
            </p>
            <p className="text-xs text-slate-500">Procesado directo en tu dispositivo (sin APIs)</p>
          </>
        ) : (
          <>
            <Camera className="h-8 w-8 text-emerald-600" />
            <p className="mt-2 text-sm font-bold text-slate-900">
              Tomar foto o subir ticket impreso
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Extrae platillos, cantidades y precios automáticamente para revisar antes de abrir.
            </p>
          </>
        )}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          disabled={scanning}
          className="hidden"
        />
      </label>

      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs font-medium text-amber-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {(detected.length > 0 || rawText) && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Revisa los platillos detectados
            </h4>
            <button
              type="button"
              onClick={addEmptyRow}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-200"
            >
              <Plus className="h-3.5 w-3.5" /> Renglón
            </button>
          </div>

          <div className="space-y-2">
            {detected.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={row.quantity}
                  onChange={(e) =>
                    updateRow(idx, { quantity: Math.max(1, parseInt(e.target.value || '1', 10)) })
                  }
                  className="col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 text-center text-xs font-bold"
                  title="Cantidad"
                />
                <input
                  type="text"
                  value={row.name}
                  onChange={(e) => updateRow(idx, { name: e.target.value })}
                  className="col-span-5 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-semibold"
                  placeholder="Platillo"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={(row.price_cents / 100).toFixed(2)}
                  onChange={(e) =>
                    updateRow(idx, {
                      price_cents: Math.max(1, Math.round(parseFloat(e.target.value || '0') * 100)),
                    })
                  }
                  className="col-span-4 rounded-lg border border-slate-200 px-2 py-1.5 text-right text-xs font-bold"
                  title="Precio unitario"
                />
                <button
                  type="button"
                  onClick={() => removeRow(idx)}
                  className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          {detected.length > 0 && (
            <button
              type="button"
              onClick={() => onConfirmItems(detected)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <Check className="h-4 w-4" />
              Confirmar y abrir mesa con estos platillos (
              {formatMxn(detected.reduce((s, r) => s + r.price_cents * r.quantity, 0))})
            </button>
          )}

          {rawText && (
            <details className="text-[11px] text-slate-400">
              <summary className="cursor-pointer font-semibold">Ver texto crudo leído del ticket</summary>
              <pre className="mt-1 whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-[10px] text-slate-600">
                {rawText}
              </pre>
            </details>
          )}
        </div>
      )}
    </div>
  );
}