import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export async function POST(req: NextRequest) {
  try {
    const {
      businessName,
      tablesCount = 4,
      email,
      password,
    }: {
      businessName: string;
      tablesCount?: number;
      email: string;
      password: string;
    } = await req.json();

    if (!businessName?.trim() || !email?.trim() || !password || password.length < 6) {
      return NextResponse.json(
        { error: 'Ingresa nombre del negocio, correo y contraseña (mín. 6 caracteres)' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    // 1. Crear usuario ya confirmado en Supabase Auth
    const { data: userData, error: userErr } = await supabase.auth.admin.createUser({
      email: email.trim().toLowerCase(),
      password,
      email_confirm: true,
    });

    if (userErr || !userData.user) {
      return NextResponse.json(
        { error: userErr?.message || 'No se pudo registrar el correo (quizá ya existe)' },
        { status: 400 }
      );
    }

    // 2. Generar slug único para el negocio
    const baseSlug = slugify(businessName) || 'mi-negocio';
    let finalSlug = baseSlug;
    const { data: existingSlug } = await supabase
      .from('venues')
      .select('id')
      .eq('slug', baseSlug)
      .maybeSingle();

    if (existingSlug) {
      finalSlug = `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`;
    }

    // 3. Crear el negocio (venue)
    const { data: venue, error: venueErr } = await supabase
      .from('venues')
      .insert({
        slug: finalSlug,
        name: businessName.trim(),
        staff_pin: '1234',
        owner_id: userData.user.id,
      })
      .select()
      .single();

    if (venueErr || !venue) {
      await supabase.auth.admin.deleteUser(userData.user.id);
      return NextResponse.json({ error: 'Error creando el negocio' }, { status: 500 });
    }

    // 4. Crear mesas iniciales (1 a 30)
    const safeTables = Math.max(1, Math.min(30, Math.floor(Number(tablesCount) || 4)));
    const tableRows = Array.from({ length: safeTables }, (_, idx) => ({
      venue_id: venue.id,
      table_number: String(idx + 1),
      label: `Mesa ${idx + 1}`,
    }));
    await supabase.from('tables').insert(tableRows);

    // 5. Agregar 2 platillos iniciales de ejemplo (editables/eliminables)
    await supabase.from('menu_items').insert([
      { venue_id: venue.id, name: 'Platillo de ejemplo', category: 'General', price_cents: 5000 },
      { venue_id: venue.id, name: 'Bebida de ejemplo', category: 'Bebidas', price_cents: 2500 },
    ]);

    return NextResponse.json({ ok: true, venue }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Error interno al registrar negocio' }, { status: 500 });
  }
}