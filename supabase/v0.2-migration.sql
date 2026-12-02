-- ========================================================================
-- PhiVocab v0.2 incremental migration for existing Supabase projects
-- Run this once in the Supabase SQL Editor.
-- ========================================================================

-- 1. P0: prevent students from escalating role or changing cohort_id
drop policy if exists "a person updates their own profile" on profiles;

-- 2. P0: enforce cohort visibility on units
drop policy if exists "everyone signed in reads units" on units;
drop policy if exists "read units for my cohort" on units;
create policy "read units for my cohort"
  on units for select
  using (
    cohort_id is null
    or cohort_id = (select cohort_id from profiles where id = auth.uid())
    or is_teacher()
  );

-- 3. Tighten teacher unit insert/update/delete policies (and allow imported
--    units where created_by is null to be edited/deleted by teachers)
drop policy if exists "teachers create units" on units;
create policy "teachers create units"
  on units for insert
  with check (
    is_teacher()
    and (created_by is null or created_by = auth.uid())
    and (cohort_id is null or teaches_cohort(cohort_id))
  );

drop policy if exists "teachers update their own units" on units;
create policy "teachers update their own units"
  on units for update
  using (is_teacher() and (created_by = auth.uid() or created_by is null))
  with check (
    is_teacher()
    and (cohort_id is null or teaches_cohort(cohort_id))
  );

drop policy if exists "teachers delete their own units" on units;
create policy "teachers delete their own units"
  on units for delete
  using (is_teacher() and (created_by = auth.uid() or created_by is null));

-- 4. Unique cohort names (ignore if already unique)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'cohorts_name_key'
  ) then
    alter table cohorts add constraint cohorts_name_key unique (name);
  end if;
end $$;
