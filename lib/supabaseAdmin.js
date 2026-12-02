import 'server-only';
import { createClient } from '@supabase/supabase-js';

// Admin client — service_role key, bypasses RLS. Server-only: the
// 'server-only' import above makes the build FAIL if a Client Component ever
// imports this file, so the key can't leak into a browser bundle.
export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
  }
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
