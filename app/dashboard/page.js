'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabaseBrowser } from '../../lib/supabaseBrowser';
import {
  BLANK_MASTERY_STREAK,
  RECALL_MASTERY_STREAK,
  blankItemKey,
  trailingStreak,
  wordItemKey,
} from '../../lib/drillConstants';
import SignOutButton from '../SignOutButton';
import { StreakStrip } from '../StreakStrip';

async function fetchProgressForUser(supabase, userId) {
  if (!userId) return { rows: [], error: null };
  const PAGE = 1000;
  let all = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from('progress')
      .select('*')
      .eq('user_id', userId)
      .range(from, from + PAGE - 1);
    if (error) return { rows: all, error };
    if (!data || data.length === 0) break;
    all = all.concat(data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return { rows: all, error: null };
}

export default function DashboardPage() {
  const router = useRouter();
  const supabase = supabaseBrowser();
  const [me, setMe] = useState(null);
  const [cohorts, setCohorts] = useState(null);
  const [units, setUnits] = useState([]);
  const [activeCohort, setActiveCohort] = useState(null);
  const [students, setStudents] = useState([]);
  const [progressByUser, setProgressByUser] = useState({});
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [rosterError, setRosterError] = useState('');
  const [detailError, setDetailError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !active) return;

      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name, role')
        .eq('id', user.id)
        .single();

      if (!active) return;
      if (profile?.role !== 'teacher') {
        router.replace('/drill');
        return;
      }

      const [{ data: cohortRows }, { data: unitRows }] = await Promise.all([
        supabase.from('cohorts').select('*'),
        supabase.from('units').select('*').order('order', { ascending: true }),
      ]);
      if (!active) return;

      setMe({ email: user.email, full_name: profile?.full_name || '' });
      setUnits(unitRows || []);
      setCohorts(cohortRows || []);
      if (cohortRows && cohortRows.length) setActiveCohort(cohortRows[0]);
    })();
    return () => { active = false; };
  }, [supabase, router]);

  useEffect(() => {
    if (!activeCohort) return;
    let active = true;
    setLoadingRoster(true);
    setRosterError('');
    setDetailError('');
    setStudents([]);
    setProgressByUser({});
    setSelectedStudent(null);

    (async () => {
      try {
        const { data, error } = await supabase
          .from('cohort_progress')
          .select('user_id, full_name, cohort_id, total_items, attempted_count, mastered_count, last_activity_at, mastery_pct')
          .eq('cohort_id', activeCohort.id)
          .order('full_name', { ascending: true });

        if (!active) return;
        if (error) {
          setRosterError(error.message || 'Could not load cohort progress.');
          return;
        }
        setStudents(data || []);
      } finally {
        if (active) setLoadingRoster(false);
      }
    })();
    return () => { active = false; };
  }, [activeCohort, supabase]);

  useEffect(() => {
    const targetUserId = selectedStudent?.user_id;
    if (!targetUserId || progressByUser[targetUserId]) {
      setLoadingDetail(false);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    setDetailError('');

    fetchProgressForUser(supabase, targetUserId).then(({ rows, error }) => {
      if (!active) return;
      setLoadingDetail(false);
      if (error) {
        setDetailError(error.message || 'Could not load student progress.');
        return;
      }
      setProgressByUser((prev) => ({ ...prev, [targetUserId]: rows }));
    });
    return () => { active = false; };
  }, [selectedStudent, progressByUser, supabase]);

  const visibleUnits = activeCohort
    ? units.filter((u) => !u.cohort_id || u.cohort_id === activeCohort.id)
    : units;

  if (!cohorts) return <main style={{ padding: 32, color: 'var(--muted)' }}>Loading…</main>;

  return (
    <main style={{ maxWidth: 920, margin: '0 auto', padding: '28px 16px 60px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 500, margin: '0 0 2px' }}>Teacher Dashboard</h1>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>
            Roster and mastery by cohort{me?.full_name ? ` · ${me.full_name}` : ''}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Link href="/dashboard/units" className="pv-btn pv-btn-primary pv-btn-sm">
            Manage units →
          </Link>
          <SignOutButton />
        </div>
      </div>

      {cohorts.length === 0 ? (
        <p style={{ color: 'var(--muted)', fontSize: 14 }}>No cohorts yet. Create one in Supabase or via provisioning.</p>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
            {cohorts.map((c) => {
              const on = activeCohort?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCohort(c)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 4,
                    fontSize: 13,
                    fontWeight: 500,
                    border: '1px solid ' + (on ? 'var(--accent)' : 'var(--line)'),
                    background: on ? 'var(--accent)' : 'var(--surface)',
                    color: on ? 'var(--onaccent)' : 'var(--ink)',
                  }}
                >
                  {c.name}
                </button>
              );
            })}
          </div>

          {rosterError && (
            <div className="pv-banner" role="alert" style={{ marginBottom: 12 }}>
              {rosterError}
            </div>
          )}

          <div className={selectedStudent ? 'dashGrid dashGrid--split' : 'dashGrid'}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {loadingRoster ? (
                <p style={{ color: 'var(--muted)', fontSize: 14 }}>Loading roster…</p>
              ) : !rosterError && students.length === 0 ? (
                <p style={{ color: 'var(--muted)', fontSize: 14 }}>No students in this cohort yet.</p>
              ) : null}
              {students.map((s) => {
                const pct = s.mastery_pct;
                const selected = selectedStudent?.user_id === s.user_id;
                return (
                  <button
                    key={s.user_id}
                    type="button"
                    onClick={() => setSelectedStudent(s)}
                    className="pv-card"
                    style={{
                      textAlign: 'left',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderColor: selected ? 'var(--accent)' : 'var(--line)',
                      color: 'var(--ink)',
                    }}
                  >
                    <span style={{ fontWeight: 500, fontSize: 13.5 }}>{s.full_name}</span>
                    <span
                      style={{
                        fontSize: 12,
                        color: pct === null || pct === undefined ? 'var(--muted)' : pct === 100 ? 'var(--gt)' : 'var(--muted)',
                      }}
                    >
                      {pct === null || pct === undefined ? 'no activity' : `${pct}% mastered`}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedStudent && (
              <StudentDetail
                student={selectedStudent}
                rows={progressByUser[selectedStudent.user_id] || []}
                loading={loadingDetail && !progressByUser[selectedStudent.user_id]}
                error={detailError}
                units={visibleUnits}
              />
            )}
          </div>
          <style jsx>{`
            .dashGrid { display: grid; grid-template-columns: 1fr; gap: 14px; align-items: start; }
            @media (min-width: 760px) {
              .dashGrid--split { grid-template-columns: 1fr 1.3fr; }
            }
          `}</style>
        </>
      )}
    </main>
  );
}

function StudentDetail({ student, rows, loading, error, units }) {
  const unitMap = new Map(units.map((u) => [u.id, u]));
  const rowsByUnit = {};
  rows.forEach((r) => {
    rowsByUnit[r.unit_id] = rowsByUnit[r.unit_id] || [];
    rowsByUnit[r.unit_id].push(r);
  });

  const unitsToShow = units.length > 0 ? units : Object.keys(rowsByUnit).map((id) => ({ id, title: id, words: [], blanks: [] }));

  return (
    <div className="pv-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 500 }}>{student.full_name}</h2>
      {error && (
        <div className="pv-banner" role="alert">{error}</div>
      )}
      {loading ? (
        <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: 0 }}>Loading student progress…</p>
      ) : (
        <>
          {!error && rows.length === 0 && (
            <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: 0 }}>No attempts recorded yet.</p>
          )}
          {unitsToShow.map((unit) => {
            const unitRows = rowsByUnit[unit.id] || [];
            if (rows.length > 0 && unitRows.length === 0 && !unitMap.has(unit.id)) return null;

            const words = unit.words || [];
            const blanks = unit.blanks || [];
            const recallMap = new Map(unitRows.filter((r) => r.drill_type === 'recall').map((r) => [r.item_key, r]));
            const blankMap = new Map(unitRows.filter((r) => r.drill_type === 'blank').map((r) => [r.item_key, r]));

            const recallCounts = Array.from({ length: RECALL_MASTERY_STREAK + 1 }, () => 0);
            const workingOn = [];

            words.forEach((w) => {
              const row = recallMap.get(wordItemKey(w)) || recallMap.get(w.word);
              const streak = Math.min(RECALL_MASTERY_STREAK, trailingStreak(row?.history));
              recallCounts[streak] += 1;
              if (row && !row.mastered_at) workingOn.push(w.word);
            });

            const blankCounts = Array.from({ length: BLANK_MASTERY_STREAK + 1 }, () => 0);
            blanks.forEach((b) => {
              const row = blankMap.get(blankItemKey(b)) || blankMap.get(b.sentence);
              const streak = Math.min(BLANK_MASTERY_STREAK, trailingStreak(row?.history));
              blankCounts[streak] += 1;
              if (row && !row.mastered_at) workingOn.push(b.answer);
            });

            return (
              <div key={unit.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 4 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 500 }}>{unit.title}</div>
            {words.length > 0 && (
              <StreakStrip
                counts={recallCounts}
                maxStreak={RECALL_MASTERY_STREAK}
                title="Recall · correct in a row"
                unitLabel="words"
              />
            )}
            {blanks.length > 0 && (
              <StreakStrip
                counts={blankCounts}
                maxStreak={BLANK_MASTERY_STREAK}
                title="Blank · correct in a row"
                unitLabel="sentences"
              />
            )}
            {workingOn.length > 0 && (
              <>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Still working on</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {workingOn.map((label, idx) => (
                    <span key={`${label}-${idx}`} className="pv-tag">{label}</span>
                  ))}
                </div>
              </>
            )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
