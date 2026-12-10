'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabaseBrowser } from '../../../../lib/supabaseBrowser';
import { makeItemId } from '../../../../lib/drillConstants';

function newEmptyWord() {
  return { id: makeItemId(), pos: '', word: '', def: '', zh: '', ex: '', altText: '' };
}
function newEmptyBlank() {
  return { id: makeItemId(), sentence: '', answer: '' };
}

function blankGapCount(sentence) {
  return ((sentence || '').match(/______/g) || []).length;
}

export default function UnitBuilderPage() {
  return (
    <Suspense fallback={<main style={{ padding: 32, color: 'var(--muted)' }}>Loading…</main>}>
      <UnitBuilderForm />
    </Suspense>
  );
}

function UnitBuilderForm() {
  const supabase = supabaseBrowser();
  const router = useRouter();
  const params = useSearchParams();
  const editId = params.get('edit');

  const [tab, setTab] = useState('details'); // 'details' | 'words' | 'blanks' | 'structure'
  const [id, setId] = useState('');
  const [title, setTitle] = useState('');
  const [eyebrow, setEyebrow] = useState('');
  const [summary, setSummary] = useState('');
  const [passage, setPassage] = useState('');
  const [order, setOrder] = useState(1);
  const [zhGloss, setZhGloss] = useState('');
  const [structNote, setStructNote] = useState('');
  const [words, setWords] = useState(() => [newEmptyWord()]);
  const [blanks, setBlanks] = useState(() => [newEmptyBlank()]);
  const [structurePieces, setStructurePieces] = useState(['']);
  const [structureSkeleton, setStructureSkeleton] = useState([
    'Subject',
    'who-clause (describes subject)',
    'main verb',
    'rest of sentence',
  ]);
  const [newSkeletonLabel, setNewSkeletonLabel] = useState('');

  const [openWordIdx, setOpenWordIdx] = useState(0);
  const [openBlankIdx, setOpenBlankIdx] = useState(0);
  const [cohorts, setCohorts] = useState([]);
  const [cohortId, setCohortId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [loaded, setLoaded] = useState(!editId);

  useEffect(() => {
    let active = true;
    supabase.from('cohorts').select('*').then(({ data, error: err }) => {
      if (!active) return;
      if (err) {
        setError(`Could not load cohorts: ${err.message}`);
        return;
      }
      setCohorts(data || []);
    });
    return () => { active = false; };
  }, [supabase]);

  useEffect(() => {
    if (!editId) return;
    let active = true;
    supabase
      .from('units')
      .select('*')
      .eq('id', editId)
      .single()
      .then(({ data, error: err }) => {
        if (!active) return;
        if (err || !data) {
          setLoadError(err?.message || `Unit "${editId}" was not found.`);
          setLoaded(true);
          return;
        }
        setId(data.id);
        setTitle(data.title || '');
        setEyebrow(data.eyebrow || '');
        setSummary(data.summary || '');
        setPassage(data.passage || '');
        setOrder(data.order || 1);
        setZhGloss(data.zh_gloss || '');
        setStructNote(data.struct_note || '');
        setWords(
          data.words?.length
            ? data.words.map((w) => ({
                id: w.id || makeItemId(),
                pos: w.pos || '',
                word: w.word || '',
                def: w.def || '',
                zh: w.zh || '',
                ex: w.ex || '',
                altText: Array.isArray(w.alt) ? w.alt.join(', ') : '',
              }))
            : [newEmptyWord()]
        );
        setBlanks(
          data.blanks?.length
            ? data.blanks.map((b) => ({
                id: b.id || makeItemId(),
                sentence: b.sentence || '',
                answer: b.answer || '',
              }))
            : [newEmptyBlank()]
        );
        setStructurePieces(data.structure_pieces?.length ? data.structure_pieces : ['']);
        setStructureSkeleton(data.structure_skeleton?.length ? data.structure_skeleton : ['']);
        setCohortId(data.cohort_id || '');
        setOpenWordIdx(-1);
        setOpenBlankIdx(-1);
        setDirty(false);
        setLoaded(true);
      });
    return () => { active = false; };
  }, [editId, supabase]);

  useEffect(() => {
    if (!dirty) return;
    function handleBeforeUnload(e) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  function markDirty() {
    if (!dirty) setDirty(true);
    if (error) setError('');
  }

  function updateWord(i, field, value) {
    markDirty();
    setWords((w) => w.map((row, idx) => (idx === i ? { ...row, [field]: value } : row)));
  }

  function updateBlank(i, field, value) {
    markDirty();
    setBlanks((b) => b.map((row, idx) => (idx === i ? { ...row, [field]: value } : row)));
  }

  function updatePiece(i, value) {
    markDirty();
    setStructurePieces((p) => p.map((row, idx) => (idx === i ? value : row)));
  }

  function confirmLeave(dest) {
    if (dirty && !window.confirm('You have unsaved changes. Leave without saving?')) {
      return;
    }
    router.push(dest);
  }

  const blankIssues = blanks
    .map((b, i) => {
      if (!b.sentence.trim() && !b.answer.trim()) return null;
      const gaps = blankGapCount(b.sentence);
      if (gaps !== 1) {
        return {
          index: i,
          gaps,
          message:
            gaps > 1
              ? `Blank sentence ${i + 1} must contain exactly one ______ (it has ${gaps}). Split two-gap sentences into two sentences.`
              : `Blank sentence ${i + 1} is missing ______.`,
        };
      }
      return null;
    })
    .filter(Boolean);

  async function save() {
    setError('');
    const cleanId = id.trim();
    const cleanTitle = title.trim();

    if (!cleanId) {
      setTab('details');
      return setError('Unit ID (slug) is required, e.g. "unit-2".');
    }
    if (!cleanTitle) {
      setTab('details');
      return setError('Title is required.');
    }

    const activeWords = words.filter((w) => w.word.trim());
    const seenWords = new Set();
    for (const w of activeWords) {
      const key = w.word.trim().toLowerCase();
      if (seenWords.has(key)) {
        setTab('words');
        return setError(`Duplicate word "${w.word.trim()}". Each vocabulary word must be unique.`);
      }
      seenWords.add(key);
    }

    const activeBlanks = blanks.filter((b) => b.sentence.trim() || b.answer.trim());
    const seenBlanks = new Set();
    for (let i = 0; i < blanks.length; i++) {
      const b = blanks[i];
      if (!b.sentence.trim() && !b.answer.trim()) continue;
      if (!b.sentence.trim() || !b.answer.trim()) {
        setTab('blanks');
        setOpenBlankIdx(i);
        return setError(`Blank sentence ${i + 1} needs both a sentence and an answer.`);
      }
      const gaps = blankGapCount(b.sentence);
      if (gaps !== 1) {
        setTab('blanks');
        setOpenBlankIdx(i);
        return setError(
          gaps > 1
            ? `Blank sentence ${i + 1} must contain exactly one ______ (it has ${gaps}). Split two-gap sentences into two sentences.`
            : `Blank sentence ${i + 1} must contain ______.`
        );
      }
      const sentKey = b.sentence.trim().toLowerCase();
      if (seenBlanks.has(sentKey)) {
        setTab('blanks');
        setOpenBlankIdx(i);
        return setError(`Duplicate blank sentence at #${i + 1}. Each sentence must be unique.`);
      }
      seenBlanks.add(sentKey);
    }

    setSaving(true);

    const formattedWords = activeWords.map((w) => {
      const alt = (w.altText || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const out = {
        id: w.id || makeItemId(),
        pos: w.pos.trim(),
        word: w.word.trim(),
        def: w.def.trim(),
        zh: w.zh.trim(),
        ex: w.ex.trim(),
      };
      if (alt.length > 0) out.alt = alt;
      return out;
    });

    const formattedBlanks = activeBlanks.map((b) => ({
      id: b.id || makeItemId(),
      sentence: b.sentence.trim(),
      answer: b.answer.trim(),
    }));

    const basePayload = {
      title: cleanTitle,
      eyebrow: eyebrow.trim(),
      summary: summary.trim(),
      passage,
      order: Number(order) || 0,
      zh_gloss: zhGloss.trim(),
      struct_note: structNote.trim(),
      words: formattedWords,
      blanks: formattedBlanks,
      structure_pieces: structurePieces.map((p) => p.trim()).filter(Boolean),
      structure_skeleton: structureSkeleton.map((s) => s.trim()).filter(Boolean),
      cohort_id: cohortId || null,
      updated_at: new Date().toISOString(),
    };

    let result;
    if (editId) {
      result = await supabase.from('units').update(basePayload).eq('id', editId);
    } else {
      const { data: { user } } = await supabase.auth.getUser();
      result = await supabase.from('units').insert({
        id: cleanId,
        ...basePayload,
        created_by: user?.id || null,
      });
    }

    setSaving(false);

    if (result.error) {
      const msg = result.error.message || '';
      if (result.error.code === '23505' || msg.toLowerCase().includes('duplicate')) {
        setTab('details');
        return setError(`Unit ID "${cleanId}" already exists. Choose a different ID.`);
      }
      return setError(msg);
    }

    setDirty(false);
    router.push('/dashboard/units');
  }

  if (!loaded) return <main style={{ padding: 32, color: 'var(--muted)' }}>Loading…</main>;

  if (loadError) {
    return (
      <main style={{ maxWidth: 660, margin: '32px auto', padding: '0 16px' }}>
        <div className="pv-banner" style={{ marginBottom: 14 }}>{loadError}</div>
        <Link href="/dashboard/units" className="pv-btn pv-btn-sm">
          ← Back to units
        </Link>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 680, margin: '0 auto', padding: '24px 16px 80px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div>
          <button
            type="button"
            onClick={() => confirmLeave('/dashboard/units')}
            style={{
              background: 'none', border: 'none', padding: 0, color: 'var(--accent)',
              fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 4, marginBottom: 4,
            }}
          >
            <i className="ti ti-arrow-left" aria-hidden="true" />
            Units
          </button>
          <h1 style={{ fontSize: 22, fontWeight: 500, margin: 0 }}>{editId ? 'Edit unit' : 'New unit'}</h1>
        </div>
        {editId && (
          <button
            type="button"
            onClick={() => confirmLeave(`/dashboard/units/preview?id=${editId}`)}
            className="pv-btn pv-btn-sm"
          >
            Preview
          </button>
        )}
      </div>

      <div className="pv-seg" role="tablist" aria-label="Unit builder sections">
        {[
          { id: 'details', label: 'Details' },
          { id: 'words', label: `Words ${words.filter((w) => w.word.trim()).length}` },
          { id: 'blanks', label: `Blanks ${blanks.filter((b) => b.sentence.trim()).length}` },
          { id: 'structure', label: 'Structure' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'on' : ''}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="pv-banner" role="alert">
          {error}
        </div>
      )}

      {tab === 'details' && (
        <div className="pv-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label className="pv-lbl" htmlFor="unit-id">Unit ID</label>
            <input
              id="unit-id"
              className={`pv-inp-n${editId ? ' pv-inp-dis' : ''}`}
              style={{ width: '100%' }}
              value={id}
              disabled={!!editId}
              onChange={(e) => { markDirty(); setId(e.target.value); }}
              placeholder="unit-2"
            />
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 3 }}>
              {editId ? "Can't change later" : 'Unique slug, e.g. unit-2'}
            </div>
          </div>

          <div>
            <label className="pv-lbl" htmlFor="unit-title">Title</label>
            <input
              id="unit-title"
              className="pv-inp-n"
              style={{ width: '100%' }}
              value={title}
              onChange={(e) => { markDirty(); setTitle(e.target.value); }}
              placeholder="Passage title"
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="pv-lbl" htmlFor="unit-eyebrow">Eyebrow</label>
              <input
                id="unit-eyebrow"
                className="pv-inp-n"
                style={{ width: '100%' }}
                value={eyebrow}
                onChange={(e) => { markDirty(); setEyebrow(e.target.value); }}
                placeholder="Reading 1"
              />
            </div>
            <div>
              <label className="pv-lbl" htmlFor="unit-summary">Summary</label>
              <input
                id="unit-summary"
                className="pv-inp-n"
                style={{ width: '100%' }}
                value={summary}
                onChange={(e) => { markDirty(); setSummary(e.target.value); }}
                placeholder="Short description…"
              />
            </div>
          </div>

          <div>
            <label className="pv-lbl" htmlFor="unit-passage">
              Original passage (students open it from the Passage button)
            </label>
            <textarea
              id="unit-passage"
              className="pv-inp-n"
              style={{ width: '100%', minHeight: 150, resize: 'vertical', lineHeight: 1.6 }}
              value={passage}
              onChange={(e) => { markDirty(); setPassage(e.target.value); }}
              placeholder="Paste the full reading passage here…"
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label className="pv-lbl" htmlFor="unit-order">Order</label>
              <input
                id="unit-order"
                type="number"
                className="pv-inp-n"
                style={{ width: '100%' }}
                value={order}
                onChange={(e) => { markDirty(); setOrder(e.target.value); }}
              />
            </div>
            <div>
              <label className="pv-lbl" htmlFor="unit-cohort">Cohort</label>
              <select
                id="unit-cohort"
                className="pv-inp-n"
                style={{ width: '100%' }}
                value={cohortId}
                onChange={(e) => { markDirty(); setCohortId(e.target.value); }}
              >
                <option value="">All cohorts</option>
                {cohorts.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {tab === 'words' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {words.map((w, i) => {
            const isOpen = openWordIdx === i;
            const missingZh = w.word.trim() && !w.zh.trim();
            if (!isOpen) {
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setOpenWordIdx(i)}
                  className="pv-card"
                  style={{
                    padding: '10px 14px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    width: '100%',
                    textAlign: 'left',
                    color: 'var(--ink)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 500 }}>{w.word || `Word ${i + 1}`}</div>
                    <div style={{ fontSize: 12, color: missingZh ? 'var(--bad)' : 'var(--muted)' }}>
                      {missingZh
                        ? `${w.pos ? `${w.pos} · ` : ''}Chinese meaning missing`
                        : `${w.pos ? `${w.pos} · ` : ''}${w.zh || 'Tap to edit'}`}
                    </div>
                  </div>
                  <i className="ti ti-chevron-down" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                </button>
              );
            }

            return (
              <div
                key={i}
                className="pv-card"
                style={{ borderColor: 'var(--accent)', display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <button
                  type="button"
                  onClick={() => setOpenWordIdx(-1)}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    width: '100%',
                    color: 'var(--ink)',
                  }}
                >
                  <span style={{ fontSize: 14, fontWeight: 500 }}>{w.word || `Word ${i + 1}`}</span>
                  <i className="ti ti-chevron-up" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                </button>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8 }}>
                  <input
                    className="pv-inp-n"
                    placeholder="pos (n./v./adj.)"
                    value={w.pos}
                    onChange={(e) => updateWord(i, 'pos', e.target.value)}
                  />
                  <input
                    className="pv-inp-n"
                    placeholder="word"
                    value={w.word}
                    onChange={(e) => updateWord(i, 'word', e.target.value)}
                  />
                </div>
                <input
                  className="pv-inp-n"
                  placeholder="English definition"
                  value={w.def}
                  onChange={(e) => updateWord(i, 'def', e.target.value)}
                />
                <input
                  className="pv-inp-n"
                  placeholder="Chinese meaning"
                  value={w.zh}
                  onChange={(e) => updateWord(i, 'zh', e.target.value)}
                />
                <input
                  className="pv-inp-n"
                  placeholder="Example sentence"
                  value={w.ex}
                  onChange={(e) => updateWord(i, 'ex', e.target.value)}
                />
                <input
                  className="pv-inp-n"
                  placeholder="Other accepted answers, comma-separated (optional)"
                  value={w.altText || ''}
                  onChange={(e) => updateWord(i, 'altText', e.target.value)}
                />
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      markDirty();
                      setWords((ws) => ws.filter((_, idx) => idx !== i));
                      setOpenWordIdx(-1);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      color: 'var(--bad)',
                      fontSize: 12.5,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <i className="ti ti-trash" aria-hidden="true" />
                    Remove word
                  </button>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            className="pv-dash-btn"
            onClick={() => {
              markDirty();
              const nextIdx = words.length;
              setWords((ws) => [...ws, newEmptyWord()]);
              setOpenWordIdx(nextIdx);
            }}
          >
            Add word
          </button>
        </div>
      )}

      {tab === 'blanks' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!error && blankIssues.length > 0 && (
            <div className="pv-banner" role="alert">
              {blankIssues[0].message}
            </div>
          )}

          {blanks.map((b, i) => {
            const gaps = b.sentence.trim() ? blankGapCount(b.sentence) : 1;
            const badGap = b.sentence.trim() && gaps !== 1;
            const isOpen = openBlankIdx === i || badGap;

            if (!isOpen) {
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setOpenBlankIdx(i)}
                  className="pv-card"
                  style={{
                    padding: '10px 14px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    width: '100%',
                    textAlign: 'left',
                    color: 'var(--ink)',
                  }}
                >
                  <div style={{ minWidth: 0, paddingRight: 10 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {b.answer || `Sentence ${i + 1}`}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {b.sentence || 'Tap to edit'}
                    </div>
                  </div>
                  <i className="ti ti-chevron-down" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                </button>
              );
            }

            return (
              <div
                key={i}
                className="pv-card"
                style={{
                  borderColor: badGap ? 'var(--bad)' : 'var(--accent)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: badGap ? 'var(--bad)' : 'var(--muted)' }}>
                    Sentence {i + 1}
                    {badGap ? (gaps > 1 ? ' · two or more gaps' : ' · missing ______') : ''}
                  </span>
                  {!badGap && (
                    <button
                      type="button"
                      onClick={() => setOpenBlankIdx(-1)}
                      style={{ background: 'none', border: 'none', padding: 0, color: 'var(--muted)' }}
                      aria-label="Collapse sentence"
                    >
                      <i className="ti ti-chevron-up" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <input
                  className={`pv-inp-n${badGap ? ' pv-inp-err' : ''}`}
                  placeholder="Sentence with ______ for the blank"
                  value={b.sentence}
                  onChange={(e) => updateBlank(i, 'sentence', e.target.value)}
                />
                <input
                  className="pv-inp-n"
                  placeholder="Answer"
                  value={b.answer}
                  onChange={(e) => updateBlank(i, 'answer', e.target.value)}
                />
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      markDirty();
                      setBlanks((bs) => bs.filter((_, idx) => idx !== i));
                      setOpenBlankIdx(-1);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      color: 'var(--bad)',
                      fontSize: 12.5,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <i className="ti ti-trash" aria-hidden="true" />
                    Remove sentence
                  </button>
                </div>
              </div>
            );
          })}

          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            Each sentence keeps a stable ID, so fixing typos won&apos;t reset student progress.
          </div>

          <button
            type="button"
            className="pv-dash-btn"
            onClick={() => {
              markDirty();
              const nextIdx = blanks.length;
              setBlanks((bs) => [...bs, newEmptyBlank()]);
              setOpenBlankIdx(nextIdx);
            }}
          >
            Add sentence
          </button>
        </div>
      )}

      {tab === 'structure' && (
        <div className="pv-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label className="pv-lbl" htmlFor="zh-gloss">Chinese gloss of the target sentence</label>
            <input
              id="zh-gloss"
              className="pv-inp-n"
              style={{ width: '100%' }}
              value={zhGloss}
              onChange={(e) => { markDirty(); setZhGloss(e.target.value); }}
            />
          </div>

          <div>
            <label className="pv-lbl" htmlFor="struct-note">Hint note shown to students</label>
            <input
              id="struct-note"
              className="pv-inp-n"
              style={{ width: '100%' }}
              value={structNote}
              onChange={(e) => { markDirty(); setStructNote(e.target.value); }}
            />
          </div>

          <div>
            <div className="pv-lbl">
              Sentence chunks, in correct order ({structurePieces.filter((p) => p.trim()).length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {structurePieces.map((p, i) => (
                <div key={i} style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="pv-inp-n"
                    style={{ flex: 1 }}
                    value={p}
                    onChange={(e) => updatePiece(i, e.target.value)}
                    placeholder={`Chunk ${i + 1}`}
                  />
                  <button
                    type="button"
                    className="pv-btn pv-btn-sm"
                    aria-label={`Remove chunk ${i + 1}`}
                    onClick={() => {
                      markDirty();
                      setStructurePieces((ps) => ps.filter((_, idx) => idx !== i));
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="pv-dash-btn"
                onClick={() => {
                  markDirty();
                  setStructurePieces((ps) => [...ps, '']);
                }}
              >
                Add chunk
              </button>
            </div>
          </div>

          <div>
            <div className="pv-lbl">Skeleton labels shown above the drill</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {structureSkeleton
                .map((s, i) => ({ s, i }))
                .filter((x) => x.s.trim())
                .map(({ s, i }) => (
                  <button
                    key={i}
                    type="button"
                    className="pv-tag"
                    style={{ border: 'none' }}
                    onClick={() => {
                      markDirty();
                      setStructureSkeleton((ss) => ss.filter((_, idx) => idx !== i));
                    }}
                  >
                    {s} ×
                  </button>
                ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="pv-inp-n"
                style={{ flex: 1 }}
                placeholder="Add skeleton label…"
                value={newSkeletonLabel}
                onChange={(e) => setNewSkeletonLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newSkeletonLabel.trim()) {
                    e.preventDefault();
                    markDirty();
                    setStructureSkeleton((ss) => [...ss.filter((x) => x.trim()), newSkeletonLabel.trim()]);
                    setNewSkeletonLabel('');
                  }
                }}
              />
              <button
                type="button"
                className="pv-btn pv-btn-sm"
                onClick={() => {
                  if (!newSkeletonLabel.trim()) return;
                  markDirty();
                  setStructureSkeleton((ss) => [...ss.filter((x) => x.trim()), newSkeletonLabel.trim()]);
                  setNewSkeletonLabel('');
                }}
              >
                Add label
              </button>
            </div>
          </div>
        </div>
      )}

      <div
        className="pv-card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          padding: '10px 12px',
          position: 'sticky',
          bottom: 12,
        }}
      >
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
          {dirty ? 'Unsaved changes' : 'All changes saved'}
        </span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="pv-btn pv-btn-sm"
            onClick={() => confirmLeave('/dashboard/units')}
          >
            Cancel
          </button>
          <button
            type="button"
            className="pv-btn pv-btn-primary pv-btn-sm"
            disabled={saving}
            onClick={save}
          >
            {saving ? 'Saving…' : editId ? 'Save changes' : 'Create unit'}
          </button>
        </div>
      </div>
    </main>
  );
}
