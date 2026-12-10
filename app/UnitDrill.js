'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  BLANK_BATCH_SIZE,
  BLANK_MASTERY_STREAK,
  RECALL_COOLDOWN_MS,
  RECALL_MASTERY_STREAK,
  blankItemKey,
  isMastered,
  normalizeAnswer,
  shuffle,
  trailingStreak,
  wordItemKey,
} from '../lib/drillConstants';
import { StreakStrip } from './StreakStrip';

function speak(text) {
  try {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.9;
    window.speechSynthesis.speak(u);
  } catch (e) {}
}

export function Dots({ hist, slots = RECALL_MASTERY_STREAK }) {
  const arr = hist || [];
  return (
    <span style={{ display: 'inline-flex', gap: 4 }}>
      {Array.from({ length: slots }, (_, i) => i).map((i) => (
        <span
          key={i}
          style={{
            display: 'inline-block',
            width: 10,
            height: 10,
            borderRadius: 2,
            background: arr[i] === true ? 'var(--good)' : arr[i] === false ? 'var(--bad)' : 'var(--line)',
          }}
        />
      ))}
    </span>
  );
}

export function UnitDrill({
  unit,
  onBack,
  histFor,
  recordAttempt,
  lastAttemptAt,
  readOnlyBanner,
  initialTab = 'cards',
  saveError = '',
}) {
  const words = useMemo(() => unit.words || [], [unit.words]);
  const blanks = useMemo(() => unit.blanks || [], [unit.blanks]);
  const pieces = useMemo(
    () => (unit.structure_pieces || []).map((text, i) => ({ text, id: i })),
    [unit.structure_pieces]
  );

  const availableTabs = useMemo(() => {
    const list = [
      { id: 'cards', label: 'Cards' },
      { id: 'recall', label: 'Recall' },
      { id: 'blank', label: 'Blank' },
    ];
    if (pieces.length > 0) list.push({ id: 'structure', label: 'Structure' });
    return list;
  }, [pieces.length]);

  const [tab, setTab] = useState(
    availableTabs.some((t) => t.id === initialTab) ? initialTab : 'cards'
  );
  const [passageOpen, setPassageOpen] = useState(false);

  const totalItems = words.length + blanks.length;
  const masteredWordsCount = words.filter((w) => isMastered(histFor('recall', wordItemKey(w)), RECALL_MASTERY_STREAK)).length;
  const masteredBlanksCount = blanks.filter((b) => isMastered(histFor('blank', blankItemKey(b)), BLANK_MASTERY_STREAK)).length;
  const progressPct = totalItems > 0 ? Math.round(((masteredWordsCount + masteredBlanksCount) / totalItems) * 100) : 0;

  return (
    <main
      style={{
        maxWidth: 560,
        margin: '0 auto',
        padding: '18px 16px 64px',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        minHeight: '100vh',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to units"
          style={{
            background: 'none',
            border: 'none',
            padding: 4,
            color: 'var(--muted)',
            display: 'inline-flex',
            alignItems: 'center',
            fontSize: 18,
          }}
        >
          <i className="ti ti-x" aria-hidden="true" />
        </button>
        <div style={{ flex: 1, height: 4, background: 'var(--line)' }}>
          <div style={{ width: `${progressPct}%`, height: 4, background: 'var(--accent)', transition: 'width 0.25s ease' }} />
        </div>
        {unit.passage && (
          <button
            type="button"
            onClick={() => setPassageOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              fontWeight: 500,
              color: 'var(--accent)',
              border: '1px solid var(--accent)',
              background: 'var(--surface)',
              borderRadius: 4,
              padding: '4px 9px',
              whiteSpace: 'nowrap',
            }}
          >
            <i className="ti ti-book-2" style={{ fontSize: 14 }} aria-hidden="true" />
            Passage
          </button>
        )}
      </div>

      {readOnlyBanner && (
        <div
          style={{
            fontSize: 12,
            fontWeight: 500,
            color: 'var(--accent)',
            background: 'var(--soft)',
            padding: '7px 10px',
            borderRadius: 4,
          }}
        >
          {readOnlyBanner}
        </div>
      )}

      {saveError && (
        <div className="pv-banner" role="alert">
          {saveError}
        </div>
      )}

      <div>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{unit.title}</div>
        {unit.eyebrow && (
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{unit.eyebrow}</div>
        )}
      </div>

      <div className="pv-seg" role="tablist" aria-label="Drill mode">
        {availableTabs.map((t) => (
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

      {passageOpen && (
        <PassageModal
          title={unit.title}
          eyebrow={unit.eyebrow}
          passage={unit.passage}
          onClose={() => setPassageOpen(false)}
        />
      )}

      {tab === 'cards' && <FlashcardDeck words={words} />}
      {tab === 'recall' && (
        <RecallDeck
          words={words}
          histFor={histFor}
          recordAttempt={recordAttempt}
          lastAttemptAt={lastAttemptAt}
        />
      )}
      {tab === 'blank' && (
        <BlankDrill
          blanks={blanks}
          histFor={histFor}
          recordAttempt={recordAttempt}
        />
      )}
      {tab === 'structure' && pieces.length > 0 && (
        <StructureDrill
          pieces={pieces}
          zhGloss={unit.zh_gloss}
          structNote={unit.struct_note}
          skeleton={unit.structure_skeleton || []}
        />
      )}
    </main>
  );
}

function PassageModal({ title, eyebrow, passage, onClose }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.5)',
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--surface)',
          borderRadius: 8,
          border: '1px solid var(--line)',
          width: '100%',
          maxWidth: 640,
          maxHeight: '85vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 10,
            padding: '16px 18px 12px',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <div>
            {eyebrow && (
              <div style={{ fontSize: 11.5, color: 'var(--accent)', fontWeight: 500 }}>{eyebrow}</div>
            )}
            <h2 style={{ fontSize: 18, fontWeight: 600, margin: '2px 0 0' }}>{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="pv-btn pv-btn-sm"
            style={{ width: 30, height: 30, padding: 0 }}
          >
            <i className="ti ti-x" aria-hidden="true" />
          </button>
        </div>
        <div style={{ padding: '16px 18px 20px', overflowY: 'auto' }}>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.8, whiteSpace: 'pre-wrap' }}>{passage}</p>
        </div>
      </div>
    </div>
  );
}

