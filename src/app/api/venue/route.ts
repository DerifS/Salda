import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getAuthenticatedVenue } from '@/lib/auth';
import { getPeyBankAccountStatus, registerPeyBankAccount } from '@/lib/pey';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, pin, billId, name, newPin, holderName, clabe, entity, taxId } = body;
    const supabase = getSupabaseAdmin();

    // 1. Verificar PIN de mesero dentro de una mesa (no requiere login de dueño)
    // 1. Verificar PIN de mesero (desde una mesa por billId o desde /login por venueSlug)
    if (action === 'verify-pin') {
      let expectedPin: string | null = null;
      let venueName = '';
      if (billId) {
        const { data: bill } = await supabase
          .from('bills')
          .select('venues(name, staff_pin)')
          .eq('id', billId)
          .single();
        const v = bill?.venues as unknown as { name: string; staff_pin: string } | null;
        expectedPin = v?.staff_pin ?? null;
        venueName = v?.name ?? '';
      } else if (body.venueSlug) {
        const { data: v } = await supabase
          .from('venues')
          .select('name, staff_pin')
          .eq('slug', String(body.venueSlug).trim())
          .maybeSingle();
        expectedPin = v?.staff_pin ?? null;
        venueName = v?.name ?? '';
      }
      if (!expectedPin || !pin || pin !== expectedPin) {
        return NextResponse.json({ error: 'Negocio o PIN incorrecto' }, { status: 403 });
      }
      return NextResponse.json({ ok: true, venueName });
    }

    // Todas las demás acciones son exclusivas del dueño autenticado
    const auth = await getAuthenticatedVenue(req);
    if (!auth) {
      return NextResponse.json({ error: 'Sesión expirada o no autorizada' }, { status: 401 });
    }
    const venue = auth.venue;

    // 2. Actualizar nombre del negocio o PIN
    if (action === 'update-info') {
      const updates: Record<string, string> = {};
      if (name?.trim()) updates.name = name.trim();
      if (newPin?.trim()) {
        if (!/^[0-9]{4,6}$/.test(newPin.trim())) {
          return NextResponse.json({ error: 'El PIN debe ser de 4 a 6 dígitos' }, { status: 400 });
        }
        updates.staff_pin = newPin.trim();
      }
      if (Object.keys(updates).length > 0) {
        await supabase.from('venues').update(updates).eq('id', venue.id);
      }
      return NextResponse.json({ ok: true, newPin: updates.staff_pin });
    }

    // 3. Registrar CLABE en Pey
    if (action === 'register-bank') {
      const result = await registerPeyBankAccount({
        alias: venue.name,
        name: holderName,
        clabe,
        entity: entity === 'BUSINESS' ? 'BUSINESS' : 'PERSON',
        taxId,
      });

      const last4 = String(clabe).replace(/\D/g, '').slice(-4);
      await supabase
        .from('venues')
        .update({
          pey_bank_account_id: result.id,
          pey_bank_status: result.status || 'PENDING',
          bank_clabe_last4: last4,
        })
        .eq('id', venue.id);

      return NextResponse.json({
        ok: true,
        bankAccountId: result.id,
        status: result.status || 'PENDING',
        last4,
      });
    }

    // 4. Consultar estado en Banxico / Pey
    if (action === 'refresh-bank-status') {
      if (!venue.pey_bank_account_id) {
        return NextResponse.json({ status: 'NONE' });
      }
      const statusRes = await getPeyBankAccountStatus(venue.pey_bank_account_id);
      await supabase
        .from('venues')
        .update({ pey_bank_status: statusRes.status })
        .eq('id', venue.id);

      return NextResponse.json({ ok: true, status: statusRes.status });
    }

    // 5. Agregar mesa fija
    if (action === 'add-table') {
      const tableNumber = String(body.tableNumber ?? '').trim();
      const label = String(body.label ?? '').trim() || `Mesa ${tableNumber}`;

      if (!tableNumber || tableNumber.length > 12) {
        return NextResponse.json(
          { error: 'Ingresa un número o identificador corto de mesa (máx. 12 caracteres)' },
          { status: 400 }
        );
      }

      const { data: existing } = await supabase
        .from('tables')
        .select('id')
        .eq('venue_id', venue.id)
        .eq('table_number', tableNumber)
        .maybeSingle();

      if (existing) {
        return NextResponse.json({ error: `Ya existe una mesa "${tableNumber}"` }, { status: 409 });
      }

      const { data: table, error: insErr } = await supabase
        .from('tables')
        .insert({ venue_id: venue.id, table_number: tableNumber, label })
        .select()
        .single();

      if (insErr) {
        return NextResponse.json({ error: 'No se pudo crear la mesa' }, { status: 500 });
      }
      return NextResponse.json({ ok: true, table });
    }

    // 6. Eliminar mesa libre
    if (action === 'delete-table') {
      const tableId = String(body.tableId ?? '').trim();
      const { data: table } = await supabase
        .from('tables')
        .select('id, active_bill_id')
        .eq('id', tableId)
        .eq('venue_id', venue.id)
        .single();

      if (!table) {
        return NextResponse.json({ error: 'Mesa no encontrada' }, { status: 404 });
      }
      if (table.active_bill_id) {
        return NextResponse.json(
          { error: 'No puedes eliminar una mesa con cuenta abierta; libérala primero' },
          { status: 409 }
        );
      }

      await supabase.from('tables').delete().eq('id', tableId);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error en configuración';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}