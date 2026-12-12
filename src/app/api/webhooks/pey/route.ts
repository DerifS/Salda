import { NextRequest, NextResponse } from 'next/server';
import { Webhook } from 'standardwebhooks';
import { getSupabaseAdmin } from '@/lib/supabase';

interface PeyWebhookPayload {
  type: string;
  amount?: number;
  transactionId?: string;
  metadata?: {
    externalMetadata?: {
      paymentId?: string;
      billId?: string;
    };
    paymentId?: string;
    billId?: string;
  };
}

export async function POST(req: NextRequest) {
  const secret = process.env.PEY_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'PEY_WEBHOOK_SECRET no configurado' }, { status: 500 });
  }

  const rawBody = await req.text();

  let event: PeyWebhookPayload;
  try {
    const wh = new Webhook(secret);
    event = wh.verify(rawBody, {
      'webhook-id': req.headers.get('webhook-id') ?? '',
      'webhook-timestamp': req.headers.get('webhook-timestamp') ?? '',
      'webhook-signature': req.headers.get('webhook-signature') ?? '',
    }) as PeyWebhookPayload;
  } catch (err) {
    console.error('Firma de webhook inválida:', err);
    return NextResponse.json({ error: 'Firma inválida' }, { status: 400 });
  }

  // Solo procesamos pagos CoDi recibidos (QR o Push)
  if (
    event.type !== 'codi.qr.payment_received' &&
    event.type !== 'codi.pn.payment_received'
  ) {
    return NextResponse.json({ ok: true, ignored: event.type });
  }

  const transactionId = event.transactionId;
  const paymentId =
    event.metadata?.externalMetadata?.paymentId ?? event.metadata?.paymentId;

  if (!transactionId || !paymentId) {
    return NextResponse.json({ ok: true, warning: 'Sin paymentId o transactionId' });
  }

  const supabase = getSupabaseAdmin();

  // 1. Idempotencia: si esta transacción de Pey ya fue procesada, respondemos 200 sin duplicar
  const { data: existingTx } = await supabase
    .from('payments')
    .select('id')
    .eq('pey_transaction_id', transactionId)
    .maybeSingle();

  if (existingTx) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  // 2. Buscar el intento de pago en nuestra BD
  const { data: payment, error: payErr } = await supabase
    .from('payments')
    .select('*')
    .eq('id', paymentId)
    .single();

  if (payErr || !payment) {
    console.error('Pago no encontrado:', paymentId);
    return NextResponse.json({ ok: true, warning: 'Pago no encontrado' });
  }

  if (payment.status === 'PAID') {
    return NextResponse.json({ ok: true, alreadyPaid: true });
  }

  // 3. Marcar el pago como PAID
  const nowIso = new Date().toISOString();
  const { error: updatePayErr } = await supabase
    .from('payments')
    .update({
      status: 'PAID',
      pey_transaction_id: transactionId,
      paid_at: nowIso,
    })
    .eq('id', payment.id);

  if (updatePayErr) {
    console.error('Error actualizando payment:', updatePayErr);
    return NextResponse.json({ error: 'Error BD' }, { status: 500 });
  }

  // 4. Marcar todos los bill_items ligados a este payment como PAID
  await supabase
    .from('bill_items')
    .update({
      status: 'PAID',
      paid_by: payment.payer_name,
      payment_method: 'CODI',
      reserved_by: null,
      reserved_until: null,
    })
    .eq('payment_id', payment.id);

  // 5. Sumar propina si hubo y revisar si la cuenta ya quedó al 100%
  const { data: bill } = await supabase
    .from('bills')
    .select('tip_cents')
    .eq('id', payment.bill_id)
    .single();

  const { count: remainingCount } = await supabase
    .from('bill_items')
    .select('id', { count: 'exact', head: true })
    .eq('bill_id', payment.bill_id)
    .neq('status', 'PAID');

  await supabase
    .from('bills')
    .update({
      tip_cents: (bill?.tip_cents ?? 0) + (payment.tip_cents ?? 0),
      status: remainingCount === 0 ? 'SETTLED' : 'OPEN',
    })
    .eq('id', payment.bill_id);

  return NextResponse.json({ ok: true, paymentId: payment.id });
}