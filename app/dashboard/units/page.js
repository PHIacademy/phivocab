'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabaseBrowser } from '../../../lib/supabaseBrowser';

export default function UnitsListPage() {
  const supabase = useRef(supabaseBrowser()).current;
  const [units, setUnits] = useState(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    supabase.from('units').select('*').order('order', { ascending: true }).then(({ data, error }) => {
      if (error) setError('Could not load units: ' + error.message);
      setUnits(data || []);
    });
  }, []);

  async function remove(u) {
    const ok = confirm(
      `Delete "${u.title}" (${u.id})?\n\nThis also permanently erases every student's progress on this unit. It cannot be undone.`
    );
    if (!ok) return;
    setError('');
    setDeleting(u.id);
    // .select() returns the deleted rows, so we can tell "RLS blocked it
    // (0 rows)" apart from a real delete — the old code reported success either way.
    const { data, error } = await supabase.from('units').delete().eq('id', u.id).select('id');
    setDeleting(null);
    if (error) return setError('Delete failed: ' + error.message);
    if (!data || data.length === 0) {
      return setError(`"${u.title}" was not deleted — you don't have permission to delete this unit.`);
    }
    setUnits((list) => list.filter((x) => x.id !== u.id));
  }

  if (!units) return <main style={{ padding: 32, color: 'var(--muted)' }}>Loading…</main>;

  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '32px 16px 60px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <Link href="/dashboard" style={{ fontSize: 13, color: 'var(--accent)' }}>← Dashboard</Link>
          <h1 style={{ fontSize: 24, margin: '6px 0 0' }}>Units</h1>
        </div>
        <Link
          href="/dashboard/units/new"
          style={{ padding: '9px 14px', borderRadius: 9, fontSize: 13.5, fontWeight: 600, border: '1px solid var(--accent)', background: 'var(--accent)', color: '#fff', textDecoration: 'none' }}
        >
          + New unit
        </Link>
      </div>

      {error && <p role="alert" style={{ color: 'var(--bad)', fontSize: 13 }}>{error}</p>}
      {units.length === 0 && !error && <p style={{ color: 'var(--muted)' }}>No units yet — create the first one.</p>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {units.map((u) => (
          <div key={u.id} style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 15.5 }}>{u.title}</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--muted)' }}>
                {u.id} · {(u.words || []).length} words · {(u.blanks || []).length} blanks
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Link href={`/dashboard/units/preview?id=${encodeURIComponent(u.id)}`} style={{ fontSize: 13, color: 'var(--accent)' }}>Preview</Link>
              <Link href={`/dashboard/units/new?edit=${encodeURIComponent(u.id)}`} style={{ fontSize: 13, color: 'var(--accent)' }}>Edit</Link>
              <button onClick={() => remove(u)} disabled={deleting === u.id} style={{ fontSize: 13, color: 'var(--bad)', background: 'none', border: 'none' }}>
                {deleting === u.id ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
