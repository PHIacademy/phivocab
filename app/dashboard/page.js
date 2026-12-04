'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabaseBrowser } from '../../lib/supabaseBrowser';
import {
  BLANK_MASTERY_STREAK,
  RECALL_MASTERY_STREAK,
  trailingStreak,
} from '../../lib/drillConstants';
import SignOutButton from '../SignOutButton';
import { StreakStrip } from '../StreakStrip';

async function fetchAllProgressForUsers(supabase, userIds) {
  if (!userIds.length) return [];
  const PAGE = 1000;
  let all = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from('progress')
      .select('*')
      .in('user_id', userIds)
      .range(from, from + PAGE - 1);
    if (error || !data || data.length === 0) break;
    all = all.concat(data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return all;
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
    setStudents([]);
    setProgressByUser({});
    setSelectedStudent(null);

    (async () => {
      try {
        const { data } = await supabase
          .from('profiles')
          .select('*')
          .eq('cohort_id', activeCohort.id)
          .eq('role', 'student');

        if (!active) return;
        const list = data || [];
        setStudents(list);

        if (list.length === 0) {
          return;
        }

        const ids = list.map((s) => s.id);
        const rows = await fetchAllProgressForUsers(supabase, ids);
        if (!active) return;

        const grouped = {};
        rows.forEach((r) => {
          grouped[r.user_id] = grouped[r.user_id] || [];
          grouped[r.user_id].push(r);
        });
        setProgressByUser(grouped);
      } finally {
        if (active) setLoadingRoster(false);
      }
    })();
    return () => { active = false; };
  }, [activeCohort, supabase]);

  const visibleUnits = activeCohort
    ? units.filter((u) => !u.cohort_id || u.cohort_id === activeCohort.id)
    : units;

  const totalVisibleItems = visibleUnits.reduce(
    (sum, u) => sum + (u.words || []).length + (u.blanks || []).length,
    0
  );

  function masteryPct(userId) {
    const rows = progressByUser[userId] || [];
    if (rows.length === 0) return null;
    if (totalVisibleItems === 0) return 0;
    const visibleIds = new Set(visibleUnits.map((u) => u.id));
    const mastered = rows.filter((r) => visibleIds.has(r.unit_id) && r.mastered_at).length;
    return Math.min(100, Math.round((mastered / totalVisibleItems) * 100));
  }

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

          <div className={selectedStudent ? 'dashGrid dashGrid--split' : 'dashGrid'}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {loadingRoster ? (
                <p style={{ color: 'var(--muted)', fontSize: 14 }}>Loading roster…</p>
              ) : students.length === 0 ? (
                <p style={{ color: 'var(--muted)', fontSize: 14 }}>No students in this cohort yet.</p>
              ) : null}
              {students.map((s) => {
                const pct = masteryPct(s.id);
                const selected = selectedStudent?.id === s.id;
                return (
                  <button
                    key={s.id}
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
                        color: pct === null ? 'var(--muted)' : pct === 100 ? 'var(--gt)' : 'var(--muted)',
                      }}
                    >
                      {pct === null ? 'no activity' : `${pct}% mastered`}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedStudent && (
              <StudentDetail
                student={selectedStudent}
                rows={progressByUser[selectedStudent.id] || []}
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

function StudentDetail({ student, rows, units }) {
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
      {rows.length === 0 && (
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
          const row = recallMap.get(w.word);
          const streak = Math.min(RECALL_MASTERY_STREAK, trailingStreak(row?.history));
          recallCounts[streak] += 1;
          if (row && !row.mastered_at) workingOn.push(w.word);
        });

        const blankCounts = Array.from({ length: BLANK_MASTERY_STREAK + 1 }, () => 0);
        blanks.forEach((b) => {
          const row = blankMap.get(b.sentence);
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
    </div>
  );
}
