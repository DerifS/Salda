const PEY_API_BASE = 'https://api.pey.mx';

function getPeyHeaders() {
  const apiKey = process.env.PEY_API_KEY;
  if (!apiKey) {
    throw new Error('Falta PEY_API_KEY en variables de entorno');
  }
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
}

function cleanConcept(text: string): string {
  // Pey exige máximo 40 caracteres en el concepto
  const cleaned = text.replace(/[^\w\sáéíóúÁÉÍÓÚñÑ.#-]/g, '').trim();
  return (cleaned || 'Pago Salda').slice(0, 40);
}

function cleanNumRef(ref?: string): string {
  const digits = (ref ?? '').replace(/\D/g, '').slice(0, 7);
  return digits.length > 0 ? digits : String(Math.floor(100000 + Math.random() * 899999));
}

export async function createCodiQr(params: {
  amountMxn: number;
  concept: string;
  numRef?: string;
  metadata: Record<string, string>;
}) {
  const amount = Number(params.amountMxn.toFixed(2));
  const res = await fetch(`${PEY_API_BASE}/codi/qr`, {
    method: 'POST',
    headers: getPeyHeaders(),
    body: JSON.stringify({
      amount,
      concept: cleanConcept(params.concept),
      expiration: 360, // Mínimo permitido si se define expiración: 360s (6 min)
      numRef: cleanNumRef(params.numRef),
      generateImage: false, // Generamos el QR en el navegador para mayor velocidad
      metadata: params.metadata,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `Error Pey QR (${res.status})`);
  }
  return data as { id: string; qrString: string };
}

export async function createCodiPush(params: {
  phoneNumber: string;
  amountMxn: number;
  concept: string;
  numRef?: string;
  metadata: Record<string, string>;
}) {
  const cleanPhone = params.phoneNumber.replace(/\D/g, '');
  if (!/^[0-9]{10}$/.test(cleanPhone)) {
    throw new Error('El número celular debe tener exactamente 10 dígitos');
  }

  const amount = Number(params.amountMxn.toFixed(2));
  const res = await fetch(`${PEY_API_BASE}/codi/pn`, {
    method: 'POST',
    headers: getPeyHeaders(),
    body: JSON.stringify({
      phoneNumber: cleanPhone,
      amount,
      concept: cleanConcept(params.concept),
      expiration: 360, // Mínimo requerido por Pey/Banxico: 360s
      numRef: cleanNumRef(params.numRef),
      metadata: params.metadata,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `Error Pey Push (${res.status})`);
  }
  return data as { id?: string };
}