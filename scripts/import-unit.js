// Imports (creates or updates) a single unit from a JSON file straight into
// the `units` table — handy for seeding a unit you already have content for
// instead of retyping it into the dashboard form.
//
// JSON shape (see scripts/units/unit-1.json for a full example):
//   {
//     "id": "unit-1",
//     "title": "...",
//     "eyebrow": "...",
//     "summary": "...",
//     "passage": "...",             // optional — the full original passage
//     "order": 1,
//     "cohort": null,              // cohort NAME (string) or null = all cohorts
//     "createdBy": "teacher@example.com", // teacher email — sets created_by so
//                                          // they can edit the unit later from
//                                          // the dashboard (strongly recommended)
//     "zhGloss": "...",
//     "structNote": "...",
//     "words": [{ "pos": "...", "word": "...", "def": "...", "zh": "...", "ex": "...", "alt": ["..."] }, ...],
//     "blanks": [{ "sentence": "... ______ ...", "answer": "..." }, ...],
//     "structurePieces": ["...", "..."],
//     "structureSkeleton": ["...", "..."]
//   }
//   ("alt" on a word is optional: extra English answers accepted in the
//    Chinese → English drill.)
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-unit.js scripts/units/unit-1.json
//   (or: npm run import-unit -- scripts/units/unit-1.json)

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables.');
  process.exit(1);
}

const jsonPath = process.argv[2];
if (!jsonPath) {
  console.error('Usage: node scripts/import-unit.js scripts/units/unit-1.json');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function resolveCohortId(cohortName) {
  if (!cohortName) return null;
  const { data, error } = await supabase.from('cohorts').select('id').eq('name', cohortName).maybeSingle();
  if (error) throw error;
  if (!data) {
    console.warn(`⚠ cohort "${cohortName}" not found — saving unit as visible to all cohorts instead.`);
    return null;
  }
  return data.id;
}

// listUsers() is paginated — walk every page and match case-insensitively.
async function findUserByEmail(email) {
  const target = email.trim().toLowerCase();
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const users = data?.users || [];
    const found = users.find((u) => (u.email || '').toLowerCase() === target);
    if (found) return found;
    if (users.length < perPage) return null;
  }
}

async function resolveTeacherId(email) {
  if (!email) return null;
  const found = await findUserByEmail(email);
  if (!found) {
    console.warn(`⚠ no account found for createdBy "${email}" — unit will be saved without an owner (any teacher can then edit it).`);
    return null;
  }
  return found.id;
}

// Same rules the dashboard builder enforces, so imports can't create content
// the drill can't handle. Returns a list of problems.
function validate(unit) {
  const problems = [];
  const words = unit.words || [];
  const seenWords = new Set();
  words.forEach((w, i) => {
    if (!w.word || !w.zh) problems.push(`words[${i}] needs "word" and "zh"`);
    const k = (w.word || '').toLowerCase();
    if (seenWords.has(k)) problems.push(`duplicate word "${w.word}"`);
    seenWords.add(k);
  });
  const seenSentences = new Set();
  (unit.blanks || []).forEach((b, i) => {
    const marks = (b.sentence || '').split('______').length - 1;
    if (marks !== 1) problems.push(`blanks[${i}] must contain exactly one ______ (has ${marks}): "${b.sentence}"`);
    if (!b.answer) problems.push(`blanks[${i}] has no answer`);
    if (seenSentences.has(b.sentence)) problems.push(`duplicate blank sentence: "${b.sentence}"`);
    seenSentences.add(b.sentence);
  });
  if ((unit.structurePieces || []).length === 1) problems.push('structurePieces needs 0 or at least 2 chunks');
  return problems;
}

async function main() {
  const raw = fs.readFileSync(path.resolve(jsonPath), 'utf8');
  const unit = JSON.parse(raw);

  if (!unit.id || !unit.title) {
    console.error('JSON must include at least "id" and "title".');
    process.exit(1);
  }

  const problems = validate(unit);
  if (problems.length) {
    console.error('Not imported — fix these first:\n  ' + problems.join('\n  '));
    process.exit(1);
  }

  const cohortId = await resolveCohortId(unit.cohort);
  const createdBy = await resolveTeacherId(unit.createdBy);

  const payload = {
    id: unit.id,
    title: unit.title,
    eyebrow: unit.eyebrow || '',
    summary: unit.summary || '',
    passage: unit.passage || '',
    order: Number(unit.order) || 0,
    zh_gloss: unit.zhGloss || '',
    struct_note: unit.structNote || '',
    words: unit.words || [],
    blanks: unit.blanks || [],
    structure_pieces: unit.structurePieces || [],
    structure_skeleton: unit.structureSkeleton || [],
    cohort_id: cohortId,
    updated_at: new Date().toISOString(),
    // Only included when resolved, so re-running without "createdBy" in the
    // JSON never clobbers an owner that was already set on a prior run.
    ...(createdBy ? { created_by: createdBy } : {}),
  };

  const { error } = await supabase.from('units').upsert(payload, { onConflict: 'id' });
  if (error) throw error;

  console.log(`✓ unit "${unit.id}" (${unit.title}) imported — ${payload.words.length} words, ${payload.blanks.length} blanks.`);
  console.log('  Note: editing an existing word/sentence text resets students\' progress on that item.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
