// Imports (creates or updates) a single unit from a JSON file straight into
// the `units` table.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-unit.js scripts/units/unit-1.json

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

async function resolveTeacherId(email) {
  if (!email) return null;
  const target = email.trim().toLowerCase();
  let page = 1;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const users = data?.users || [];
    const found = users.find((u) => (u.email || '').toLowerCase() === target);
    if (found) return found.id;
    if (users.length < 1000) break;
    page += 1;
  }
  console.warn(`⚠ no account found for createdBy "${email}" — unit will be saved without an owner.`);
  return null;
}

async function main() {
  const raw = fs.readFileSync(path.resolve(jsonPath), 'utf8');
  const unit = JSON.parse(raw);

  if (!unit.id || !unit.title) {
    console.error('JSON must include at least "id" and "title".');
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
    ...(createdBy ? { created_by: createdBy } : {}),
  };

  const { error } = await supabase.from('units').upsert(payload, { onConflict: 'id' });
  if (error) throw error;

  console.log(`✓ unit "${unit.id}" (${unit.title}) imported — ${payload.words.length} words, ${payload.blanks.length} blanks.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
