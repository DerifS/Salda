import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  const { paymentId } = await context.params;
  const supabase = getSupabaseAdmin();

  const { data: payment } = await supabase
    .from('payments')
    .select('id, status')
    .eq('id', paymentId)
    .single();

  if (!payment || payment.status !== 'PENDING') {
    return NextResponse.json({ ok: true });
  }

  await supabase
    .from('bill_items')
    .update({
      status: 'AVAILABLE',
      payment_id: null,
      reserved_by: null,
      reserved_until: null,
    })
    .eq('payment_id', paymentId)
    .eq('status', 'RESERVED');

  await supabase
    .from('payments')
    .update({ status: 'CANCELLED' })
    .eq('id', paymentId);

  return NextResponse.json({ ok: true });
}