function SayBtn({ word }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        speak(word);
      }}
      aria-label={`Pronounce ${word}`}
      style={{
        width: 34,
        height: 34,
        borderRadius: '50%',
        border: '1px solid var(--line)',
        background: 'var(--surface)',
        color: 'var(--ink)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <i className="ti ti-volume" style={{ fontSize: 18 }} aria-hidden="true" />
    </button>
  );
}

function FlashcardDeck({ words }) {
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    if (words.length > 0 && idx >= words.length) {
      setIdx(words.length - 1);
      setFlipped(false);
    }
  }, [words.length, idx]);

  if (words.length === 0) {
    return <div className="pv-card muted">No vocabulary words in this unit yet.</div>;
  }

  const safeIdx = Math.min(idx, words.length - 1);
  const w = words[safeIdx];

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)' }}>
        <span>Flashcards</span>
        <span>{safeIdx + 1} / {words.length}</span>
      </div>

      <div
        onClick={() => setFlipped((f) => !f)}
        className="pv-card"
        style={{
          minHeight: 250,
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          color: 'var(--ink)',
          cursor: 'pointer',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: '100%',
            padding: '16px 18px 0',
          }}
        >
          <span style={{ fontSize: 11, letterSpacing: '0.08em', color: 'var(--accent)', fontWeight: 500, textTransform: 'uppercase' }}>
            {w.pos}
          </span>
          <SayBtn word={w.word} />
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setFlipped((f) => !f);
          }}
          aria-label={flipped ? 'Show word front' : 'Flip card to reveal meaning'}
          style={{
            flex: 1,
            width: '100%',
            background: 'none',
            border: 'none',
            display: 'flex',
            flexDirection: 'column',
            alignItems: flipped ? 'flex-start' : 'center',
            justifyContent: 'center',
            gap: 12,
            textAlign: flipped ? 'left' : 'center',
            padding: '10px 22px 22px',
            color: 'var(--ink)',
          }}
        >
          {!flipped ? (
            <>
              <span style={{ fontSize: 32, fontWeight: 500 }}>{w.word}</span>
              <div style={{ color: 'var(--muted)', fontSize: 12.5 }}>Tap to reveal the meaning</div>
            </>
          ) : (
            <>
              <span style={{ fontSize: 26, fontWeight: 500 }}>{w.word}</span>
              <div style={{ fontSize: 15 }}>{w.def}</div>
              <div style={{ fontSize: 15, color: 'var(--muted)' }}>{w.zh}</div>
              {w.ex && (
                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--muted)',
                    borderLeft: '2px solid var(--soft)',
                    paddingLeft: 12,
                    lineHeight: 1.5,
                  }}
                >
                  "{w.ex}"
                </div>
              )}
            </>
          )}
        </button>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          className="pv-btn"
          style={{ flex: 1 }}
          disabled={safeIdx === 0}
          onClick={() => {
            setIdx(safeIdx - 1);
            setFlipped(false);
          }}
        >
          ← Prev
        </button>
        <button
          type="button"
          className="pv-btn pv-btn-primary"
          style={{ flex: 1 }}
          onClick={() => setFlipped((f) => !f)}
        >
          Flip
        </button>
        <button
          type="button"
          className="pv-btn"
          style={{ flex: 1 }}
          disabled={safeIdx === words.length - 1}
          onClick={() => {
            setIdx(safeIdx + 1);
            setFlipped(false);
          }}
        >
          Next →
        </button>
      </div>
    </section>
  );
}

