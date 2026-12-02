'use client';
import { supabaseBrowser } from '../lib/supabaseBrowser';

export default function SignOutButton() {
  async function signOut() {
    const supabase = supabaseBrowser();
    await supabase.auth.signOut();
    // Hard navigation so middleware/server components drop the old session.
    window.location.assign('/login');
  }

  return (
    <button
      onClick={signOut}
      style={{
        fontSize: 13, fontWeight: 600, borderRadius: 8, border: '1px solid var(--line)',
        background: 'var(--surface)', color: 'var(--muted)', padding: '7px 12px',
      }}
    >
      Sign out
    </button>
  );
}
