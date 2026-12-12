import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

interface InputItem {
  name: string;
  quantity: number;
  price_cents: number;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      venueSlug = 'el-guero',
      tableId,
      title,
      items,
      totalCents,
      isDemo,
    }: {
      venueSlug?: string;
      tableId?: string;
      title?: string;
      items?: InputItem[];
      totalCents?: number;
      isDemo?: boolean;
    } = body;

    const supabase = getSupabaseAdmin();

    // 1. Obtener el negocio
    const { data: venue, error: venueErr } = await supabase
      .from('venues')
      .select('id, name')
      .eq('slug', venueSlug)
      .single();

    if (venueErr || !venue) {
      return NextResponse.json({ error: 'Negocio no encontrado' }, { status: 404 });
    }

    // 2. Si es mesa fija, verificar que exista y no tenga cuenta activa abierta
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

    // 3. Generar código corto único de 3 dígitos (para Modo Taquería / Barra)
    const { data: activeBills } = await supabase
      .from('bills')
      .select('short_code')
      .eq('venue_id', venue.id)
      .in('status', ['OPEN', 'SETTLED']);

    const usedCodes = new Set((activeBills ?? []).map((b) => b.short_code));
    let shortCode = '';
    for (let i = 0; i < 30; i++) {
      const candidate = String(Math.floor(100 + Math.random() * 900));
      if (!usedCodes.has(candidate)) {
        shortCode = candidate;
        break;
      }
    }
    if (!shortCode) shortCode = String(Math.floor(1000 + Math.random() * 9000));

    // 4. Preparar los ítems a insertar
    let itemsToInsert: { bill_id?: string; name: string; amount_cents: number }[] = [];
    let isTotalOnly = false;

    if (isDemo) {
      // Cuenta instantánea para el jurado con montos de centavos reales para probar CoDi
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

    // 5. Crear la cuenta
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

    // 6. Insertar ítems
    const { error: itemsErr } = await supabase
      .from('bill_items')
      .insert(itemsToInsert.map((it) => ({ ...it, bill_id: bill.id })));

    if (itemsErr) {
      return NextResponse.json({ error: 'Error guardando platillos' }, { status: 500 });
    }

    // 7. Si es mesa fija, enlazar active_bill_id
    if (tableId) {
      await supabase
        .from('tables')
        .update({ active_bill_id: bill.id })
        .eq('id', tableId);
    }

    return NextResponse.json({ bill }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error interno al crear cuenta' }, { status: 500 });
  }
}