function RecallDeck({ words, histFor, recordAttempt, lastAttemptAt }) {
  const [activeWords, setActiveWords] = useState([]);
  const [order, setOrder] = useState([]);
  const [idx, setIdx] = useState(0);
  const [input, setInput] = useState('');
  const [feedback, setFeedback] = useState({ text: '', ok: null });
  const [hist, setHist] = useState([]);
  const [checking, setChecking] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    const active = words.filter((w) => !isMastered(histFor('recall', wordItemKey(w)), RECALL_MASTERY_STREAK));
    setActiveWords(active);
    setOrder(shuffle(active.map((_, i) => i)));
    setIdx(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words]);

  useEffect(() => {
    if (activeWords.length === 0) return;
    const w = activeWords[order[idx]];
    if (w) setHist(histFor('recall', wordItemKey(w)));
    setInput('');
    setFeedback({ text: '', ok: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, order, activeWords]);

  const currentWord = activeWords[order[idx]];
  const currentKey = currentWord ? wordItemKey(currentWord) : '';
  const lastAttempt = currentWord && lastAttemptAt ? lastAttemptAt('recall', currentKey) : 0;
  const cooldownRemaining = currentWord
    ? Math.max(0, RECALL_COOLDOWN_MS - (Date.now() - (lastAttempt || 0)))
    : 0;
  const onCooldown = cooldownRemaining > 0;

  // Only tick while a cooldown is active (fixes continuous background polling).
  useEffect(() => {
    if (!onCooldown) return;
    const id = setInterval(() => setTick((t) => t + 1), 500);
    return () => clearInterval(id);
  }, [onCooldown]);

  const counts = Array.from({ length: RECALL_MASTERY_STREAK + 1 }, () => 0);
  words.forEach((w) => {
    const streak = Math.min(RECALL_MASTERY_STREAK, trailingStreak(histFor('recall', wordItemKey(w))));
    counts[streak] += 1;
  });

  if (words.length === 0) {
    return <div className="pv-card muted">No vocabulary words in this unit yet.</div>;
  }

  if (activeWords.length === 0) {
    return (
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <StreakStrip counts={counts} maxStreak={RECALL_MASTERY_STREAK} title="Correct in a row" unitLabel="words" />
        <div
          className="pv-card"
          style={{
            background: 'var(--gs)',
            borderColor: 'var(--good)',
            textAlign: 'center',
            color: 'var(--gt)',
            fontWeight: 500,
            padding: 20,
          }}
        >
          All {words.length} words mastered — 5 correct in a row, every time.
        </div>
      </section>
    );
  }

  const w = currentWord;

  async function check() {
    if (onCooldown || checking || !w) return;
    // Empty box is not recorded (v0.2 spec).
    if (!normalizeAnswer(input)) return;

    const itemKey = wordItemKey(w);
    setChecking(true);
    const res = await recordAttempt('recall', itemKey, input);
    setChecking(false);

    if (!res || res.cooldown) return;
    const { ok, history: newHist } = res;
    setHist(newHist);

    if (isMastered(newHist, RECALL_MASTERY_STREAK)) {
      setFeedback({ text: '✓ mastered — moving on…', ok: true });
      setTimeout(() => {
        // Explicitly filter out the just-mastered word instead of reading stale closure histFor.
        setActiveWords((prev) => {
          const remaining = prev.filter((item) => wordItemKey(item) !== itemKey);
          setOrder(shuffle(remaining.map((_, i) => i)));
          setIdx(0);
          return remaining;
        });
      }, 700);
    } else {
      setFeedback({ text: ok ? '✓ correct' : '✗ not quite', ok });
    }
  }

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <StreakStrip counts={counts} maxStreak={RECALL_MASTERY_STREAK} title="Correct in a row" unitLabel="words" />

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)' }}>
        <span>Chinese → English</span>
        <span>{idx + 1} / {activeWords.length}</span>
      </div>

      <div
        className="pv-card"
        style={{
          minHeight: 220,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          padding: 20,
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 11, letterSpacing: '0.08em', color: 'var(--accent)', fontWeight: 500, textTransform: 'uppercase' }}>
          {w.pos}
        </div>
        <div style={{ fontSize: 30, fontWeight: 500 }}>{w.zh}</div>
        <Dots hist={hist} slots={RECALL_MASTERY_STREAK} />
        <div style={{ width: '100%' }}>
          <label htmlFor="recall-input" className="pv-lbl" style={{ position: 'absolute', left: -9999 }}>
            Type the English word
          </label>
          <input
            id="recall-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                check();
              }
            }}
            placeholder="type the English word"
            className={`pv-inp${feedback.ok === false ? ' pv-inp-err' : feedback.ok === true ? ' pv-inp-ok' : ''}`}
            style={{ width: '100%' }}
          />
        </div>
        <div
          aria-live="polite"
          style={{
            fontSize: 12.5,
            minHeight: 18,
            color: onCooldown
              ? 'var(--muted)'
              : feedback.ok === true
                ? 'var(--gt)'
                : feedback.ok === false
                  ? 'var(--bad)'
                  : 'transparent',
          }}
        >
          {feedback.text && !onCooldown
            ? feedback.text
            : onCooldown
              ? 'Try another word for now, then come back to this one.'
              : ' '}
        </div>
      </div>

      <button
        type="button"
        className="pv-btn pv-btn-primary"
        onClick={check}
        disabled={onCooldown || checking}
      >
        {checking ? 'Checking…' : 'Check'}
      </button>

      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="pv-btn pv-btn-sm" style={{ flex: 1 }} disabled={idx === 0} onClick={() => setIdx(idx - 1)}>
          ← Prev
        </button>
        <button
          type="button"
          className="pv-btn pv-btn-sm"
          style={{ flex: 1 }}
          disabled={idx === activeWords.length - 1}
          onClick={() => setIdx(idx + 1)}
        >
          Next →
        </button>
      </div>
    </section>
  );
}

