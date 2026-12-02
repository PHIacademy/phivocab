// One-off content fixes for scripts/units/unit-1.json (from the code review).
// Idempotent: safe to run more than once. Edits the file IN PLACE and
// re-formats it (pretty-printed JSON), so commit the result.
//
//   node scripts/patch-unit-1-content.js [path/to/unit-1.json]
//
// Then re-import with:  npm run import-unit -- scripts/units/unit-1.json
// (Existing students' progress on the two changed "neither…nor" sentences,
//  if any, starts again; everything else is untouched.)

const fs = require('fs');
const path = require('path');

const file = path.resolve(process.argv[2] || 'scripts/units/unit-1.json');
const unit = JSON.parse(fs.readFileSync(file, 'utf8'));
const log = [];

function word(w) {
  return (unit.words || []).find((x) => x.word === w);
}

// 1. Wrong / leaky Chinese glosses.
const zh = word('foreign nationals');
if (zh && zh.zh !== '外國公民；外籍人士') {
  zh.zh = '外國公民；外籍人士';
  log.push('foreign nationals: gloss 外來民族 → 外國公民；外籍人士');
}
const ko = word('kick off');
if (ko && ko.zh !== '開始；啟動（活動）') {
  ko.zh = '開始；啟動（活動）';
  log.push('kick off: removed passage-specific "（全世界）" from the gloss');
}

// 2. Several valid English answers for one Chinese prompt (Chinese → English drill).
const alts = {
  request: ['require', 'demand'],
  promote: ['foster'],
  evaluate: ['assess'],
  'participate in': ['take part in'],
};
for (const [w, list] of Object.entries(alts)) {
  const entry = word(w);
  if (entry && JSON.stringify(entry.alt || []) !== JSON.stringify(list)) {
    entry.alt = list;
    log.push(`${w}: also accept ${list.join(', ')}`);
  }
}

// 3. The "neither…nor" sentence has two gaps but only one is ever shown,
//    and the answer must be typed as one string. Split into two single-gap sentences.
const idx = (unit.blanks || []).findIndex((b) => b.answer === 'neither...nor');
if (idx !== -1) {
  unit.blanks.splice(
    idx,
    1,
    { sentence: '______ they nor their parents speak Chinese as their mother tongue.', answer: 'Neither' },
    { sentence: 'Neither they ______ their parents speak Chinese as their mother tongue.', answer: 'nor' }
  );
  log.push('blanks: split the two-gap "neither…nor" sentence into two sentences');
}

// 4. Summary claimed 31 words; keep it in step with the real count.
if (typeof unit.summary === 'string') {
  const fixed = unit.summary.replace(/^\d+ words/, `${(unit.words || []).length} words`);
  if (fixed !== unit.summary) {
    unit.summary = fixed;
    log.push(`summary: now says ${(unit.words || []).length} words`);
  }
}

if (log.length === 0) {
  console.log('Nothing to change — already patched.');
} else {
  fs.writeFileSync(file, JSON.stringify(unit, null, 2) + '\n');
  console.log(`Patched ${path.relative(process.cwd(), file)}:\n  - ` + log.join('\n  - '));
}
