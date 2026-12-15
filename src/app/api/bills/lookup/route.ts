import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function GET(req: NextRequest) {
  const venueSlug = req.nextUrl.searchParams.get('venue');
  const code = req.nextUrl.searchParams.get('code')?.trim();
  const tableNumber = req.nextUrl.searchParams.get('table')?.trim();

  const supabase = getSupabaseAdmin();

  if (code) {
    let query = supabase
      .from('bills')
      .select('id, title, short_code, status, venue_id')
      .eq('short_code', code)
      .in('status', ['OPEN', 'SETTLED'])
      .order('created_at', { ascending: false })
      .limit(1);

    if (venueSlug) {
      const { data: v } = await supabase
        .from('venues')
        .select('id')
        .eq('slug', venueSlug)
        .maybeSingle();
      if (!v) return NextResponse.json({ error: 'Negocio no encontrado' }, { status: 404 });
      query = query.eq('venue_id', v.id);
    }

    const { data: bill } = await query.maybeSingle();
    if (!bill) {
      return NextResponse.json(
        { error: `No hay cuenta abierta con el código ${code}` },
        { status: 404 }
      );
    }
    return NextResponse.json({ billId: bill.id, bill });
  }

  if (tableNumber) {
    const targetSlug = venueSlug || 'los-carnales';
    const { data: venue } = await supabase
      .from('venues')
      .select('id, name, slug')
      .eq('slug', targetSlug)
      .single();

    if (!venue) {
      return NextResponse.json({ error: 'Negocio no encontrado' }, { status: 404 });
    }

    const { data: table } = await supabase
      .from('tables')
      .select('id, table_number, label, active_bill_id')
      .eq('venue_id', venue.id)
      .eq('table_number', tableNumber)
      .maybeSingle();

    if (!table) {
      return NextResponse.json({ error: `Mesa ${tableNumber} no encontrada` }, { status: 404 });
    }
    return NextResponse.json({ venue, table, billId: table.active_bill_id });
  }

  return NextResponse.json({ error: 'Envía code o table' }, { status: 400 });
}