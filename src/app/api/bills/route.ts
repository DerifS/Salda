import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

function generateShortCode(): string {
  return String(Math.floor(100 + Math.random() * 900));
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      venueSlug = 'el-guero',
      tableId = null,
      title,
      isTotalOnly = false,
      totalOnlyCents = 0,
      items = [],
      pin,
      staffPin,
      isDemo = false,
    }: {
      venueSlug?: string;
      tableId?: string | null;
      title?: string;
      isTotalOnly?: boolean;
      totalOnlyCents?: number;
      items?: { name: string; quantity: number; price_cents: number }[];
      pin?: string;
      staffPin?: string;
      isDemo?: boolean;
    } = body;

    const supabase = getSupabaseAdmin();

    const { data: venue, error: venueErr } = await supabase
      .from('venues')
      .select('id, name, staff_pin')
      .eq('slug', venueSlug)
      .single();

    if (venueErr || !venue) {
      return NextResponse.json({ error: 'Negocio no encontrado' }, { status: 404 });
    }

    if (!isDemo) {
      const providedPin = String(pin ?? staffPin ?? '').trim();
      if (!providedPin || providedPin !== String(venue.staff_pin).trim()) {
        return NextResponse.json({ error: 'PIN de mesero incorrecto' }, { status: 403 });
      }
    }

    let shortCode = generateShortCode();
    for (let i = 0; i < 6; i++) {
      const { data: existing } = await supabase
        .from('bills')
        .select('id')
        .eq('venue_id', venue.id)
        .eq('short_code', shortCode)
        .in('status', ['OPEN', 'SETTLED'])
        .maybeSingle();
      if (!existing) break;
      shortCode = generateShortCode();
    }

    const billTitle = isDemo
      ? `Mesa Demo #${shortCode}`
      : title?.trim() || `Orden #${shortCode}`;

    const { data: bill, error: billErr } = await supabase
      .from('bills')
      .insert({
        venue_id: venue.id,
        table_id: tableId || null,
        title: billTitle,
        short_code: shortCode,
        status: 'OPEN',
        is_total_only: Boolean(isTotalOnly),
      })
      .select()
      .single();

    if (billErr || !bill) {
      console.error(billErr);
      return NextResponse.json({ error: 'No se pudo crear la cuenta' }, { status: 500 });
    }

    if (tableId) {
      await supabase
        .from('tables')
        .update({ active_bill_id: bill.id })
        .eq('id', tableId)
        .eq('venue_id', venue.id);
    }

    const rowsToInsert: {
      bill_id: string;
      name: string;
      amount_cents: number;
      status: 'AVAILABLE';
    }[] = [];

    if (isDemo) {
      rowsToInsert.push(
        { bill_id: bill.id, name: 'Taco al Pastor (Demo)', amount_cents: 1, status: 'AVAILABLE' },
        { bill_id: bill.id, name: 'Gringa de Asada (Demo)', amount_cents: 1, status: 'AVAILABLE' },
        { bill_id: bill.id, name: 'Agua de Horchata (Demo)', amount_cents: 1, status: 'AVAILABLE' }
      );
    } else if (isTotalOnly) {
      if (!totalOnlyCents || totalOnlyCents < 1) {
        return NextResponse.json({ error: 'Monto total inválido' }, { status: 400 });
      }
      rowsToInsert.push({
        bill_id: bill.id,
        name: 'Consumo general de mesa',
        amount_cents: Math.round(totalOnlyCents),
        status: 'AVAILABLE',
      });
    } else {
      if (!items || items.length === 0) {
        return NextResponse.json({ error: 'Agrega al menos un platillo' }, { status: 400 });
      }
      for (const item of items) {
        const qty = Math.max(1, Math.min(50, Math.floor(item.quantity || 1)));
        const price = Math.max(1, Math.round(item.price_cents));
        for (let q = 0; q < qty; q++) {
          rowsToInsert.push({
            bill_id: bill.id,
            name: item.name.trim(),
            amount_cents: price,
            status: 'AVAILABLE',
          });
        }
      }
    }

    const { error: itemsErr } = await supabase.from('bill_items').insert(rowsToInsert);
    if (itemsErr) {
      console.error(itemsErr);
      return NextResponse.json({ error: 'Error insertando platillos' }, { status: 500 });
    }

    return NextResponse.json({ bill }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error interno creando cuenta' }, { status: 500 });
  }
}