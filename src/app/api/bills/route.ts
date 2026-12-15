import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getAuthenticatedVenue } from '@/lib/auth';

interface InputItem {
  name: string;
  quantity: number;
  price_cents: number;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      tableId,
      title,
      items,
      totalCents,
      isDemo,
    }: {
      tableId?: string;
      title?: string;
      items?: InputItem[];
      totalCents?: number;
      isDemo?: boolean;
    } = body;

    const supabase = getSupabaseAdmin();
    let venue: { id: string; name: string } | null = null;

    if (isDemo) {
      // Demo pública de 1 clic en la Landing usa Taquería Los Carnales
      const { data } = await supabase
        .from('venues')
        .select('id, name')
        .eq('slug', 'los-carnales')
        .single();
      venue = data;
    } else {
      const auth = await getAuthenticatedVenue(req);
      if (!auth) {
        return NextResponse.json({ error: 'Inicia sesión para abrir cuentas' }, { status: 401 });
      }
      venue = { id: auth.venue.id, name: auth.venue.name };
    }

    if (!venue) {
      return NextResponse.json({ error: 'Negocio no encontrado' }, { status: 404 });
    }

    let tableLabel = title?.trim();
    if (tableId) {
      const { data: table } = await supabase
        .from('tables')
        .select('id, label, active_bill_id')
        .eq('id', tableId)
        .eq('venue_id', venue.id)
        .single();

      if (!table) {
        return NextResponse.json({ error: 'Mesa no encontrada' }, { status: 404 });
      }
      if (table.active_bill_id) {
        return NextResponse.json(
          { error: 'Esta mesa ya tiene una cuenta abierta', activeBillId: table.active_bill_id },
          { status: 409 }
        );
      }
      tableLabel = tableLabel || table.label;
    }

    // Código corto único global entre órdenes abiertas
    const { data: activeBills } = await supabase
      .from('bills')
      .select('short_code')
      .in('status', ['OPEN', 'SETTLED']);

    const usedCodes = new Set((activeBills ?? []).map((b) => b.short_code));
    let shortCode = '';
    for (let i = 0; i < 40; i++) {
      const candidate = String(Math.floor(100 + Math.random() * 900));
      if (!usedCodes.has(candidate)) {
        shortCode = candidate;
        break;
      }
    }
    if (!shortCode) shortCode = String(Math.floor(1000 + Math.random() * 9000));

    let itemsToInsert: { name: string; amount_cents: number }[] = [];
    let isTotalOnly = false;

    if (isDemo) {
      itemsToInsert = [
        { name: 'Taco al Pastor (Demo)', amount_cents: 1 },
        { name: 'Taco al Pastor (Demo)', amount_cents: 1 },
        { name: 'Gringa (Demo)', amount_cents: 2 },
        { name: 'Guacamole al centro (Demo)', amount_cents: 3 },
        { name: 'Agua de Horchata (Demo)', amount_cents: 1 },
      ];
      tableLabel = tableLabel || `Orden Demo #${shortCode}`;
    } else if (Array.isArray(items) && items.length > 0) {
      for (const item of items) {
        const qty = Math.max(1, Math.min(50, Math.floor(item.quantity || 1)));
        const price = Math.max(1, Math.round(item.price_cents));
        for (let q = 0; q < qty; q++) {
          itemsToInsert.push({ name: item.name.trim(), amount_cents: price });
        }
      }
    } else if (totalCents && totalCents > 0) {
      isTotalOnly = true;
      itemsToInsert = [{ name: 'Consumo general de mesa', amount_cents: Math.round(totalCents) }];
    } else {
      return NextResponse.json({ error: 'Agrega al menos un platillo o un monto total' }, { status: 400 });
    }

    const { data: bill, error: billErr } = await supabase
      .from('bills')
      .insert({
        venue_id: venue.id,
        table_id: tableId ?? null,
        short_code: shortCode,
        title: tableLabel || `Orden #${shortCode}`,
        status: 'OPEN',
        is_total_only: isTotalOnly,
      })
      .select()
      .single();

    if (billErr || !bill) {
      return NextResponse.json({ error: 'No se pudo crear la cuenta' }, { status: 500 });
    }

    const { error: itemsErr } = await supabase
      .from('bill_items')
      .insert(itemsToInsert.map((it) => ({ ...it, bill_id: bill.id })));

    if (itemsErr) {
      return NextResponse.json({ error: 'Error guardando platillos' }, { status: 500 });
    }

    if (tableId) {
      await supabase.from('tables').update({ active_bill_id: bill.id }).eq('id', tableId);
    }

    return NextResponse.json({ bill }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error interno al crear cuenta' }, { status: 500 });
  }
}