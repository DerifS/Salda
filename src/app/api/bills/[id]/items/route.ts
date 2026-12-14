import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: billId } = await context.params;
    const body = await req.json();
    const supabase = getSupabaseAdmin();

    const { data: bill } = await supabase
      .from('bills')
      .select('id, status, venues(staff_pin)')
      .eq('id', billId)
      .single();

    if (!bill || bill.status === 'CLOSED') {
      return NextResponse.json({ error: 'Cuenta cerrada o no encontrada' }, { status: 404 });
    }

    // ACCIÓN 1: Dividir un platillo al centro entre N partes (ej. Guacamole ÷ 3)
    if (body.action === 'split') {
      const { itemId, parts }: { itemId: string; parts: number } = body;
      const safeParts = Math.floor(parts);
      if (!itemId || safeParts < 2 || safeParts > 12) {
        return NextResponse.json({ error: 'Divide entre 2 y 12 partes' }, { status: 400 });
      }

      const { data: item } = await supabase
        .from('bill_items')
        .select('*')
        .eq('id', itemId)
        .eq('bill_id', billId)
        .eq('status', 'AVAILABLE')
        .single();

      if (!item) {
        return NextResponse.json({ error: 'El platillo ya no está disponible para dividir' }, { status: 409 });
      }

      if (item.amount_cents < safeParts) {
        return NextResponse.json(
          { error: 'El monto en centavos es muy pequeño para dividirlo en tantas partes' },
          { status: 400 }
        );
      }

      const base = Math.floor(item.amount_cents / safeParts);
      const remainder = item.amount_cents % safeParts;

      // Actualizamos el registro original con la primera fracción (solo si sigue AVAILABLE)
      const { data: updated, error: updErr } = await supabase
        .from('bill_items')
        .update({
          amount_cents: base + (remainder > 0 ? 1 : 0),
          split_label: `1/${safeParts}`,
        })
        .eq('id', item.id)
        .eq('status', 'AVAILABLE')
        .select()
        .single();

      if (updErr || !updated) {
        return NextResponse.json({ error: 'No se pudo dividir' }, { status: 409 });
      }

      // Insertamos las partes restantes repartiendo el residuo de centavos sin perder 1 centavo
      const extraRows = [];
      for (let i = 1; i < safeParts; i++) {
        extraRows.push({
          bill_id: billId,
          name: item.name,
          amount_cents: base + (i < remainder ? 1 : 0),
          split_label: `1/${safeParts}`,
          status: 'AVAILABLE',
        });
      }

      await supabase.from('bill_items').insert(extraRows);
      return NextResponse.json({ ok: true });
    }

    // ACCIÓN 2: Agregar nueva ronda de platillos (requiere PIN de mesero)
    const venueData = bill.venues as unknown as { staff_pin: string };
    if (!body.staffPin || body.staffPin !== venueData.staff_pin) {
      return NextResponse.json({ error: 'PIN de mesero incorrecto' }, { status: 403 });
    }

    const items: { name: string; quantity: number; price_cents: number }[] = body.items ?? [];
    if (items.length === 0) {
      return NextResponse.json({ error: 'No hay platillos para agregar' }, { status: 400 });
    }

    const rowsToInsert = [];
    for (const item of items) {
      const qty = Math.max(1, Math.min(50, Math.floor(item.quantity || 1)));
      const price = Math.max(1, Math.round(item.price_cents));
      for (let q = 0; q < qty; q++) {
        rowsToInsert.push({
          bill_id: billId,
          name: item.name.trim(),
          amount_cents: price,
          status: 'AVAILABLE',
        });
      }
    }

    await supabase.from('bill_items').insert(rowsToInsert);

    // Si la cuenta estaba SETTLED (100%) y pidieron otra ronda, vuelve a OPEN
    if (bill.status === 'SETTLED') {
      await supabase.from('bills').update({ status: 'OPEN' }).eq('id', billId);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error actualizando platillos' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: billId } = await context.params;
  const itemId = req.nextUrl.searchParams.get('itemId');
  const staffPin = req.nextUrl.searchParams.get('pin');

  if (!itemId || !staffPin) {
    return NextResponse.json({ error: 'Faltan parámetros' }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: bill } = await supabase
    .from('bills')
    .select('id, venues(staff_pin)')
    .eq('id', billId)
    .single();

  if (!bill) {
    return NextResponse.json({ error: 'Cuenta no encontrada' }, { status: 404 });
  }

  const venueData = bill.venues as unknown as { staff_pin: string };
  if (staffPin !== venueData.staff_pin) {
    return NextResponse.json({ error: 'PIN de mesero incorrecto' }, { status: 403 });
  }

  // Solo permite borrar ítems que aún no hayan sido pagados ni reservados
  const { error } = await supabase
    .from('bill_items')
    .delete()
    .eq('id', itemId)
    .eq('bill_id', billId)
    .eq('status', 'AVAILABLE');

  if (error) {
    return NextResponse.json({ error: 'No se pudo eliminar el ítem' }, { status: 400 });
  }

  // Revisar si con lo que quedó la cuenta ya está 100% pagada
  const { count: remaining } = await supabase
    .from('bill_items')
    .select('id', { count: 'exact', head: true })
    .eq('bill_id', billId)
    .neq('status', 'PAID');

  const { count: totalItems } = await supabase
    .from('bill_items')
    .select('id', { count: 'exact', head: true })
    .eq('bill_id', billId);

  if (totalItems && totalItems > 0 && remaining === 0) {
    await supabase.from('bills').update({ status: 'SETTLED' }).eq('id', billId);
  }

  return NextResponse.json({ ok: true });
}