import { createBrowserClient } from '@supabase/ssr';

let client;

// One shared browser client for the whole tab. NEXT_PUBLIC_* variables must be
// referenced literally (not via a variable) so Next.js can inline them.
export function supabaseBrowser() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY (set them in .env.local / Vercel).'
    );
  }
  client = createBrowserClient(url, anon);
  return client;
}
