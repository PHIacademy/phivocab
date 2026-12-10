'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabaseBrowser } from '../../../../lib/supabaseBrowser';
import {
  blankItemKey,
  isRecallCorrect,
  nextHistory,
  normalizeAnswer,
  wordItemKey,
} from '../../../../lib/drillConstants';
import { UnitDrill } from '../../../UnitDrill';

export default function PreviewPage() {
  return (
    <Suspense fallback={<main style={{ padding: 32, color: 'var(--muted)' }}>Loading…</main>}>
      <PreviewUnit />
    </Suspense>
  );
}

function PreviewUnit() {
  const supabase = supabaseBrowser();
  const router = useRouter();
  const params = useSearchParams();
  const unitId = params.get('id');
  const [unit, setUnit] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [localHist, setLocalHist] = useState({});

  useEffect(() => {
    if (!unitId) return;
    let active = true;
    supabase
      .from('units')
      .select('*')
      .eq('id', unitId)
      .single()
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data) {
          setLoadError(error?.message || `Unit "${unitId}" was not found.`);
          return;
        }
        setUnit(data);
      });
    return () => { active = false; };
  }, [unitId, supabase]);

  function histFor(drillType, itemKey) {
    return localHist[`${drillType}:${itemKey}`]?.history || [];
  }

  function lastAttemptAt(drillType, itemKey) {
    return localHist[`${drillType}:${itemKey}`]?.updatedAt || 0;
  }

  async function recordAttempt(drillType, itemKey, answer) {
    if (!unit) return null;
    let ok = false;
    if (drillType === 'recall') {
      const wordObj = (unit.words || []).find((w) => wordItemKey(w) === itemKey);
      if (!wordObj) return null;
      ok = isRecallCorrect(answer, wordObj);
    } else {
      const blankObj = (unit.blanks || []).find((b) => blankItemKey(b) === itemKey);
      if (!blankObj) return null;
      ok = normalizeAnswer(answer) === normalizeAnswer(blankObj.answer);
    }

    const key = `${drillType}:${itemKey}`;
    const prev = localHist[key]?.history || [];
    const hist = nextHistory(prev, ok, drillType);
    const updatedAt = Date.now();
    setLocalHist((h) => ({ ...h, [key]: { history: hist, updatedAt } }));
    return { ok, history: hist, updatedAt };
  }

  if (!unitId) return <main style={{ padding: 32, color: 'var(--muted)' }}>No unit specified.</main>;
  if (loadError) {
    return (
      <main style={{ maxWidth: 560, margin: '32px auto', padding: '0 16px' }}>
        <div className="pv-banner" style={{ marginBottom: 12 }}>{loadError}</div>
        <Link href="/dashboard/units" className="pv-btn pv-btn-sm">← Back to units</Link>
      </main>
    );
  }
  if (!unit) return <main style={{ padding: 32, color: 'var(--muted)' }}>Loading…</main>;

  return (
    <UnitDrill
      unit={unit}
      onBack={() => router.push('/dashboard/units')}
      histFor={histFor}
      recordAttempt={recordAttempt}
      lastAttemptAt={lastAttemptAt}
      readOnlyBanner="Teacher preview — your answers here aren't saved to any student's progress"
    />
  );
}
