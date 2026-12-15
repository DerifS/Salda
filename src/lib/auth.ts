import { NextRequest } from 'next/server';
import { getSupabaseAdmin } from './supabase';

export async function getAuthenticatedVenue(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const supabase = getSupabaseAdmin();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(token);

  if (error || !user) {
    return null;
  }

  const { data: venue } = await supabase
    .from('venues')
    .select('*')
    .eq('owner_id', user.id)
    .limit(1)
    .maybeSingle();

  if (!venue) return null;
  return { user, venue };
}

export async function getStaffOrOwnerVenue(req: NextRequest) {
  const ownerAuth = await getAuthenticatedVenue(req);
  if (ownerAuth) {
    return { role: 'owner' as const, venue: ownerAuth.venue };
  }

  const waiterSlug = req.headers.get('x-venue-slug')?.trim();
  const waiterPin = req.headers.get('x-staff-pin')?.trim();
  if (!waiterSlug || !waiterPin) {
    return null;
  }

  const supabase = getSupabaseAdmin();
  const { data: venue } = await supabase
    .from('venues')
    .select('*')
    .eq('slug', waiterSlug)
    .maybeSingle();

  if (!venue || venue.staff_pin !== waiterPin) {
    return null;
  }

  return { role: 'waiter' as const, venue };
}