function BlankDrill({ blanks, histFor, recordAttempt }) {
  const [queue, setQueue] = useState([]);
  const [batch, setBatch] = useState([]);
  const [values, setValues] = useState({});
  const [results, setResults] = useState({});
  const [checkedBatch, setCheckedBatch] = useState(false);
  const [checking, setChecking] = useState(false);
  const [roundDone, setRoundDone] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  function startRound() {
    const active = blanks
      .map((_, i) => i)
      .filter((i) => !isMastered(histFor('blank', blankItemKey(blanks[i])), BLANK_MASTERY_STREAK));
    const shuffled = shuffle(active);
    setBatch(shuffled.slice(0, BLANK_BATCH_SIZE));
    setQueue(shuffled.slice(BLANK_BATCH_SIZE));
    setValues({});
    setResults({});
    setCheckedBatch(false);
    setRoundDone(false);
  }

  useEffect(() => {
    startRound();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blanks]);

  const counts = Array.from({ length: BLANK_MASTERY_STREAK + 1 }, () => 0);
  blanks.forEach((b) => {
    const streak = Math.min(BLANK_MASTERY_STREAK, trailingStreak(histFor('blank', blankItemKey(b))));
    counts[streak] += 1;
  });

  if (blanks.length === 0) {
    return <div className="pv-card muted">No fill-in-the-blank sentences in this unit yet.</div>;
  }

  const allMastered = counts[BLANK_MASTERY_STREAK] === blanks.length;

  if (allMastered) {
    return (
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <StreakStrip counts={counts} maxStreak={BLANK_MASTERY_STREAK} title="Correct in a row" unitLabel="sentences" />
        <div
          className="pv-card"
          style={{
            background: 'var(--gs)',
            borderColor: 'var(--good)',
            textAlign: 'center',
            color: 'var(--gt)',
            fontWeight: 500,
            padding: 20,
          }}
        >
          All {blanks.length} sentences mastered.
        </div>
        {!reviewOpen ? (
          <button type="button" className="pv-btn pv-btn-primary" onClick={() => setReviewOpen(true)}>
            Review
          </button>
        ) : (
          <ReviewBlanks blanks={blanks} onClose={() => setReviewOpen(false)} />
        )}
      </section>
    );
  }

  if (roundDone) {
    return (
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <StreakStrip counts={counts} maxStreak={BLANK_MASTERY_STREAK} title="Correct in a row" unitLabel="sentences" />
        <div className="pv-card" style={{ padding: 20, textAlign: 'center', color: 'var(--muted)' }}>
          You've gone through all remaining sentences for this round.
        </div>
        <button type="button" className="pv-btn pv-btn-primary" onClick={startRound}>
          Start another round
        </button>
      </section>
    );
  }

  async function checkAll() {
    if (checking || checkedBatch) return;
    setChecking(true);

    const outcomes = await Promise.all(
      batch.map(async (i) => {
        const b = blanks[i];
        const rawVal = values[i] || '';
        if (!normalizeAnswer(rawVal)) {
          return [i, { skipped: true }];
        }
        const res = await recordAttempt('blank', blankItemKey(b), rawVal);
        if (!res) return [i, null];
        return [i, { ok: res.ok, hist: res.history, skipped: false }];
      })
    );

    const nextResults = {};
    for (const [i, entry] of outcomes) {
      if (!entry) {
        setChecking(false);
        return;
      }
      nextResults[i] = entry;
    }

    setResults(nextResults);
    setCheckedBatch(true);
    setChecking(false);
  }

  function advanceNextBatch() {
    if (queue.length === 0) {
      setRoundDone(true);
      setCheckedBatch(false);
      return;
    }
    const nextBatch = queue.slice(0, BLANK_BATCH_SIZE);
    const rest = queue.slice(BLANK_BATCH_SIZE);
    setBatch(nextBatch);
    setQueue(rest);
    setValues({});
    setResults({});
    setCheckedBatch(false);
  }

  const nextCount = Math.min(BLANK_BATCH_SIZE, queue.length);

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <StreakStrip counts={counts} maxStreak={BLANK_MASTERY_STREAK} title="Correct in a row" unitLabel="sentences" />

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)' }}>
        <span>
          {checkedBatch ? `Results · ${batch.length} this batch` : `Fill in the blank · ${batch.length} this batch`}
        </span>
        <span>{queue.length} left</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {batch.map((i) => {
          const b = blanks[i];
          const bKey = blankItemKey(b);
          const r = results[i];
          const streak = trailingStreak(histFor('blank', bKey));
          const hintChars = streak === 0 ? 3 : streak === 1 ? 1 : 0;
          const borderColor = r && !r.skipped ? (r.ok ? 'var(--good)' : 'var(--bad)') : 'var(--line)';
          const displaySentence =
            r && r.ok
              ? b.sentence.replace('______', b.answer)
              : b.sentence.replace('______', '＿＿＿＿＿＿');

          return (
            <div
              key={i}
              className="pv-card"
              style={{
                borderColor,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}>{displaySentence}</p>
              <input
                aria-label={`Blank answer for sentence ${i + 1}`}
                value={values[i] || ''}
                disabled={checkedBatch}
                onChange={(e) => setValues((v) => ({ ...v, [i]: e.target.value }))}
                placeholder={hintChars > 0 ? `${b.answer.slice(0, hintChars)}…` : '…'}
                className={`pv-inp-n${r && !r.skipped ? (r.ok ? ' pv-inp-ok' : ' pv-inp-err') : ''}`}
                style={{ width: '100%' }}
              />
              {r && (
                <div
                  aria-live="polite"
                  style={{
                    fontSize: 12,
                    color: r.skipped ? 'var(--muted)' : r.ok ? 'var(--gt)' : 'var(--bad)',
                  }}
                >
                  {r.skipped
                    ? 'Skipped. It comes back next round.'
                    : r.ok
                      ? '✓ correct'
                      : `✗ answer: ${b.answer}`}
                </div>
              )}
              <Dots hist={r && !r.skipped ? r.hist : histFor('blank', bKey)} slots={BLANK_MASTERY_STREAK} />
            </div>
          );
        })}
      </div>

      {!checkedBatch ? (
        <button
          type="button"
          className="pv-btn pv-btn-primary"
          onClick={checkAll}
          disabled={checking}
        >
          {checking ? 'Checking…' : `Check all (${batch.length})`}
        </button>
      ) : (
        <button
          type="button"
          className="pv-btn pv-btn-primary"
          onClick={advanceNextBatch}
        >
          {nextCount > 0 ? `Next ${nextCount} →` : 'Finish round →'}
        </button>
      )}
    </section>
  );
}

