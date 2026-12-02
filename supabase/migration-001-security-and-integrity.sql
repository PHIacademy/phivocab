-- ========================================================================
-- Migration 001 — security + integrity fixes (run ONCE on an existing project)
--
-- Fresh installs: do NOT run this, run schema.sql instead (it already
-- contains everything below). This file also supersedes
-- fix-rls-recursion.sql, which can be deleted.
--
-- BEFORE RUNNING: the unique constraint on cohorts.name fails if two cohorts
-- already share a name. Check with:
--   select name, count(*) from cohorts group by name having count(*) > 1;
-- ========================================================================

begin;

-- 1.1  Students could promote themselves (role='teacher') or switch cohort
--      through this policy. Profiles are only written by the service-role
--      provisioning script, so ordinary users need no UPDATE right at all.
drop policy if exists "a person updates their own profile" on profiles;

-- 1.2  Enforce units.cohort_id (null = everyone, otherwise that cohort only).
drop policy if exists "everyone signed in reads units" on units;
drop policy if exists "read units for my cohort" on units;
create policy "read units for my cohort"
  on units for select
  using (
    cohort_id is null
    or cohort_id = (select cohort_id from profiles where id = auth.uid())
    or is_teacher()
  );

-- 1.4  Teachers can only create units owned by themselves, and only assign
--      them to cohorts they teach. Units with no owner (imported without
--      createdBy) can be edited/deleted by any teacher.
drop policy if exists "teachers create units" on units;
create policy "teachers create units"
  on units for insert
  with check (
    is_teacher()
    and created_by = auth.uid()
    and (cohort_id is null or teaches_cohort(cohort_id))
  );

drop policy if exists "teachers update their own units" on units;
create policy "teachers update their own units"
  on units for update
  using (is_teacher() and (created_by = auth.uid() or created_by is null))
  with check (
    is_teacher()
    and (created_by = auth.uid() or created_by is null)
    and (cohort_id is null or teaches_cohort(cohort_id))
  );

drop policy if exists "teachers delete their own units" on units;
create policy "teachers delete their own units"
  on units for delete
  using (is_teacher() and (created_by = auth.uid() or created_by is null));

-- Schema suggestions: cohort names unique (provision.js looks cohorts up by
-- name) and deleting a cohort/teacher/unit owner no longer fails.
alter table cohorts add constraint cohorts_name_key unique (name);

alter table profiles
  drop constraint if exists profiles_cohort_id_fkey,
  add constraint profiles_cohort_id_fkey
    foreign key (cohort_id) references cohorts(id) on delete set null;

alter table cohorts
  drop constraint if exists cohorts_teacher_id_fkey,
  add constraint cohorts_teacher_id_fkey
    foreign key (teacher_id) references auth.users(id) on delete set null;

alter table units
  drop constraint if exists units_created_by_fkey,
  add constraint units_created_by_fkey
    foreign key (created_by) references auth.users(id) on delete set null;

comment on column progress.history is
  'Last N booleans, oldest first. N = 5 for recall, 3 for blank (see lib/mastery.js).';

-- Dashboard: one aggregated row per student instead of pulling every
-- progress row to the browser (PostgREST caps responses at 1000 rows).
-- SECURITY INVOKER (default): the caller's RLS still applies, so a teacher
-- only ever sees their own cohorts' students.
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

commit;
