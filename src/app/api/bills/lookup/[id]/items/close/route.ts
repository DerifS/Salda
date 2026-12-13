import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: billId } = await context.params;
  const { staffPin }: { staffPin?: string } = await req.json();

  const supabase = getSupabaseAdmin();
  const { data: bill } = await supabase
    .from('bills')
    .select('id, table_id, venues(staff_pin)')
    .eq('id', billId)
    .single();

  if (!bill) {
    return NextResponse.json({ error: 'Cuenta no encontrada' }, { status: 404 });
  }

  const venueData = bill.venues as unknown as { staff_pin: string };
  if (!staffPin || staffPin !== venueData.staff_pin) {
    return NextResponse.json({ error: 'PIN de mesero incorrecto' }, { status: 403 });
  }

  await supabase
    .from('bills')
    .update({ status: 'CLOSED', closed_at: new Date().toISOString() })
    .eq('id', billId);

  if (bill.table_id) {
    await supabase
      .from('tables')
      .update({ active_bill_id: null })
      .eq('id', bill.table_id)
      .eq('active_bill_id', billId);
  }

  return NextResponse.json({ ok: true });
}