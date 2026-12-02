import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';

// Refreshes the Supabase session, sends signed-out visitors to /login, and
// keeps students out of the teacher dashboard.
export async function middleware(req) {
  let res = NextResponse.next({ request: req });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          cookiesToSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    }
  );

  // getUser() validates the token with Supabase (getSession() only trusts the
  // cookie) and performs the refresh, so use it for any access decision.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const path = req.nextUrl.pathname;

  // Redirect while carrying over any cookies refreshed during this request.
  function redirect(pathname, params = {}) {
    const url = req.nextUrl.clone();
    url.pathname = pathname;
    url.search = '';
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const out = NextResponse.redirect(url);
    res.cookies.getAll().forEach((c) => out.cookies.set(c));
    return out;
  }

  const isProtected = path.startsWith('/drill') || path.startsWith('/dashboard');
  if (isProtected && !user) {
    return redirect('/login', { next: path + req.nextUrl.search });
  }

  // Teacher-only area. RLS still protects the data; this stops students from
  // seeing the teacher UI at all.
  if (user && path.startsWith('/dashboard')) {
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (profile?.role !== 'teacher') return redirect('/drill');
  }

  return res;
}

// '/' is included so the session is refreshed before app/page.js reads it.
export const config = {
  matcher: ['/', '/drill/:path*', '/dashboard/:path*'],
};
