import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';

function redirectWithCookies(url, sourceRes) {
  const redirectRes = NextResponse.redirect(url);
  sourceRes.cookies.getAll().forEach((cookie) => {
    redirectRes.cookies.set(cookie);
  });
  return redirectRes;
}

// Validates the Supabase user via getUser() (which refreshes expired tokens)
// and enforces route authentication + role access across /, /login, /drill, and /dashboard.
export async function middleware(req) {
  let res = NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      get(name) {
        return req.cookies.get(name)?.value;
      },
      set(name, value, options) {
        req.cookies.set({ name, value, ...options });
        res.cookies.set({ name, value, ...options });
      },
      remove(name, options) {
        req.cookies.set({ name, value: '', ...options });
        res.cookies.set({ name, value: '', ...options });
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  const path = req.nextUrl.pathname;

  const isProtected = path.startsWith('/drill') || path.startsWith('/dashboard');
  if (isProtected && !user) {
    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', path);
    return redirectWithCookies(loginUrl, res);
  }

  if (user && (path.startsWith('/dashboard') || path === '/login')) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    const isTeacher = profile?.role === 'teacher';

    if (path.startsWith('/dashboard') && !isTeacher) {
      const drillUrl = req.nextUrl.clone();
      drillUrl.pathname = '/drill';
      drillUrl.search = '';
      return redirectWithCookies(drillUrl, res);
    }

    if (path === '/login') {
      const homeUrl = req.nextUrl.clone();
      homeUrl.pathname = isTeacher ? '/dashboard' : '/drill';
      homeUrl.search = '';
      return redirectWithCookies(homeUrl, res);
    }
  }

  return res;
}

export const config = {
  matcher: ['/', '/login', '/drill/:path*', '/dashboard/:path*'],
};
