import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getPeyBankAccountStatus, registerPeyBankAccount } from '@/lib/pey';

// Verificar PIN o consultar estado actual del banco en Pey
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      venueSlug = 'el-guero',
      action,
      pin,
      name,
      newPin,
      holderName,
      clabe,
      entity,
      taxId,
    } = body;

    const supabase = getSupabaseAdmin();
    const { data: venue } = await supabase
      .from('venues')
      .select('*')
      .eq('slug', venueSlug)
      .single();

    if (!venue) {
      return NextResponse.json({ error: 'Negocio no encontrado' }, { status: 404 });
    }

    // 1. Verificar PIN contra Supabase (ya no hardcoded)
    if (action === 'verify-pin') {
      if (!pin || pin !== venue.staff_pin) {
        return NextResponse.json({ error: 'PIN incorrecto' }, { status: 403 });
      }
      return NextResponse.json({ ok: true });
    }

    // Todas las demás acciones requieren PIN válido
    if (!pin || pin !== venue.staff_pin) {
      return NextResponse.json({ error: 'PIN de mesero incorrecto' }, { status: 403 });
    }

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

    // 3. Registrar cuenta bancaria (CLABE) directo en Pey para este restaurante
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

    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error en configuración';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}