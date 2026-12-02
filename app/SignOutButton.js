'use client';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '../lib/supabaseBrowser';

export default function SignOutButton() {
  const router = useRouter();

  async function signOut() {
    const supabase = supabaseBrowser();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={signOut}
      style={{
        fontSize: 12.5,
        fontWeight: 500,
        borderRadius: 4,
        border: '1px solid var(--line)',
        background: 'var(--surface)',
        color: 'var(--muted)',
        padding: '6px 10px',
      }}
    >
      Sign out
    </button>
  );
}
