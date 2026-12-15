import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { getAuthenticatedVenue, getStaffOrOwnerVenue } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const supabase = getSupabaseAdmin();
  const auth = await getStaffOrOwnerVenue(req);

  let venue = auth?.venue ?? null;
  const role = auth?.role ?? 'public';

  if (!venue) {
    const venueSlug = req.nextUrl.searchParams.get('venue');
    if (!venueSlug) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }
    const { data } = await supabase.from('venues').select('*').eq('slug', venueSlug).single();
    venue = data;
  }

  if (!venue) {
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
    role,
    venue: {
      id: venue.id,
      slug: venue.slug,
      name: venue.name,
      ...(role === 'owner'
        ? {
            pey_bank_account_id: venue.pey_bank_account_id,
            pey_bank_status: venue.pey_bank_status,
            bank_clabe_last4: venue.bank_clabe_last4,
          }
        : {}),
    },
    menuItems: menuItems ?? [],
    tables: tables ?? [],
    activeBills: activeBills ?? [],
  });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthenticatedVenue(req);
  if (!auth) {
    return NextResponse.json({ error: 'Inicia sesión para editar tu menú' }, { status: 401 });
  }

  try {
    const { name, category = 'General', priceCents } = await req.json();
    if (!name?.trim() || !priceCents || priceCents < 1) {
      return NextResponse.json({ error: 'Nombre y precio válido requeridos' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: item, error } = await supabase
      .from('menu_items')
      .insert({
        venue_id: auth.venue.id,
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
  const auth = await getAuthenticatedVenue(req);
  if (!auth) {
    return NextResponse.json({ error: 'Inicia sesión para editar tu menú' }, { status: 401 });
  }

  try {
    const { id, name, category, priceCents } = await req.json();
    if (!id || !name?.trim() || !priceCents || priceCents < 1) {
      return NextResponse.json({ error: 'Datos inválidos para editar' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: item, error } = await supabase
      .from('menu_items')
      .update({
        name: name.trim(),
        category: category?.trim() || 'General',
        price_cents: Math.round(priceCents),
      })
      .eq('id', id)
      .eq('venue_id', auth.venue.id)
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
  const auth = await getAuthenticatedVenue(req);
  if (!auth) {
    return NextResponse.json({ error: 'Inicia sesión para editar tu menú' }, { status: 401 });
  }

  const itemId = req.nextUrl.searchParams.get('id');
  if (!itemId) {
    return NextResponse.json({ error: 'Falta id' }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  await supabase
    .from('menu_items')
    .update({ is_active: false })
    .eq('id', itemId)
    .eq('venue_id', auth.venue.id);

  return NextResponse.json({ ok: true });
}