import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { createCodiPush, createCodiQr } from '@/lib/pey';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      billId,
      itemIds,
      customAmountCents,
      payerName,
      method,
      phoneNumber,
      tipCents = 0,
      staffPin,
    }: {
      billId: string;
      itemIds?: string[];
      customAmountCents?: number; // Para abono libre en "Solo total"
      payerName: string;
      method: 'CODI_QR' | 'CODI_PN' | 'CASH';
      phoneNumber?: string;
      tipCents?: number;
      staffPin?: string;
    } = body;

    if (!billId || !payerName?.trim()) {
      return NextResponse.json({ error: 'Falta el nombre o la cuenta' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    // 1. Obtener cuenta y validar negocio
    const { data: bill, error: billErr } = await supabase
      .from('bills')
      .select('*, venues(name, staff_pin, pey_bank_account_id, pey_bank_status)')
      .eq('id', billId)
      .single();

    if (billErr || !bill || bill.status === 'CLOSED') {
      return NextResponse.json({ error: 'Cuenta no disponible' }, { status: 404 });
    }

    const venueData = bill.venues as unknown as {
      name: string;
      staff_pin: string;
      pey_bank_account_id: string | null;
      pey_bank_status: string | null;
    };

    // 2. Si es pago en efectivo, validar PIN del mesero
    if (method === 'CASH') {
      if (!staffPin || staffPin !== venueData.staff_pin) {
        return NextResponse.json({ error: 'PIN de mesero incorrecto' }, { status: 403 });
      }
    }

    // 3. Liberar reservas expiradas automáticamente antes de validar disponibilidad
    const nowIso = new Date().toISOString();
    const { data: expiredItems } = await supabase
      .from('bill_items')
      .select('payment_id')
      .eq('bill_id', billId)
      .eq('status', 'RESERVED')
      .lt('reserved_until', nowIso);

    if (expiredItems && expiredItems.length > 0) {
      const expiredPaymentIds = Array.from(
        new Set(expiredItems.map((i) => i.payment_id).filter(Boolean))
      );
      await supabase
        .from('bill_items')
        .update({
          status: 'AVAILABLE',
          payment_id: null,
          reserved_by: null,
          reserved_until: null,
        })
        .eq('bill_id', billId)
        .eq('status', 'RESERVED')
        .lt('reserved_until', nowIso);

      if (expiredPaymentIds.length > 0) {
        await supabase
          .from('payments')
          .update({ status: 'EXPIRED' })
          .in('id', expiredPaymentIds)
          .eq('status', 'PENDING');
      }
    }

    // 4. Determinar qué ítems se van a cobrar
    let targetItems: { id: string; amount_cents: number; name: string }[] = [];

    if (customAmountCents && customAmountCents > 0) {
      // Abono libre / división sobre saldo disponible (ej. Modo Solo Total)
      const { data: availItem } = await supabase
        .from('bill_items')
        .select('*')
        .eq('bill_id', billId)
        .eq('status', 'AVAILABLE')
        .gte('amount_cents', customAmountCents)
        .order('amount_cents', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (!availItem) {
        return NextResponse.json(
          { error: 'El monto supera el saldo disponible actual' },
          { status: 409 }
        );
      }

      const remainder = availItem.amount_cents - Math.round(customAmountCents);
      if (remainder > 0) {
        // Partimos ese renglón en: la parte a pagar ahora + el saldo restante
        await supabase
          .from('bill_items')
          .update({ amount_cents: Math.round(customAmountCents), split_label: 'Abono' })
          .eq('id', availItem.id);

        await supabase.from('bill_items').insert({
          bill_id: billId,
          name: availItem.name,
          amount_cents: remainder,
          status: 'AVAILABLE',
        });
      }
      targetItems = [{ id: availItem.id, amount_cents: Math.round(customAmountCents), name: availItem.name }];
    } else if (Array.isArray(itemIds) && itemIds.length > 0) {
      const { data: selected } = await supabase
        .from('bill_items')
        .select('*')
        .eq('bill_id', billId)
        .in('id', itemIds)
        .eq('status', 'AVAILABLE');

      if (!selected || selected.length !== itemIds.length) {
        return NextResponse.json(
          { error: 'Uno o más platillos ya están siendo pagados por alguien más' },
          { status: 409 }
        );
      }
      targetItems = selected;
    } else {
      return NextResponse.json({ error: 'Selecciona qué deseas pagar' }, { status: 400 });
    }

    const subtotalCents = targetItems.reduce((acc, it) => acc + it.amount_cents, 0);
    const safeTipCents = Math.max(0, Math.round(tipCents));
    const totalCents = subtotalCents + safeTipCents;
    const targetIds = targetItems.map((i) => i.id);

    // 5. Si es EFECTIVO (CASH), se salda al instante
    if (method === 'CASH') {
      const { data: cashPay, error: cashErr } = await supabase
        .from('payments')
        .insert({
          bill_id: billId,
          payer_name: payerName.trim(),
          method: 'CASH',
          subtotal_cents: subtotalCents,
          tip_cents: safeTipCents,
          total_cents: totalCents,
          status: 'PAID',
          paid_at: nowIso,
        })
        .select()
        .single();

      if (cashErr || !cashPay) {
        return NextResponse.json({ error: 'Error registrando efectivo' }, { status: 500 });
      }

      await supabase
        .from('bill_items')
        .update({
          status: 'PAID',
          payment_id: cashPay.id,
          paid_by: payerName.trim(),
          payment_method: 'CASH',
        })
        .in('id', targetIds);

      const { count: remaining } = await supabase
        .from('bill_items')
        .select('id', { count: 'exact', head: true })
        .eq('bill_id', billId)
        .neq('status', 'PAID');

      await supabase
        .from('bills')
        .update({
          tip_cents: (bill.tip_cents ?? 0) + safeTipCents,
          status: remaining === 0 ? 'SETTLED' : 'OPEN',
        })
        .eq('id', billId);

      return NextResponse.json({ payment: cashPay });
    }

    // 6. Si es CoDi (QR o Push): crear payment PENDING y reservar ítems por 6 minutos
    const expiresAt = new Date(Date.now() + 6 * 60 * 1000).toISOString();
    const { data: payment, error: payInsertErr } = await supabase
      .from('payments')
      .insert({
        bill_id: billId,
        payer_name: payerName.trim(),
        method,
        subtotal_cents: subtotalCents,
        tip_cents: safeTipCents,
        total_cents: totalCents,
        status: 'PENDING',
        expires_at: expiresAt,
      })
      .select()
      .single();

    if (payInsertErr || !payment) {
      return NextResponse.json({ error: 'No se pudo iniciar el cobro' }, { status: 500 });
    }

    // Bloqueo atómico de los platillos (solo si siguen AVAILABLE)
    const { data: lockedItems } = await supabase
      .from('bill_items')
      .update({
        status: 'RESERVED',
        payment_id: payment.id,
        reserved_by: payerName.trim(),
        reserved_until: expiresAt,
      })
      .in('id', targetIds)
      .eq('status', 'AVAILABLE')
      .select('id');

    if (!lockedItems || lockedItems.length !== targetIds.length) {
      // Alguien ganó el clic en el último milisegundo -> revertir
      await supabase
        .from('bill_items')
        .update({ status: 'AVAILABLE', payment_id: null, reserved_by: null, reserved_until: null })
        .eq('payment_id', payment.id);
      await supabase.from('payments').update({ status: 'CANCELLED' }).eq('id', payment.id);

      return NextResponse.json(
        { error: 'Otro comensal acaba de seleccionar estos platillos' },
        { status: 409 }
      );
    }

    // 7. Llamar a la API real de Pey
    const amountMxn = totalCents / 100;
    const concept = `${venueData.name} - ${bill.title}`;
    const metadata = { paymentId: payment.id, billId: bill.id };

    const bankAccountId =
      venueData.pey_bank_status === 'ACTIVE' ? venueData.pey_bank_account_id : null;

    try {
      if (method === 'CODI_QR') {
        const qrRes = await createCodiQr({
          amountMxn,
          concept,
          numRef: bill.short_code ?? undefined,
          metadata,
          bankAccountId,
        });
        await supabase
          .from('payments')
          .update({ pey_qr_string: qrRes.qrString })
          .eq('id', payment.id);

        return NextResponse.json({
          payment: { ...payment, pey_qr_string: qrRes.qrString },
        });
      } else {
        if (!phoneNumber) {
          throw new Error('Ingresa tu número celular de 10 dígitos');
        }
        await createCodiPush({
          phoneNumber,
          amountMxn,
          concept,
          numRef: bill.short_code ?? undefined,
          metadata,
          bankAccountId,
        });
        return NextResponse.json({ payment });
      }
    } catch (peyErr: unknown) {
      // Si falla Pey (ej. teléfono inválido), liberamos los platillos de inmediato
      await supabase
        .from('bill_items')
        .update({ status: 'AVAILABLE', payment_id: null, reserved_by: null, reserved_until: null })
        .eq('payment_id', payment.id);
      await supabase.from('payments').update({ status: 'CANCELLED' }).eq('id', payment.id);

      const message = peyErr instanceof Error ? peyErr.message : 'Error conectando con Pey';
      return NextResponse.json({ error: message }, { status: 400 });
    }
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error procesando el pago' }, { status: 500 });
  }
}