export const RECALL_MASTERY_STREAK = 5;
export const BLANK_MASTERY_STREAK = 3;
export const RECALL_COOLDOWN_MS = 20000;
export const BLANK_BATCH_SIZE = 10;

export function requiredStreakFor(drillType) {
  return drillType === 'blank' ? BLANK_MASTERY_STREAK : RECALL_MASTERY_STREAK;
}

export function isMastered(hist, required = RECALL_MASTERY_STREAK) {
  return !!hist && hist.length === required && hist.every((v) => v === true);
}

export function trailingStreak(hist) {
  let count = 0;
  for (let i = (hist?.length || 0) - 1; i >= 0; i--) {
    if (hist[i] === true) count++;
    else break;
  }
  return count;
}

export function nextHistory(prevHist, ok, drillType) {
  const required = requiredStreakFor(drillType);
  return [...(prevHist || []), ok].slice(-required);
}

export function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function sanitizeNextPath(rawNext, fallback = '/drill') {
  if (!rawNext || typeof rawNext !== 'string') return fallback;
  if (!rawNext.startsWith('/') || rawNext.startsWith('//') || rawNext.startsWith('/\\')) {
    return fallback;
  }
  try {
    const parsed = new URL(rawNext, 'http://localhost');
    if (parsed.origin !== 'http://localhost') return fallback;
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return fallback;
  }
}

export function normalizeAnswer(text) {
  return (text || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isRecallCorrect(input, wordObj) {
  const val = normalizeAnswer(input);
  if (!val) return false;
  const accepted = [wordObj.word, ...(Array.isArray(wordObj.alt) ? wordObj.alt : [])]
    .map(normalizeAnswer)
    .filter(Boolean);
  return accepted.includes(val);
}

export function wordItemKey(wordObj) {
  return wordObj?.id || wordObj?.word || '';
}

export function blankItemKey(blankObj) {
  return blankObj?.id || blankObj?.sentence || '';
}

export function makeItemId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
