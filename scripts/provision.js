// Bulk-creates student (or teacher) accounts from a CSV roster.
//
// CSV format (header row required) — see scripts/roster.example.csv:
//   full_name,email,role,cohort
//   Chan Tai Man,chan.tm@example.com,student,B1 Tuesday
//   Ms. Wong,wong@example.com,teacher,B1 Tuesday
//
// - "role" is "student" or "teacher"
// - "cohort" is matched/created by name (case-sensitive)
// - For a teacher row, a cohort is created with them as its teacher
//   if it doesn't already exist; students are attached to that cohort.
// - Emails are lower-cased and trimmed. Running the script again is safe:
//   people who already have an account are reused, not duplicated.
//
// Usage (each variable on the node line, or exported on its own line):
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/provision.js roster.csv
//
// No password is set — people sign in at /login with an emailed sign-in code.

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { parse } = require('csv-parse/sync');

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables.');
  process.exit(1);
}

const csvPath = process.argv[2];
if (!csvPath) {
  console.error('Usage: node scripts/provision.js roster.csv');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// auth.admin.listUsers() is paginated (50 per page by default) — walk every
// page once and cache by lower-cased email.
let userCache = null;
async function loadAllUsers() {
  if (userCache) return userCache;
  userCache = new Map();
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const users = data?.users || [];
    users.forEach((u) => u.email && userCache.set(u.email.toLowerCase(), u));
    if (users.length < perPage) break;
  }
  return userCache;
}

async function getOrCreateCohort(name, teacherId) {
  const { data: existing, error: lookupErr } = await supabase.from('cohorts').select('*').eq('name', name).maybeSingle();
  if (lookupErr) throw lookupErr;
  if (existing) {
    // Attach a teacher to a cohort that doesn't have one yet (e.g. it was
    // first created from a students-only CSV row before any teacher row
    // for that cohort was added). Never overwrites an existing teacher_id.
    if (teacherId && !existing.teacher_id) {
      const { data: updated, error } = await supabase
        .from('cohorts')
        .update({ teacher_id: teacherId })
        .eq('id', existing.id)
        .select()
        .single();
      if (error) throw error;
      return updated;
    }
    return existing;
  }
  const { data, error } = await supabase
    .from('cohorts')
    .insert({ name, teacher_id: teacherId || null })
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function createPerson(row) {
  const email = row.email; // already lower-cased/trimmed by validateRows()
  const users = await loadAllUsers();
  if (users.has(email)) return users.get(email);

  const { data: created, error } = await supabase.auth.admin.createUser({ email, email_confirm: true });
  if (error) {
    // Raced with an account that already exists — pick it up from a fresh listing.
    userCache = null;
    const fresh = await loadAllUsers();
    if (fresh.has(email)) return fresh.get(email);
    throw error;
  }
  users.set(email, created.user);
  return created.user;
}

async function saveProfile(user, row, cohortId) {
  const { error } = await supabase.from('profiles').upsert({
    id: user.id,
    full_name: row.full_name,
    role: row.role,
    cohort_id: cohortId,
  });
  if (error) throw new Error(`profile for ${row.email}: ${error.message}`);
}

// Check the whole file up front so a typo on row 25 doesn't leave a half-provisioned class.
function validateRows(rows) {
  const problems = [];
  rows.forEach((row, i) => {
    const line = i + 2; // +1 for the header, +1 for 1-based
    row.email = (row.email || '').trim().toLowerCase();
    row.full_name = (row.full_name || '').trim();
    row.role = (row.role || '').trim().toLowerCase();
    row.cohort = (row.cohort || '').trim();
    if (!row.email || !row.email.includes('@')) problems.push(`line ${line}: invalid email "${row.email}"`);
    if (!row.full_name) problems.push(`line ${line}: full_name is empty`);
    if (row.role !== 'student' && row.role !== 'teacher') problems.push(`line ${line}: role must be "student" or "teacher" (got "${row.role}")`);
    if (!row.cohort) problems.push(`line ${line}: cohort is empty`);
  });
  const seen = new Set();
  rows.forEach((row, i) => {
    if (seen.has(row.email)) problems.push(`line ${i + 2}: duplicate email ${row.email}`);
    seen.add(row.email);
  });
  return problems;
}

async function main() {
  const raw = fs.readFileSync(path.resolve(csvPath), 'utf8');
  const rows = parse(raw, { columns: true, skip_empty_lines: true, trim: true, bom: true });

  const problems = validateRows(rows);
  if (problems.length) {
    console.error('The roster has problems — nothing was created:\n  ' + problems.join('\n  '));
    process.exit(1);
  }

  // First pass: create any teacher accounts and their cohorts.
  const cohortIdByName = {};
  for (const row of rows) {
    if (row.role !== 'teacher') continue;
    const user = await createPerson(row);
    const cohort = await getOrCreateCohort(row.cohort, user.id);
    cohortIdByName[row.cohort] = cohort.id;
    await saveProfile(user, row, cohort.id);
    console.log(`✓ teacher  ${row.full_name} <${row.email}>  cohort "${row.cohort}"`);
  }

  // Second pass: students, attached to their cohort (created above or pre-existing).
  for (const row of rows) {
    if (row.role !== 'student') continue;
    let cohortId = cohortIdByName[row.cohort];
    if (!cohortId) {
      const cohort = await getOrCreateCohort(row.cohort, null);
      cohortId = cohort.id;
      cohortIdByName[row.cohort] = cohortId;
    }
    const user = await createPerson(row);
    await saveProfile(user, row, cohortId);
    console.log(`✓ student  ${row.full_name} <${row.email}>  cohort "${row.cohort}"`);
  }

  console.log('\nDone. Everyone signs in at /login with their email — Supabase emails them a sign-in code.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
