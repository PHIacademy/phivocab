'use client';
import { useEffect, useState } from 'react';
import { supabaseBrowser } from '../../lib/supabaseBrowser';
import { blankItemKey, wordItemKey } from '../../lib/drillConstants';
import SignOutButton from '../SignOutButton';
import { UnitDrill } from '../UnitDrill';

function fmtDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function DrillPage() {
  const supabase = supabaseBrowser();
  const [userId, setUserId] = useState(null);
  const [fullName, setFullName] = useState('');
  const [units, setUnits] = useState(null);
  const [openState, setOpenState] = useState(null); // { unit, initialTab }
  const [allProgress, setAllProgress] = useState([]);
  const [saveError, setSaveError] = useState('');
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      const [{ data: authData }, { data: unitRows }] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from('units').select('*').order('order', { ascending: true }),
      ]);
      if (!active) return;

      setUnits(unitRows || []);
      const uid = authData.user?.id || null;
      setUserId(uid);
      if (!uid) return;

      const [{ data: profile }, { data: rows }] = await Promise.all([
        supabase.from('profiles').select('full_name').eq('id', uid).single(),
        supabase.from('progress').select('*').eq('user_id', uid),
      ]);
      if (!active) return;

      setFullName(profile?.full_name || '');
      setAllProgress(rows || []);
    })();
    return () => { active = false; };
  }, [supabase]);

  function progressForUnit(unitId) {
    return allProgress.filter((r) => r.unit_id === unitId);
  }

  function findProgressRow(unitId, drillType, itemKey) {
    return allProgress.find(
      (r) => r.unit_id === unitId && r.drill_type === drillType && r.item_key === itemKey
    );
  }

  function histFor(drillType, itemKey) {
    if (!openState?.unit) return [];
    const row = findProgressRow(openState.unit.id, drillType, itemKey);
    return row ? row.history : [];
  }

  function lastAttemptAt(drillType, itemKey) {
    if (!openState?.unit) return 0;
    const row = findProgressRow(openState.unit.id, drillType, itemKey);
    if (!row?.updated_at) return 0;
    return new Date(row.updated_at).getTime() - serverClockOffsetMs;
  }

  async function recordAttempt(drillType, itemKey, answer) {
    if (!openState?.unit || !userId) return null;
    setSaveError('');
    const unitId = openState.unit.id;

    let res;
    let payload;
    try {
      res = await fetch('/api/attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unitId, drillType, itemKey, answer }),
      });
      payload = await res.json().catch(() => ({}));
    } catch (err) {
      setSaveError(`Could not save your answer: ${err?.message || 'Network error'}`);
      return null;
    }

    if (res.status === 429) {
      if (payload?.updatedAt) {
        setAllProgress((rows) =>
          rows.map((r) =>
            r.unit_id === unitId && r.drill_type === drillType && r.item_key === itemKey
              ? { ...r, updated_at: payload.updatedAt }
              : r
          )
        );
      }
      return { cooldown: true, retryAfterMs: payload?.retryAfterMs || 20000 };
    }

    if (!res.ok) {
      setSaveError(`Could not save your answer: ${payload?.error || `HTTP ${res.status}`}`);
      return null;
    }

    if (payload.server_now) {
      const serverMs = new Date(payload.server_now).getTime();
      if (!Number.isNaN(serverMs)) {
        setServerClockOffsetMs(serverMs - Date.now());
      }
    }

    setAllProgress((rows) => {
      const others = rows.filter(
        (r) => !(r.unit_id === unitId && r.drill_type === drillType && r.item_key === itemKey)
      );
      return [
        ...others,
        {
          unit_id: unitId,
          drill_type: drillType,
          item_key: itemKey,
          history: payload.history,
          mastered_at: payload.mastered_at,
          updated_at: payload.updated_at,
        },
      ];
    });

    return {
      ok: Boolean(payload.ok),
      history: payload.history,
      masteredAt: payload.mastered_at,
      updatedAt: payload.updated_at,
    };
  }

  if (!units) return <Centered>Loading…</Centered>;

  if (openState?.unit) {
    return (
      <UnitDrill
        unit={openState.unit}
        initialTab={openState.initialTab}
        onBack={() => { setOpenState(null); setSaveError(''); }}
        histFor={histFor}
        recordAttempt={recordAttempt}
        lastAttemptAt={lastAttemptAt}
        saveError={saveError}
      />
    );
  }

  // Pick unit for the Continue card: most recently attempted unit, or first unit.
  let continueUnit = units[0] || null;
  let latestTime = 0;
  for (const u of units) {
    for (const r of progressForUnit(u.id)) {
      const t = r.updated_at ? new Date(r.updated_at).getTime() : 0;
      if (t > latestTime) {
        latestTime = t;
        continueUnit = u;
      }
    }
  }

  let continueTab = 'cards';
  let continueSubtitle = 'Start with flashcards';
  let continueDrillLabel = 'Flashcards';
  if (continueUnit) {
    const rows = progressForUnit(continueUnit.id);
    const words = continueUnit.words || [];
    const blanks = continueUnit.blanks || [];
    const wordKeySet = new Set(words.map(wordItemKey));
    const blankKeySet = new Set(blanks.map(blankItemKey));
    const masteredWords = rows.filter(
      (r) => r.drill_type === 'recall' && r.mastered_at && wordKeySet.has(r.item_key)
    ).length;
    const masteredBlanks = rows.filter(
      (r) => r.drill_type === 'blank' && r.mastered_at && blankKeySet.has(r.item_key)
    ).length;
    const leftWords = Math.max(0, words.length - masteredWords);
    const leftBlanks = Math.max(0, blanks.length - masteredBlanks);

    if (leftBlanks > 0 && rows.some((r) => r.drill_type === 'blank')) {
      continueTab = 'blank';
      continueDrillLabel = 'Fill in the blank';
      continueSubtitle = `${leftBlanks} sentences left to master`;
    } else if (leftWords > 0) {
      continueTab = 'recall';
      continueDrillLabel = 'Chinese → English';
      continueSubtitle = `${leftWords} words left to master`;
    } else if (leftBlanks > 0) {
      continueTab = 'blank';
      continueDrillLabel = 'Fill in the blank';
      continueSubtitle = `${leftBlanks} sentences left to master`;
    } else {
      continueTab = 'cards';
      continueDrillLabel = 'Review';
      continueSubtitle = 'All words and sentences mastered';
    }
  }

  return (
    <main style={{ maxWidth: 560, margin: '0 auto', padding: '24px 16px 48px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, color: 'var(--muted)' }}>
        <span>Hi, {fullName || 'Student'}</span>
        <SignOutButton />
      </div>

      {continueUnit && (
        <div
          style={{
            background: 'var(--accent)',
            color: 'var(--onaccent)',
            borderRadius: 6,
            padding: 16,
          }}
        >
          <div style={{ fontSize: 11, letterSpacing: '0.08em', opacity: 0.85, fontWeight: 500 }}>
            CONTINUE
          </div>
          <div style={{ fontSize: 18, fontWeight: 500, margin: '4px 0 2px' }}>
            {continueUnit.title} · {continueDrillLabel}
          </div>
          <div style={{ fontSize: 12.5, opacity: 0.85, marginBottom: 12 }}>
            {continueSubtitle}
          </div>
          <button
            type="button"
            onClick={() => setOpenState({ unit: continueUnit, initialTab: continueTab })}
            style={{
              width: '100%',
              background: 'var(--onaccent)',
              color: 'var(--accent)',
              border: 'none',
              borderRadius: 4,
              padding: 9,
              fontSize: 14,
              fontWeight: 500,
            }}
          >
            Resume
          </button>
        </div>
      )}

      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>All units</div>

      {units.length === 0 && (
        <p style={{ color: 'var(--muted)', fontSize: 14 }}>No units yet — ask your teacher to add one.</p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {units.map((u) => {
          const rows = progressForUnit(u.id);
          const words = u.words || [];
          const blanks = u.blanks || [];
          const wordCount = words.length;
          const blankCount = blanks.length;
          const wordKeySet = new Set(words.map(wordItemKey));
          const blankKeySet = new Set(blanks.map(blankItemKey));
          const masteredWords = rows.filter(
            (r) => r.drill_type === 'recall' && r.mastered_at && wordKeySet.has(r.item_key)
          ).length;
          const masteredBlanks = rows.filter(
            (r) => r.drill_type === 'blank' && r.mastered_at && blankKeySet.has(r.item_key)
          ).length;
          const wordPct = wordCount > 0 ? Math.round((masteredWords / wordCount) * 100) : 0;
          const blankPct = blankCount > 0 ? Math.round((masteredBlanks / blankCount) * 100) : 0;

          const lastTrial = rows.reduce((latest, r) => {
            if (!r.updated_at) return latest;
            const ms = new Date(r.updated_at).getTime();
            if (!latest) return r.updated_at;
            return ms > new Date(latest).getTime() ? r.updated_at : latest;
          }, null);

          return (
            <button
              key={u.id}
              type="button"
              onClick={() => setOpenState({ unit: u, initialTab: 'cards' })}
              className="pv-card"
              style={{
                textAlign: 'left',
                padding: '12px 14px',
                color: 'var(--ink)',
                width: '100%',
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 500 }}>{u.title}</div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                {lastTrial ? `Last trial: ${fmtDate(lastTrial)}` : 'Not attempted yet'}
              </div>

              <div style={{ marginTop: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)', marginBottom: 3 }}>
                  <span>Words</span>
                  <span>{masteredWords} / {wordCount}</span>
                </div>
                <div style={{ height: 4, background: 'var(--line)' }}>
                  <div style={{ width: `${wordPct}%`, height: 4, background: 'var(--accent)' }} />
                </div>
              </div>

              <div style={{ marginTop: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)', marginBottom: 3 }}>
                  <span>Blanks</span>
                  <span>{masteredBlanks} / {blankCount}</span>
                </div>
                <div style={{ height: 4, background: 'var(--line)' }}>
                  <div style={{ width: `${blankPct}%`, height: 4, background: 'var(--accent)' }} />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {units.length > 0 && (
        <div style={{ fontSize: 11.5, color: 'var(--muted)', textAlign: 'center', marginTop: 8 }}>
          Tap a unit to open its drills
        </div>
      )}
    </main>
  );
}

function Centered({ children }) {
  return (
    <main style={{ maxWidth: 560, margin: '60px auto', padding: '0 16px', textAlign: 'center', color: 'var(--muted)' }}>
      {children}
    </main>
  );
}
