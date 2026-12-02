'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { supabaseBrowser } from '../../../../lib/supabaseBrowser';

const emptyWord = { pos: '', word: '', def: '', zh: '', ex: '', alt: '' };
const emptyBlank = { sentence: '', answer: '' };
const BLANK_MARK = '______';

const inputStyle = { width: '100%', fontSize: 16, padding: '8px 10px', borderRadius: 7, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--ink)' };
const labelStyle = { fontSize: 12, fontWeight: 600, color: 'var(--muted)', display: 'block', marginBottom: 4 };
const btnStyle = { fontSize: 13, fontWeight: 600, borderRadius: 8, border: '1px solid var(--line)', background: 'var(--surface)', color: 'var(--ink)', padding: '7px 12px' };
const primaryBtn = { ...btnStyle, background: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' };
const smallBtn = { ...btnStyle, padding: '4px 9px', fontSize: 12 };
const card = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 };

export default function UnitBuilderPage() {
  return (
    <Suspense fallback={<main style={{ padding: 32, color: 'var(--muted)' }}>Loading…</main>}>
      <UnitBuilderForm />
    </Suspense>
  );
}

function countOf(str, needle) {
  return str.split(needle).length - 1;
}

function UnitBuilderForm() {
  const supabase = useRef(supabaseBrowser()).current;
  const router = useRouter();
  const params = useSearchParams();
  const editId = params.get('edit');

  const [id, setId] = useState('');
  const [title, setTitle] = useState('');
  const [eyebrow, setEyebrow] = useState('');
  const [summary, setSummary] = useState('');
  const [passage, setPassage] = useState('');
  const [order, setOrder] = useState(1);
  const [zhGloss, setZhGloss] = useState('');
  const [structNote, setStructNote] = useState('');
  const [words, setWords] = useState([{ ...emptyWord }]);
  const [blanks, setBlanks] = useState([{ ...emptyBlank }]);
  const [structurePieces, setStructurePieces] = useState(['']);
  const [structureSkeleton, setStructureSkeleton] = useState(['Subject', 'who-clause (describes subject)', 'main verb', 'rest of sentence']);
  const [cohorts, setCohorts] = useState([]);
  const [cohortId, setCohortId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(!editId);
  const [loadError, setLoadError] = useState('');

  // Unsaved-changes warning: compare the form against a baseline snapshot.
  const snapshot = JSON.stringify([id, title, eyebrow, summary, passage, order, zhGloss, structNote, words, blanks, structurePieces, structureSkeleton, cohortId]);
  const baseline = useRef(null);
  useEffect(() => {
    if (loaded && baseline.current === null) baseline.current = snapshot;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);
  const dirty = baseline.current !== null && baseline.current !== snapshot;
  useEffect(() => {
    if (!dirty) return;
    const handler = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  useEffect(() => {
    supabase.from('cohorts').select('*').then(({ data, error }) => {
      if (error) setError('Could not load cohorts: ' + error.message);
      setCohorts(data || []);
    });
  }, []);

  useEffect(() => {
    if (!editId) return;
    supabase.from('units').select('*').eq('id', editId).maybeSingle().then(({ data, error }) => {
      if (error || !data) {
        setLoadError(error ? error.message : `Unit "${editId}" was not found, or you don't have access to it.`);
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
      setWords(data.words?.length ? data.words.map((w) => ({ ...emptyWord, ...w, alt: (w.alt || []).join(', ') })) : [{ ...emptyWord }]);
      setBlanks(data.blanks?.length ? data.blanks : [{ ...emptyBlank }]);
      setStructurePieces(data.structure_pieces?.length ? data.structure_pieces : ['']);
      setStructureSkeleton(data.structure_skeleton?.length ? data.structure_skeleton : ['']);
      setCohortId(data.cohort_id || '');
      setLoaded(true);
    });
  }, [editId]);

  function updateWord(i, field, value) {
    setWords((w) => w.map((row, idx) => (idx === i ? { ...row, [field]: value } : row)));
  }
  function updateBlank(i, field, value) {
    setBlanks((b) => b.map((row, idx) => (idx === i ? { ...row, [field]: value } : row)));
  }
  function updatePiece(i, value) {
    setStructurePieces((p) => p.map((row, idx) => (idx === i ? value : row)));
  }
  function updateSkeletonTag(i, value) {
    setStructureSkeleton((s) => s.map((row, idx) => (idx === i ? value : row)));
  }

  // Returns { error } or { payload }.
  function validate() {
    const cleanId = id.trim();
    if (!cleanId) return { error: 'Unit id (slug) is required, e.g. "unit-2".' };
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(cleanId)) {
      return { error: 'Unit id may only use lowercase letters, numbers, "-" and "_" (e.g. "unit-2").' };
    }
    if (!title.trim()) return { error: 'Title is required.' };

    const usedWords = words.filter((w) => w.word.trim() || w.zh.trim() || w.def.trim() || w.ex.trim());
    if (usedWords.length === 0) return { error: 'Add at least one vocabulary word.' };
    const seenWords = new Set();
    for (const [n, w] of usedWords.entries()) {
      if (!w.word.trim()) return { error: `Vocabulary row ${n + 1}: the word is empty.` };
      if (!w.zh.trim()) return { error: `"${w.word}": the Chinese meaning is needed (it is the prompt in the Chinese → English drill).` };
      const key = w.word.trim().toLowerCase();
      if (seenWords.has(key)) return { error: `The word "${w.word}" appears twice — progress is tracked per word, so each must be unique.` };
      seenWords.add(key);
    }

    const usedBlanks = blanks.filter((b) => b.sentence.trim() || b.answer.trim());
    const seenSentences = new Set();
    for (const [n, b] of usedBlanks.entries()) {
      if (!b.sentence.trim() || !b.answer.trim()) return { error: `Blank sentence ${n + 1}: fill in both the sentence and the answer (or remove the row).` };
      const marks = countOf(b.sentence, BLANK_MARK);
      if (marks !== 1) {
        return { error: `Blank sentence ${n + 1} must contain exactly one ${BLANK_MARK} (it has ${marks}). Split two-gap sentences into two sentences.` };
      }
      const key = b.sentence.trim();
      if (seenSentences.has(key)) return { error: `Blank sentence ${n + 1} duplicates another sentence — progress is tracked per sentence.` };
      seenSentences.add(key);
    }

    const pieces = structurePieces.filter((p) => p.trim());
    if (pieces.length === 1) return { error: 'The sentence-build drill needs at least 2 chunks (or leave them all empty to skip it).' };

    const payload = {
      title: title.trim(),
      eyebrow,
      summary,
      passage,
      order: Number(order) || 0,
      zh_gloss: zhGloss,
      struct_note: structNote,
      words: usedWords.map((w) => {
        const alt = String(w.alt || '').split(',').map((s) => s.trim()).filter(Boolean);
        const { alt: _drop, ...rest } = w;
        return alt.length ? { ...rest, alt } : rest;
      }),
      blanks: usedBlanks,
      structure_pieces: pieces,
      structure_skeleton: structureSkeleton.filter((s) => s.trim()),
      cohort_id: cohortId || null,
      updated_at: new Date().toISOString(),
    };
    return { id: cleanId, payload };
  }

  async function save() {
    setError('');
    const result = validate();
    if (result.error) return setError(result.error);
    setSaving(true);

    let failure = '';
    if (editId) {
      // UPDATE only — never re-assigns created_by, never creates a new row.
      const { data, error } = await supabase.from('units').update(result.payload).eq('id', editId).select('id');
      if (error) failure = error.message;
      else if (!data || data.length === 0) failure = "Nothing was saved — the unit doesn't exist or you aren't allowed to edit it.";
    } else {
      // INSERT only — a duplicate id fails instead of silently overwriting.
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase.from('units').insert({ ...result.payload, id: result.id, created_by: user?.id });
      if (error) {
        failure = error.code === '23505'
          ? `A unit with the id "${result.id}" already exists. Choose a different id, or open that unit with Edit.`
          : error.message;
      }
    }

    setSaving(false);
    if (failure) return setError(failure);
    baseline.current = snapshot; // saved: don't warn about leaving
    router.push('/dashboard/units');
  }

  if (loadError) {
    return (
      <main style={{ maxWidth: 720, margin: '0 auto', padding: '32px 16px' }}>
        <Link href="/dashboard/units" style={{ fontSize: 13, color: 'var(--accent)' }}>← Units</Link>
        <p role="alert" style={{ color: 'var(--bad)', marginTop: 16 }}>{loadError}</p>
      </main>
    );
  }
  if (!loaded) return <main style={{ padding: 32, color: 'var(--muted)' }}>Loading…</main>;

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '32px 16px 80px' }}>
      <Link href="/dashboard/units" style={{ fontSize: 13, color: 'var(--accent)' }}>← Units</Link>
      <h1 style={{ fontSize: 24, margin: '6px 0 20px' }}>{editId ? 'Edit unit' : 'New unit'}</h1>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={card}>
          <Field label="Unit id (slug — unique, can't change later)">
            <input style={inputStyle} value={id} onChange={(e) => setId(e.target.value)} disabled={!!editId} placeholder="unit-2" />
          </Field>
          <Field label="Title"><input style={inputStyle} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Passage title" /></Field>
          <Field label="Eyebrow (small label above title)"><input style={inputStyle} value={eyebrow} onChange={(e) => setEyebrow(e.target.value)} /></Field>
          <Field label="Summary"><input style={inputStyle} value={summary} onChange={(e) => setSummary(e.target.value)} /></Field>
          <Field label="Original passage (students can open this from a 📖 button, optional)">
            <textarea
              style={{ ...inputStyle, minHeight: 160, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.6 }}
              value={passage}
              onChange={(e) => setPassage(e.target.value)}
              placeholder="Paste the full reading passage here…"
            />
          </Field>
          <div style={{ display: 'flex', gap: 10 }}>
            <Field label="Order (display sequence)"><input style={inputStyle} type="number" value={order} onChange={(e) => setOrder(e.target.value)} /></Field>
            <Field label="Cohort (blank = visible to everyone)">
              <select style={inputStyle} value={cohortId} onChange={(e) => setCohortId(e.target.value)}>
                <option value="">All cohorts</option>
                {cohorts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          </div>
        </div>

        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>
          ⚠ Student progress is tracked by the exact word / sentence text. If you edit an existing word or sentence, that item's progress starts again from zero.
        </p>

        <div style={card}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Vocabulary ({words.length})</h3>
          {words.map((w, i) => (
            <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 6 }}>
                <input style={inputStyle} placeholder="pos (n./v./adj.)" aria-label="Part of speech" value={w.pos} onChange={(e) => updateWord(i, 'pos', e.target.value)} />
                <input style={inputStyle} placeholder="word" aria-label="Word" value={w.word} onChange={(e) => updateWord(i, 'word', e.target.value)} />
              </div>
              <input style={inputStyle} placeholder="English definition" aria-label="English definition" value={w.def} onChange={(e) => updateWord(i, 'def', e.target.value)} />
              <input style={inputStyle} placeholder="Chinese meaning" aria-label="Chinese meaning" value={w.zh} onChange={(e) => updateWord(i, 'zh', e.target.value)} />
              <input style={inputStyle} placeholder="Example sentence" aria-label="Example sentence" value={w.ex} onChange={(e) => updateWord(i, 'ex', e.target.value)} />
              <input style={inputStyle} placeholder="Other accepted answers in Chinese → English, comma-separated (optional)" aria-label="Other accepted answers" value={w.alt} onChange={(e) => updateWord(i, 'alt', e.target.value)} />
              <button style={smallBtn} onClick={() => setWords((ws) => ws.filter((_, idx) => idx !== i))}>Remove</button>
            </div>
          ))}
          <button style={btnStyle} onClick={() => setWords((ws) => [...ws, { ...emptyWord }])}>+ Add word</button>
        </div>

        <div style={card}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Fill-in-the-blank sentences ({blanks.length})</h3>
          {blanks.map((b, i) => (
            <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <input style={inputStyle} placeholder={`Sentence with exactly one ${BLANK_MARK} for the blank`} aria-label="Sentence" value={b.sentence} onChange={(e) => updateBlank(i, 'sentence', e.target.value)} />
              <input style={inputStyle} placeholder="Answer" aria-label="Answer" value={b.answer} onChange={(e) => updateBlank(i, 'answer', e.target.value)} />
              <button style={smallBtn} onClick={() => setBlanks((bs) => bs.filter((_, idx) => idx !== i))}>Remove</button>
            </div>
          ))}
          <button style={btnStyle} onClick={() => setBlanks((bs) => [...bs, { ...emptyBlank }])}>+ Add sentence</button>
        </div>

        <div style={card}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Sentence-build drill</h3>
          <Field label="Chinese gloss of the target sentence"><input style={inputStyle} value={zhGloss} onChange={(e) => setZhGloss(e.target.value)} /></Field>
          <Field label="Hint note shown to students"><input style={inputStyle} value={structNote} onChange={(e) => setStructNote(e.target.value)} /></Field>

          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>Sentence chunks, in correct order ({structurePieces.length})</div>
          {structurePieces.map((p, i) => (
            <div key={i} style={{ display: 'flex', gap: 6 }}>
              <input style={inputStyle} value={p} aria-label={`Chunk ${i + 1}`} onChange={(e) => updatePiece(i, e.target.value)} placeholder={`Chunk ${i + 1}`} />
              <button style={smallBtn} aria-label={`Remove chunk ${i + 1}`} onClick={() => setStructurePieces((ps) => ps.filter((_, idx) => idx !== i))}>×</button>
            </div>
          ))}
          <button style={btnStyle} onClick={() => setStructurePieces((ps) => [...ps, ''])}>+ Add chunk</button>

          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginTop: 8 }}>Skeleton labels shown above the drill</div>
          {structureSkeleton.map((s, i) => (
            <div key={i} style={{ display: 'flex', gap: 6 }}>
              <input style={inputStyle} value={s} aria-label={`Skeleton label ${i + 1}`} onChange={(e) => updateSkeletonTag(i, e.target.value)} />
              <button style={smallBtn} aria-label={`Remove label ${i + 1}`} onClick={() => setStructureSkeleton((ss) => ss.filter((_, idx) => idx !== i))}>×</button>
            </div>
          ))}
          <button style={btnStyle} onClick={() => setStructureSkeleton((ss) => [...ss, ''])}>+ Add label</button>
        </div>

        {error && <p role="alert" style={{ color: 'var(--bad)', fontSize: 13, margin: 0 }}>{error}</p>}
        <div style={{ display: 'flex', gap: 10 }}>
          <button style={primaryBtn} disabled={saving} onClick={save}>{saving ? 'Saving…' : editId ? 'Save changes' : 'Create unit'}</button>
          <Link href="/dashboard/units" style={{ ...btnStyle, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Cancel</Link>
        </div>
      </div>
    </main>
  );
}

function Field({ label, children }) {
  return (
    <label style={{ display: 'block', flex: 1 }}>
      <span style={labelStyle}>{label}</span>
      {children}
    </label>
  );
}
