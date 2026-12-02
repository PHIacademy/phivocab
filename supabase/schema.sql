-- ========================================================================
-- Vocab Drill Platform — schema + row-level security
-- Run this once in the Supabase SQL editor on a FRESH project.
-- (Existing project? run migration-001-security-and-integrity.sql instead.)
-- ========================================================================

-- ---------- cohorts (classes / levels) ----------
create table cohorts (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,          -- e.g. "B1 Tuesday", "B2 Advanced"
  teacher_id uuid references auth.users(id) on delete set null,
  created_at timestamptz default now()
);

-- ---------- profiles (one row per person, mirrors auth.users) ----------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('student','teacher')),
  cohort_id uuid references cohorts(id) on delete set null,
  created_at timestamptz default now()
);

-- ---------- units (vocab drill content) ----------
create table units (
  id text primary key,                -- e.g. "unit-1" (human-chosen slug)
  title text not null,
  eyebrow text,
  summary text,
  "order" integer default 0,
  zh_gloss text,
  struct_note text,
  passage text,                                  -- the full original reading passage
  words jsonb not null default '[]',             -- [{pos, word, def, zh, ex, alt?}]
  blanks jsonb not null default '[]',            -- [{sentence, answer}]
  structure_pieces jsonb not null default '[]',  -- [string]
  structure_skeleton jsonb not null default '[]',-- [string]
  cohort_id uuid references cohorts(id),         -- null = visible to all cohorts
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ---------- progress (replaces localStorage mastery tracking) ----------
create table progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  unit_id text not null references units(id) on delete cascade,
  drill_type text not null check (drill_type in ('recall','blank')),
  item_key text not null,             -- the word (recall) or sentence (blank)
  history jsonb not null default '[]',-- last N booleans, oldest first (N=5 recall, 3 blank)
  mastered_at timestamptz,
  updated_at timestamptz default now(),
  unique (user_id, unit_id, drill_type, item_key)
);

create index progress_user_unit_idx on progress(user_id, unit_id);
create index profiles_cohort_idx on profiles(cohort_id);
create index units_cohort_idx on units(cohort_id);

-- ========================================================================
-- Row-level security
-- ========================================================================

alter table cohorts enable row level security;
alter table profiles enable row level security;
alter table units enable row level security;
alter table progress enable row level security;

-- Helper: is the current user a teacher, and which cohort(s) do they teach?
-- SECURITY DEFINER is required here: these functions query profiles/cohorts,
-- tables that have RLS policies which call these same functions — without
-- SECURITY DEFINER that's infinite recursion (Postgres error 54001, "stack
-- depth limit exceeded"). Running as the function owner bypasses RLS for
-- the query inside the function body, breaking the cycle.
create or replace function is_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from profiles where id = auth.uid() and role = 'teacher'
  );
$$;

create or replace function teaches_cohort(target_cohort uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from cohorts where id = target_cohort and teacher_id = auth.uid()
  );
$$;

-- ---------- cohorts ----------
create policy "teachers manage their own cohorts"
  on cohorts for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

create policy "students read their own cohort"
  on cohorts for select
  using (id = (select cohort_id from profiles where id = auth.uid()));

-- ---------- profiles ----------
create policy "a person reads their own profile"
  on profiles for select
  using (id = auth.uid());

create policy "teachers read profiles in their cohort"
  on profiles for select
  using (is_teacher() and teaches_cohort(cohort_id));

-- Profile rows are created AND changed only by the provisioning script using
-- the service_role key, which bypasses RLS. There is deliberately NO update
-- policy: otherwise a student could set their own role to 'teacher'.

-- ---------- units ----------
create policy "read units for my cohort"
  on units for select
  using (
    cohort_id is null
    or cohort_id = (select cohort_id from profiles where id = auth.uid())
    or is_teacher()
  );

create policy "teachers create units"
  on units for insert
  with check (
    is_teacher()
    and created_by = auth.uid()
    and (cohort_id is null or teaches_cohort(cohort_id))
  );

-- Units with no owner (imported without createdBy) are editable by any teacher.
create policy "teachers update their own units"
  on units for update
  using (is_teacher() and (created_by = auth.uid() or created_by is null))
  with check (
    is_teacher()
    and (created_by = auth.uid() or created_by is null)
    and (cohort_id is null or teaches_cohort(cohort_id))
  );

create policy "teachers delete their own units"
  on units for delete
  using (is_teacher() and (created_by = auth.uid() or created_by is null));

-- ---------- progress ----------
create policy "a student manages their own progress"
  on progress for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "teachers read progress for their cohort's students"
  on progress for select
  using (
    is_teacher() and user_id in (
      select p.id from profiles p
      where p.cohort_id in (select id from cohorts where teacher_id = auth.uid())
    )
  );

-- ---------- dashboard aggregate ----------
-- One row per student (attempted / mastered item counts). SECURITY INVOKER, so
-- the caller's RLS applies and a teacher only sees their own cohorts.
create or replace function cohort_mastery(target_cohort uuid)
returns table (user_id uuid, attempted bigint, mastered bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select p.user_id,
         count(*)                                    as attempted,
         count(*) filter (where p.mastered_at is not null) as mastered
  from progress p
  where p.user_id in (
    select id from profiles where cohort_id = target_cohort and role = 'student'
  )
  group by p.user_id;
$$;
