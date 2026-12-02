'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabaseBrowser } from '../../../lib/supabaseBrowser';

export default function UnitsListPage() {
  const supabase = supabaseBrowser();
  const [units, setUnits] = useState(null);
  const [cohortsById, setCohortsById] = useState({});
  const [deletingId, setDeletingId] = useState(null);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from('units').select('*').order('order', { ascending: true }),
      supabase.from('cohorts').select('id, name'),
    ]).then(([unitRes, cohortRes]) => {
      if (!active) return;
      setUnits(unitRes.data || []);
      const map = {};
      (cohortRes.data || []).forEach((c) => { map[c.id] = c.name; });
      setCohortsById(map);
    });
    return () => { active = false; };
  }, [supabase]);

  async function remove(unit) {
    const ok = window.confirm(
      `Delete "${unit.title}"? Every student's progress for this unit will be permanently erased. This cannot be undone.`
    );
    if (!ok) return;

    setDeleteError('');
    setDeletingId(unit.id);

    const { data, error } = await supabase
      .from('units')
      .delete()
      .eq('id', unit.id)
      .select('id');

    setDeletingId(null);

    if (error) {
      setDeleteError(`Delete failed: ${error.message}`);
      return;
    }
    if (!data || data.length === 0) {
      setDeleteError('Delete failed: you do not have permission to delete this unit.');
      return;
    }

    setUnits((u) => u.filter((x) => x.id !== unit.id));
  }

  if (!units) return <main style={{ padding: 32, color: 'var(--muted)' }}>Loading…</main>;

  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '28px 16px 60px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <Link
            href="/dashboard"
            style={{ fontSize: 13, color: 'var(--accent)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, marginBottom: 4 }}
          >
            <i className="ti ti-arrow-left" aria-hidden="true" />
            Dashboard
          </Link>
          <h1 style={{ fontSize: 22, fontWeight: 500, margin: 0 }}>Units</h1>
        </div>
        <Link href="/dashboard/units/new" className="pv-btn pv-btn-primary pv-btn-sm">
          New unit
        </Link>
      </div>

      {deleteError && (
        <div className="pv-banner" role="alert" style={{ marginBottom: 12 }}>
          {deleteError}
        </div>
      )}

      {units.length === 0 && (
        <p style={{ color: 'var(--muted)', fontSize: 14 }}>No units yet — create the first one.</p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {units.map((u) => {
          const isDeleting = deletingId === u.id;
          const cohortLabel = u.cohort_id ? (cohortsById[u.cohort_id] || 'Cohort') : 'All cohorts';
          return (
            <div
              key={u.id}
              className="pv-card"
              style={{
                padding: '12px 14px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
                opacity: isDeleting ? 0.6 : 1,
              }}
            >
              <div>
                <div style={{ fontWeight: 500, fontSize: 14.5 }}>{u.title}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                  {u.id} · {(u.words || []).length} words · {(u.blanks || []).length} blanks · {cohortLabel}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <Link href={`/dashboard/units/preview?id=${u.id}`} className="pv-btn pv-btn-sm">
                  Preview
                </Link>
                <Link href={`/dashboard/units/new?edit=${u.id}`} className="pv-btn pv-btn-sm">
                  Edit
                </Link>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => remove(u)}
                  aria-label={`Delete ${u.title}`}
                  className="pv-btn pv-btn-sm pv-btn-danger"
                >
                  {isDeleting ? 'Deleting…' : <i className="ti ti-trash" aria-hidden="true" />}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
}
