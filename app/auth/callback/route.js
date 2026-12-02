import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabaseServer';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { safeNext } from '../../../lib/mastery';

// Fallback path for the magic LINK in the sign-in email (the sign-in code
// typed on /login does not come through here). Exchanges the code for a
// session, then routes the person by role.
export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = safeNext(searchParams.get('next'), '/drill'); // blocks open redirects

  const fail = (reason) => NextResponse.redirect(`${origin}/login?error=${reason}`);

  if (!code) return fail('missing_code');

  const supabase = supabaseServer();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data?.user) {
    console.error('auth/callback: code exchange failed', error?.message);
    return fail('link_failed');
  }

  // Role lookup uses the service-role client keyed by the verified user id
  // (kept from the original design: a lookup on the just-created session was
  // reported to race the auth context). If it fails, send the user to "/",
  // which looks the role up again server-side and routes them.
  const { data: profile, error: profileErr } = await supabaseAdmin()
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .maybeSingle();
  if (profileErr) {
    console.error('auth/callback: profile lookup failed', profileErr.message);
    return NextResponse.redirect(`${origin}/`);
  }

  if (profile?.role === 'teacher') {
    return NextResponse.redirect(`${origin}${next.startsWith('/dashboard') ? next : '/dashboard'}`);
  }
  return NextResponse.redirect(`${origin}${next}`);
}
