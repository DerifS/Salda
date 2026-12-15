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
  bankAccountId?: string | null;
  metadata: Record<string, string>;
}) {
  const amount = Number(params.amountMxn.toFixed(2));
  const payload: Record<string, unknown> = {
    amount,
    concept: cleanConcept(params.concept),
    expiration: 360,
    numRef: cleanNumRef(params.numRef),
    generateImage: false,
    metadata: params.metadata,
  };
  if (params.bankAccountId) payload.bankAccountId = params.bankAccountId;

  const res = await fetch(`${PEY_API_BASE}/codi/qr`, {
    method: 'POST',
    headers: getPeyHeaders(),
    body: JSON.stringify(payload),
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
  bankAccountId?: string | null;
  metadata: Record<string, string>;
}) {
  const cleanPhone = params.phoneNumber.replace(/\D/g, '');
  if (!/^[0-9]{10}$/.test(cleanPhone)) {
    throw new Error('El número celular debe tener exactamente 10 dígitos');
  }

  const amount = Number(params.amountMxn.toFixed(2));
  const payload: Record<string, unknown> = {
    phoneNumber: cleanPhone,
    amount,
    concept: cleanConcept(params.concept),
    expiration: 360,
    numRef: cleanNumRef(params.numRef),
    metadata: params.metadata,
  };
  if (params.bankAccountId) payload.bankAccountId = params.bankAccountId;

  const res = await fetch(`${PEY_API_BASE}/codi/pn`, {
    method: 'POST',
    headers: getPeyHeaders(),
    body: JSON.stringify(payload),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `Error Pey Push (${res.status})`);
  }
  return data as { id?: string };
}

export async function registerPeyBankAccount(params: {
  alias: string;
  name: string;
  clabe: string;
  entity: 'PERSON' | 'BUSINESS';
  taxId?: string;
}) {
  const cleanClabe = params.clabe.replace(/\D/g, '');
  if (!/^[0-9]{18}$/.test(cleanClabe)) {
    throw new Error('La CLABE debe tener exactamente 18 dígitos');
  }

  const body: Record<string, string> = {
    alias: params.alias.trim(),
    name: params.name.trim(),
    clabe: cleanClabe,
    entity: params.entity,
  };
  if (params.taxId?.trim()) body.taxId = params.taxId.trim();

  const res = await fetch(`${PEY_API_BASE}/bank-account`, {
    method: 'POST',
    headers: getPeyHeaders(),
    body: JSON.stringify(body),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `Error registrando CLABE en Pey (${res.status})`);
  }
  return data as { id: string; status: string };
}

export async function getPeyBankAccountStatus(bankAccountId: string) {
  const res = await fetch(`${PEY_API_BASE}/bank-account/${encodeURIComponent(bankAccountId)}`, {
    method: 'GET',
    headers: getPeyHeaders(),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `Error consultando cuenta (${res.status})`);
  }
  return data as { id: string; status: string };
}