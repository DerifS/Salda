import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function GET(req: NextRequest) {
  const venueSlug = req.nextUrl.searchParams.get('venue') || 'el-guero';
  const supabase = getSupabaseAdmin();

  const { data: venue, error } = await supabase
    .from('venues')
    .select('id, slug, name, pey_bank_account_id, pey_bank_status, bank_clabe_last4')
    .eq('slug', venueSlug)
    .single();

  if (error || !venue) {
    return NextResponse.json({ error: 'Negocio no encontrado' }, { status: 404 });
  }

  const [{ data: menuItems }, { data: tables }, { data: activeBills }] = await Promise.all([
    supabase
      .from('menu_items')
      .select('*')
      .eq('venue_id', venue.id)
      .eq('is_active', true)
      .order('category')
      .order('name'),
    supabase
      .from('tables')
      .select('id, table_number, label, active_bill_id')
      .eq('venue_id', venue.id)
      .order('table_number'),
    supabase
      .from('bills')
      .select('id, title, short_code, status, table_id, created_at')
      .eq('venue_id', venue.id)
      .in('status', ['OPEN', 'SETTLED'])
      .order('created_at', { ascending: false }),
  ]);

  return NextResponse.json({
    venue,
    menuItems: menuItems ?? [],
    tables: tables ?? [],
    activeBills: activeBills ?? [],
  });
}

export async function POST(req: NextRequest) {
  try {
    const {
      venueSlug = 'el-guero',
      name,
      category = 'General',
      priceCents,
      staffPin,
    }: {
      venueSlug?: string;
      name: string;
      category?: string;
      priceCents: number;
      staffPin: string;
    } = await req.json();

    if (!name?.trim() || !priceCents || priceCents < 1) {
      return NextResponse.json({ error: 'Nombre y precio válido requeridos' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: venue } = await supabase
      .from('venues')
      .select('id, staff_pin')
      .eq('slug', venueSlug)
      .single();

    if (!venue || staffPin !== venue.staff_pin) {
      return NextResponse.json({ error: 'PIN de mesero incorrecto' }, { status: 403 });
    }

    const { data: item, error } = await supabase
      .from('menu_items')
      .insert({
        venue_id: venue.id,
        name: name.trim(),
        category: category.trim() || 'General',
        price_cents: Math.round(priceCents),
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: 'No se pudo guardar el platillo' }, { status: 500 });
    }

    return NextResponse.json({ item }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Error creando platillo' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const {
      id,
      venueSlug = 'el-guero',
      name,
      category,
      priceCents,
      staffPin,
    }: {
      id: string;
      venueSlug?: string;
      name: string;
      category: string;
      priceCents: number;
      staffPin: string;
    } = await req.json();

    if (!id || !name?.trim() || !priceCents || priceCents < 1) {
      return NextResponse.json({ error: 'Datos inválidos para editar' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: venue } = await supabase
      .from('venues')
      .select('id, staff_pin')
      .eq('slug', venueSlug)
      .single();

    if (!venue || staffPin !== venue.staff_pin) {
      return NextResponse.json({ error: 'PIN de mesero incorrecto' }, { status: 403 });
    }

    const { data: item, error } = await supabase
      .from('menu_items')
      .update({
        name: name.trim(),
        category: category?.trim() || 'General',
        price_cents: Math.round(priceCents),
      })
      .eq('id', id)
      .eq('venue_id', venue.id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: 'No se pudo actualizar el platillo' }, { status: 500 });
    }

    return NextResponse.json({ item });
  } catch {
    return NextResponse.json({ error: 'Error editando platillo' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const itemId = req.nextUrl.searchParams.get('id');
  const staffPin = req.nextUrl.searchParams.get('pin');
  const venueSlug = req.nextUrl.searchParams.get('venue') || 'el-guero';

  if (!itemId || !staffPin) {
    return NextResponse.json({ error: 'Faltan parámetros' }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: venue } = await supabase
    .from('venues')
    .select('id, staff_pin')
    .eq('slug', venueSlug)
    .single();

  if (!venue || staffPin !== venue.staff_pin) {
    return NextResponse.json({ error: 'PIN de mesero incorrecto' }, { status: 403 });
  }

  await supabase
    .from('menu_items')
    .update({ is_active: false })
    .eq('id', itemId)
    .eq('venue_id', venue.id);

  return NextResponse.json({ ok: true });
}