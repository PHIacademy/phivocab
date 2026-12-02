'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabaseBrowser } from '../../lib/supabaseBrowser';
import SignOutButton from '../SignOutButton';

export default function DashboardPage() {
  const supabase = useRef(supabaseBrowser()).current;
  const [me, setMe] = useState(null);
  const [cohorts, setCohorts] = useState(null);
  const [units, setUnits] = useState([]);
  const [activeCohort, setActiveCohort] = useState(null);
  const [students, setStudents] = useState([]);
  const [summary, setSummary] = useState({}); // userId -> { attempted, mastered }
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [detailRows, setDetailRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      // Wait for the session to load from storage before any RLS-protected
      // query — otherwise the first request can go out as anon and come back empty.
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || !active) return;

      const [profileRes, cohortRes, unitRes] = await Promise.all([
        supabase.from('profiles').select('full_name').eq('id', session.user.id).maybeSingle(),
        supabase.from('cohorts').select('*').order('name', { ascending: true }),
        supabase.from('units').select('id,title,cohort_id,words,blanks'),
      ]);
      if (!active) return;
      if (cohortRes.error) setError('Could not load cohorts: ' + cohortRes.error.message);
      if (unitRes.error) setError('Could not load units: ' + unitRes.error.message);

      setMe({ email: session.user.email, full_name: profileRes.data?.full_name || '' });
      setUnits(unitRes.data || []);
      const rows = cohortRes.data || [];
      setCohorts(rows);
      if (rows.length) setActiveCohort(rows[0]);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!activeCohort) return;
    let active = true; // ignore the response if the teacher already switched cohort
    setStudents([]);
    setSummary({});
    setSelectedStudent(null);
    (async () => {
      const { data: list, error: studentErr } = await supabase
        .from('profiles').select('*').eq('cohort_id', activeCohort.id).eq('role', 'student').order('full_name', { ascending: true });
      if (!active) return;
      if (studentErr) return setError('Could not load students: ' + studentErr.message);
      setStudents(list || []);
      if (!list || list.length === 0) return;

      // One aggregated row per student (see cohort_mastery in schema.sql),
      // not every progress row — avoids the silent 1,000-row API cap.
      const { data: agg, error: rpcErr } = await supabase.rpc('cohort_mastery', { target_cohort: activeCohort.id });
      if (!active) return;
      if (rpcErr) {
        return setError(
          'Could not load progress summary: ' + rpcErr.message +
          ' (If this says the function does not exist, run supabase/migration-001-security-and-integrity.sql.)'
        );
      }
      const map = {};
      (agg || []).forEach((r) => { map[r.user_id] = { attempted: Number(r.attempted), mastered: Number(r.mastered) }; });
      setSummary(map);
    })();
    return () => { active = false; };
  }, [activeCohort]);

  useEffect(() => {
    if (!selectedStudent) { setDetailRows(null); return; }
    let active = true;
    setDetailRows(null);
    supabase.from('progress').select('*').eq('user_id', selectedStudent.id).then(({ data, error }) => {
      if (!active) return;
      if (error) setError('Could not load progress detail: ' + error.message);
      setDetailRows(data || []);
    });
    return () => { active = false; };
  }, [selectedStudent]);

  // Units this cohort can see = all-cohort units + units assigned to it.
  const visibleUnits = units.filter((u) => !u.cohort_id || u.cohort_id === activeCohort?.id);
  const totalItems = visibleUnits.reduce((n, u) => n + (u.words || []).length + (u.blanks || []).length, 0);

  // mastered ÷ everything the student could master (not just what they've tried).
  function masteryInfo(userId) {
    const s = summary[userId];
    if (!s || s.attempted === 0) return null;
    return { pct: totalItems > 0 ? Math.min(100, Math.round((s.mastered / totalItems) * 100)) : null, ...s };
  }

  if (!cohorts) return <main style={{ padding: 32, color: 'var(--muted)' }}>Loading…</main>;

  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: '32px 16px 60px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 style={{ fontSize: 26, margin: '0 0 4px' }}>Teacher Dashboard</h1>
          <p style={{ color: 'var(--muted)', fontSize: 14, margin: '0 0 2px' }}>Roster and mastery progress by cohort.</p>
          {me && (
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>
              Signed in as <strong>{me.full_name}</strong> &lt;{me.email}&gt;
            </p>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Link href="/dashboard/units" style={{ ...linkBtn }}>Manage units →</Link>
          <SignOutButton />
        </div>
      </div>

      {error && <p role="alert" style={{ color: 'var(--bad)', fontSize: 13 }}>{error}</p>}

      {cohorts.length === 0 ? (
        <p style={{ color: 'var(--muted)' }}>No cohorts yet. Create one in Supabase or ask your admin.</p>
      ) : (
        <>
          <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.4, margin: '0 0 8px' }}>
            Your cohorts ({cohorts.length})
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
            {cohorts.map((c) => (
              <button
                key={c.id}
                onClick={() => setActiveCohort(c)}
                aria-pressed={activeCohort?.id === c.id}
                style={{
                  padding: '8px 14px', borderRadius: 999, fontSize: 13.5, fontWeight: 600,
                  border: '1px solid ' + (activeCohort?.id === c.id ? 'var(--accent)' : 'var(--line)'),
                  background: activeCohort?.id === c.id ? 'var(--accent)' : 'var(--surface)',
                  color: activeCohort?.id === c.id ? '#fff' : 'var(--ink)',
                }}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className={selectedStudent ? 'dashGrid dashGrid--split' : 'dashGrid'}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {students.length === 0 && <p style={{ color: 'var(--muted)', fontSize: 14 }}>No students in this cohort yet.</p>}
              {students.map((s) => {
                const info = masteryInfo(s.id);
                return (
                  <button
                    key={s.id}
                    onClick={() => setSelectedStudent(s)}
                    style={{
                      textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8,
                      background: 'var(--surface)', border: '1px solid ' + (selectedStudent?.id === s.id ? 'var(--accent)' : 'var(--line)'),
                      borderRadius: 10, padding: '12px 16px', color: 'var(--ink)',
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: 14.5 }}>{s.full_name}</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, color: info && info.pct === 100 ? 'var(--good)' : 'var(--muted)', textAlign: 'right' }}>
                      {!info ? 'no activity' : info.pct === null ? `${info.mastered} mastered` : `${info.pct}% mastered (${info.mastered}/${totalItems})`}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedStudent && (
              <StudentDetail student={selectedStudent} rows={detailRows} units={units} />
            )}
          </div>
          <style jsx>{`
            .dashGrid { display: grid; grid-template-columns: 1fr; gap: 20px; }
            @media (min-width: 760px) {
              .dashGrid--split { grid-template-columns: 1fr 1.3fr; }
            }
          `}</style>
        </>
      )}
    </main>
  );
}

const linkBtn = {
  display: 'inline-block', padding: '9px 14px', borderRadius: 9, fontSize: 13.5, fontWeight: 600,
  border: '1px solid var(--accent)', background: 'var(--accent)', color: '#fff', textDecoration: 'none',
};

// Blank items are keyed by the whole sentence; show the answer word instead.
function itemLabel(unit, row) {
  if (row.drill_type === 'blank') {
    const b = (unit?.blanks || []).find((x) => x.sentence === row.item_key);
    return b ? b.answer : row.item_key;
  }
  return row.item_key;
}

function StudentDetail({ student, rows, units }) {
  const unitsById = Object.fromEntries(units.map((u) => [u.id, u]));
  const byUnit = {};
  (rows || []).forEach((r) => {
    byUnit[r.unit_id] = byUnit[r.unit_id] || { recall: [], blank: [] };
    byUnit[r.unit_id][r.drill_type].push(r);
  });

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, padding: 18 }}>
      <h3 style={{ margin: '0 0 12px', fontSize: 17 }}>{student.full_name}</h3>
      {rows === null && <p style={{ color: 'var(--muted)', fontSize: 14 }}>Loading…</p>}
      {rows !== null && Object.keys(byUnit).length === 0 && <p style={{ color: 'var(--muted)', fontSize: 14 }}>No attempts recorded yet.</p>}
      {Object.entries(byUnit).map(([unitId, drills]) => {
        const unit = unitsById[unitId];
        return (
          <div key={unitId} style={{ marginBottom: 16 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{unit?.title || unitId}</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--muted)', marginBottom: 6 }}>{unitId}</div>
            <DrillSummary label="Recall" unit={unit} items={drills.recall} total={(unit?.words || []).length} />
            <DrillSummary label="Fill-in-blank" unit={unit} items={drills.blank} total={(unit?.blanks || []).length} />
          </div>
        );
      })}
    </div>
  );
}

function DrillSummary({ label, unit, items, total }) {
  if (items.length === 0) return null;
  const mastered = items.filter((i) => i.mastered_at).length;
  const notMastered = items.filter((i) => !i.mastered_at);
  return (
    <div style={{ fontSize: 13, marginBottom: 8 }}>
      <strong>{label}:</strong> {mastered}/{total || items.length} mastered
      {notMastered.length > 0 && (
        <div style={{ color: 'var(--muted)', fontSize: 12.5, marginTop: 3 }}>
          Still working on: {notMastered.map((i) => itemLabel(unit, i)).join(', ')}
        </div>
      )}
    </div>
  );
}