function ReviewBlanks({ blanks, onClose }) {
  const [values, setValues] = useState({});
  const [results, setResults] = useState({});

  function checkAll() {
    const next = {};
    blanks.forEach((b, i) => {
      const val = normalizeAnswer(values[i]);
      if (!val) return;
      next[i] = { ok: val === normalizeAnswer(b.answer) };
    });
    setResults(next);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
        Just for practice — these answers aren't tracked.
      </div>
      {blanks.map((b, i) => {
        const r = results[i];
        return (
          <div
            key={i}
            className="pv-card"
            style={{
              borderColor: r ? (r.ok ? 'var(--good)' : 'var(--bad)') : 'var(--line)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}>{b.sentence.replace('______', '＿＿＿＿＿＿')}</p>
            <input
              value={values[i] || ''}
              onChange={(e) => setValues((v) => ({ ...v, [i]: e.target.value }))}
              placeholder={`${b.answer.slice(0, 3)}…`}
              className={`pv-inp-n${r ? (r.ok ? ' pv-inp-ok' : ' pv-inp-err') : ''}`}
              style={{ width: '100%' }}
            />
            {r && (
              <div style={{ fontSize: 12, color: r.ok ? 'var(--gt)' : 'var(--bad)' }}>
                {r.ok ? '✓ correct' : `✗ answer: ${b.answer}`}
              </div>
            )}
          </div>
        );
      })}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="pv-btn pv-btn-primary" style={{ flex: 1 }} onClick={checkAll}>
          Check all
        </button>
        <button type="button" className="pv-btn" onClick={() => { setValues({}); setResults({}); }}>
          Reset
        </button>
        <button type="button" className="pv-btn" onClick={onClose}>
          Close review
        </button>
      </div>
    </div>
  );
}

function StructureDrill({ pieces, zhGloss, structNote, skeleton }) {
  const [placed, setPlaced] = useState([]);
  const [bank, setBank] = useState(() => shuffle(pieces.map((p) => p.id)));
  const [feedback, setFeedback] = useState('');

  function place(id) {
    setPlaced((prev) => [...prev, id]);
    setFeedback('');
  }

  function remove(id) {
    setPlaced((prev) => prev.filter((p) => p !== id));
    setFeedback('');
  }

  function check() {
    if (placed.length < pieces.length) {
      setFeedback(`Keep going — ${pieces.length - placed.length} left.`);
      return;
    }
    const ok = placed.every((id, i) => pieces[id].text === pieces[i].text);
    setFeedback(ok ? '✓ Correct order.' : '✗ Not quite — remove a chip and try again.');
  }

  function reset() {
    setPlaced([]);
    setBank(shuffle(pieces.map((p) => p.id)));
    setFeedback('');
  }

  const chipStyle = (white) => ({
    fontSize: 13,
    padding: '7px 11px',
    borderRadius: 4,
    background: white ? 'var(--surface)' : 'var(--bg)',
    border: '1px solid var(--line)',
    color: 'var(--ink)',
    textAlign: 'left',
  });

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)' }}>
        <span>Build the sentence</span>
        <span>{placed.length} of {pieces.length} placed</span>
      </div>

      <div className="pv-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {zhGloss && (
          <div style={{ fontSize: 13, color: 'var(--muted)', paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
            {zhGloss}
          </div>
        )}
        {skeleton.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {skeleton.map((t, i) => (
              <span key={i} className="pv-tag" style={{ fontSize: 11, fontWeight: 500 }}>
                {t}
              </span>
            ))}
          </div>
        )}
        {structNote && <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.45 }}>{structNote}</p>}

        <div
          style={{
            minHeight: 70,
            border: '1.5px dashed var(--accent)',
            borderRadius: 4,
            padding: 8,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            alignContent: 'flex-start',
          }}
        >
          {placed.length === 0 && (
            <span style={{ color: 'var(--muted)', fontSize: 12.5 }}>
              Tap chips below to build the sentence here
            </span>
          )}
          {placed.map((id) => (
            <button key={id} type="button" style={chipStyle(true)} onClick={() => remove(id)}>
              {pieces[id].text}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {bank
            .filter((id) => !placed.includes(id))
            .map((id) => (
              <button key={id} type="button" style={chipStyle(false)} onClick={() => place(id)}>
                {pieces[id].text}
              </button>
            ))}
        </div>

        <div
          aria-live="polite"
          style={{
            fontSize: 12.5,
            minHeight: 18,
            color: feedback.startsWith('✓') ? 'var(--gt)' : feedback.startsWith('✗') ? 'var(--bad)' : 'var(--muted)',
          }}
        >
          {feedback}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="pv-btn pv-btn-primary" style={{ flex: 1 }} onClick={check}>
          Check order
        </button>
        <button type="button" className="pv-btn" onClick={reset}>
          Reset
        </button>
      </div>
    </section>
  );
}
