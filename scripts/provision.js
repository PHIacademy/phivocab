// Bulk-creates student (or teacher) accounts from a CSV roster.
//
// CSV format (header row required):
//   full_name,email,role,cohort
//   Chan Tai Man,chan.tm@example.com,student,B1 Tuesday
//   Ms. Wong,wong@example.com,teacher,B1 Tuesday
//
// - "role" is "student" or "teacher"
// - "cohort" is matched/created by name (case-sensitive)
// - For a teacher row, a cohort is created with them as its teacher
//   if it doesn't already exist; students are attached to that cohort.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/provision.js roster.csv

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

async function findUserByEmail(email) {
  const target = email.trim().toLowerCase();
  let page = 1;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const users = data?.users || [];
    const found = users.find((u) => (u.email || '').toLowerCase() === target);
    if (found) return found;
    if (users.length < 1000) return null;
    page += 1;
  }
}

async function getOrCreateCohort(name, teacherId) {
  const { data: existing, error: fetchErr } = await supabase
    .from('cohorts')
    .select('*')
    .eq('name', name)
    .maybeSingle();
  if (fetchErr) throw fetchErr;

  if (existing) {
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
  const cleanEmail = row.email.trim().toLowerCase();
  const { data: created, error } = await supabase.auth.admin.createUser({
    email: cleanEmail,
    email_confirm: true,
  });
  if (error) {
    const found = await findUserByEmail(cleanEmail);
    if (!found) throw error;
    return found;
  }
  return created.user;
}

async function main() {
  const raw = fs.readFileSync(path.resolve(csvPath), 'utf8');
  const rows = parse(raw, { columns: true, skip_empty_lines: true, trim: true });

  // First pass: create any teacher accounts and their cohorts.
  const cohortIdByName = {};
  for (const row of rows) {
    if (row.role === 'teacher') {
      const cleanEmail = row.email.trim().toLowerCase();
      const user = await createPerson(row);
      const cohort = await getOrCreateCohort(row.cohort, user.id);
      cohortIdByName[row.cohort] = cohort.id;
      const { error: profErr } = await supabase.from('profiles').upsert({
        id: user.id,
        full_name: row.full_name,
        role: 'teacher',
        cohort_id: cohort.id,
      });
      if (profErr) throw profErr;
      console.log(`✓ teacher  ${row.full_name} <${cleanEmail}>  cohort "${row.cohort}"`);
    }
  }

  // Second pass: students, attached to their cohort (created above or pre-existing).
  for (const row of rows) {
    if (row.role !== 'student') continue;
    const cleanEmail = row.email.trim().toLowerCase();
    let cohortId = cohortIdByName[row.cohort];
    if (!cohortId) {
      const cohort = await getOrCreateCohort(row.cohort, null);
      cohortId = cohort.id;
      cohortIdByName[row.cohort] = cohortId;
    }
    const user = await createPerson(row);
    const { error: profErr } = await supabase.from('profiles').upsert({
      id: user.id,
      full_name: row.full_name,
      role: 'student',
      cohort_id: cohortId,
    });
    if (profErr) throw profErr;
    console.log(`✓ student  ${row.full_name} <${cleanEmail}>  cohort "${row.cohort}"`);
  }

  console.log('\nDone. Everyone signs in at /login with their email and 6-digit code.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
