'use client';
import { useEffect, useRef, useState } from 'react';
import { supabaseBrowser } from '../../lib/supabaseBrowser';
import { isMastered, nextHistory, requiredStreak } from '../../lib/mastery';
import SignOutButton from '../SignOutButton';
import { UnitDrill } from '../UnitDrill';

function fmtDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function DrillPage() {
  const supabase = useRef(supabaseBrowser()).current;
  const [userId, setUserId] = useState(null);
  const [fullName, setFullName] = useState('');
  const [units, setUnits] = useState(null);
  const [unit, setUnit] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [progressLoaded, setProgressLoaded] = useState(false);
  // All progress rows for this student, across every unit — used both to
  // render per-unit stats on the unit list and as the source for the open
  // unit's drills, so we only ever fetch progress once per page load.
  const [allProgress, setAllProgress] = useState([]);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      const uid = data.user?.id || null;
      setUserId(uid);
      if (!uid) return;
      const [{ data: profile }, { data: rows, error }] = await Promise.all([
        supabase.from('profiles').select('full_name').eq('id', uid).maybeSingle(),
        supabase.from('progress').select('*').eq('user_id', uid),
      ]);
      setFullName(profile?.full_name || '');
      if (error) setLoadError('Could not load your progress. Please refresh the page.');
      setAllProgress(rows || []);
      setProgressLoaded(true);
    })();
  }, []);

  useEffect(() => {
    supabase.from('units').select('*').order('order', { ascending: true }).then(({ data, error }) => {
      if (error) setLoadError('Could not load units. Please refresh the page.');
      setUnits(data || []);
    });
  }, []);

  function progressForUnit(unitId) {
    return allProgress.filter((r) => r.unit_id === unitId);
  }

  function findRow(drillType, itemKey) {
    if (!unit) return null;
    return allProgress.find((r) => r.unit_id === unit.id && r.drill_type === drillType && r.item_key === itemKey) || null;
  }

  function histFor(drillType, itemKey) {
    const row = findRow(drillType, itemKey);
    return row ? row.history : [];
  }

  // Backed by the persisted `updated_at` on the progress row, not local
  // state — this is what makes the Chinese → English cooldown survive a
  // page refresh instead of resetting every time the component remounts.
  function lastAttemptAt(drillType, itemKey) {
    const row = findRow(drillType, itemKey);
    return row?.updated_at ? new Date(row.updated_at).getTime() : 0;
  }

  async function recordAttempt(drillType, itemKey, ok) {
    const prevHist = histFor(drillType, itemKey);
    const hist = nextHistory(prevHist, ok, drillType);
    const mastered = isMastered(hist, requiredStreak(drillType));
    const updatedAt = new Date().toISOString();

    const { error } = await supabase.from('progress').upsert(
      {
        user_id: userId,
        unit_id: unit.id,
        drill_type: drillType,
        item_key: itemKey,
        history: hist,
        mastered_at: mastered ? updatedAt : null,
        updated_at: updatedAt,
      },
      { onConflict: 'user_id,unit_id,drill_type,item_key' }
    );

    if (error) {
      // Don't pretend it worked: keep local state as it was and tell the student.
      console.error('progress save failed', error.message);
      setSaveError("Your last answer couldn't be saved. Check your connection and try again.");
      return prevHist;
    }
    setSaveError('');

    setAllProgress((rows) => {
      const others = rows.filter((r) => !(r.unit_id === unit.id && r.drill_type === drillType && r.item_key === itemKey));
      return [...others, { unit_id: unit.id, drill_type: drillType, item_key: itemKey, history: hist, mastered_at: mastered ? updatedAt : null, updated_at: updatedAt }];
    });
    return hist;
  }

  if (!units || !progressLoaded) {
    return <Centered>{loadError || 'Loading…'}</Centered>;
  }
  if (!unit) {
    return <UnitList units={units} fullName={fullName} progressForUnit={progressForUnit} onOpen={setUnit} loadError={loadError} />;
  }

  return (
    <UnitDrill
      unit={unit}
      onBack={() => { setSaveError(''); setUnit(null); }}
      histFor={histFor}
      recordAttempt={recordAttempt}
      lastAttemptAt={lastAttemptAt}
      errorBanner={saveError}
    />
  );
}

function Centered({ children }) {
  return <main style={{ maxWidth: 640, margin: '60px auto', padding: '0 16px', textAlign: 'center', color: 'var(--muted)' }}>{children}</main>;
}

function UnitList({ units, fullName, progressForUnit, onOpen, loadError }) {
  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: '32px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 6 }}>
        <h1 style={{ fontSize: 26, margin: 0 }}>{fullName ? `${fullName}'s Units` : 'Your Units'}</h1>
        <SignOutButton />
      </div>
      <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 20 }}>
        Tap a unit to open its drills.
      </p>
      {loadError && <p role="alert" style={{ color: 'var(--bad)', fontSize: 13 }}>{loadError}</p>}
      {units.length === 0 && !loadError && (
        <p style={{ color: 'var(--muted)' }}>No units yet — ask your teacher to add one.</p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {units.map((u) => {
          const rows = progressForUnit(u.id);
          const wordCount = (u.words || []).length;
          const blankCount = (u.blanks || []).length;
          const masteredWords = rows.filter((r) => r.drill_type === 'recall' && r.mastered_at).length;
          const masteredBlanks = rows.filter((r) => r.drill_type === 'blank' && r.mastered_at).length;
          // Compare as timestamps: the client writes "…Z", Postgres returns "+00:00".
          const lastTrial = rows.reduce((latest, r) => {
            if (!r.updated_at) return latest;
            const t = new Date(r.updated_at).getTime();
            return latest === null || t > latest ? t : latest;
          }, null);

          return (
            <button
              key={u.id}
              onClick={() => onOpen(u)}
              style={{
                textAlign: 'left', background: 'var(--surface)', border: '1px solid var(--line)',
                borderRadius: 12, padding: '16px 18px', cursor: 'pointer', color: 'var(--ink)',
              }}
            >
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: 17 }}>{u.title}</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--muted)', marginTop: 3 }}>
                {wordCount} words ({masteredWords} mastered) · {blankCount} blanks ({masteredBlanks} mastered) · {u.eyebrow}
              </div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                {lastTrial ? `Last trial: ${fmtDate(new Date(lastTrial).toISOString())}` : 'Not attempted yet'}
              </div>
            </button>
          );
        })}
      </div>
    </main>
  );
}
