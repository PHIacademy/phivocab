// Single source of truth for mastery rules, shared by the student drill,
// the teacher preview and the UnitDrill component. Change a threshold here
// and every screen follows.
export const RECALL_STREAK = 5; // Chinese → English: 5 correct in a row
export const BLANK_STREAK = 3; // fill-in-the-blank: 3 correct in a row

export function requiredStreak(drillType) {
  return drillType === 'blank' ? BLANK_STREAK : RECALL_STREAK;
}

// Append an attempt and keep only the last `requiredStreak` results.
export function nextHistory(prev, ok, drillType) {
  return [...(prev || []), ok].slice(-requiredStreak(drillType));
}

export function isMastered(hist, required = RECALL_STREAK) {
  return !!hist && hist.length === required && hist.every((v) => v === true);
}

// Consecutive correct answers at the end of the history (a wrong answer
// resets this to 0). Used to size the fill-in-the-blank hint.
export function trailingStreak(hist) {
  let count = 0;
  for (let i = (hist?.length || 0) - 1; i >= 0; i--) {
    if (hist[i] === true) count++;
    else break;
  }
  return count;
}

// Fisher–Yates (the old sort(() => Math.random() - 0.5) is biased).
export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Only allow same-site relative paths as post-login destinations.
export function safeNext(raw, fallback = '/drill') {
  if (typeof raw !== 'string') return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback;
  return raw;
}
