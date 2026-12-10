-- ========================================================================
-- Vocab Drill Platform — schema + row-level security (v0.2)
-- Run this once in the Supabase SQL editor on a fresh project.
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
  words jsonb not null default '[]',             -- [{id, pos, word, def, zh, ex, alt?}]
  blanks jsonb not null default '[]',            -- [{id, sentence, answer}]
  structure_pieces jsonb not null default '[]',  -- [string]
  structure_skeleton jsonb not null default '[]',-- [string]
  cohort_id uuid references cohorts(id) on delete set null, -- null = visible to all cohorts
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
  item_key text not null,             -- stable id from units.words[].id or units.blanks[].id
  history jsonb not null default '[]',-- last up to 5 (recall) or 3 (blank) booleans, oldest first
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

-- Profile rows are created by the provisioning script using the
-- service_role key; users cannot self-update role or cohort_id.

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
    and (created_by is null or created_by = auth.uid())
    and (cohort_id is null or teaches_cohort(cohort_id))
  );

create policy "teachers update their own units"
  on units for update
  using (is_teacher() and (created_by = auth.uid() or created_by is null))
  with check (
    is_teacher()
    and (cohort_id is null or teaches_cohort(cohort_id))
  );

create policy "teachers delete their own units"
  on units for delete
  using (is_teacher() and (created_by = auth.uid() or created_by is null));

-- ---------- progress ----------
create policy "a student reads their own progress"
  on progress for select
  using (user_id = auth.uid());

create policy "teachers read progress for their cohort's students"
  on progress for select
  using (
    is_teacher() and user_id in (
      select p.id from profiles p
      where p.cohort_id in (select id from cohorts where teacher_id = auth.uid())
    )
  );

-- ========================================================================
-- Server-side aggregation & attempt recording
-- ========================================================================

create or replace view cohort_progress
with (security_invoker = true)
as
select
  p.id as user_id,
  p.full_name,
  p.cohort_id,
  coalesce(totals.total_items, 0)::integer as total_items,
  coalesce(prog.attempted_count, 0)::integer as attempted_count,
  coalesce(prog.mastered_count, 0)::integer as mastered_count,
  prog.last_activity_at,
  case
    when coalesce(prog.attempted_count, 0) = 0 then null
    when coalesce(totals.total_items, 0) = 0 then 0
    else least(
      100,
      round((coalesce(prog.mastered_count, 0)::numeric / totals.total_items::numeric) * 100)::integer
    )
  end as mastery_pct
from profiles p
left join lateral (
  select coalesce(
    sum(
      (case when jsonb_typeof(u.words) = 'array' then jsonb_array_length(u.words) else 0 end) +
      (case when jsonb_typeof(u.blanks) = 'array' then jsonb_array_length(u.blanks) else 0 end)
    ),
    0
  )::integer as total_items
  from units u
  where u.cohort_id is null or u.cohort_id = p.cohort_id
) totals on true
left join lateral (
  select
    count(*)::integer as attempted_count,
    count(*) filter (where pr.mastered_at is not null)::integer as mastered_count,
    max(pr.updated_at) as last_activity_at
  from progress pr
  join units u on u.id = pr.unit_id
  where pr.user_id = p.id
    and (u.cohort_id is null or u.cohort_id = p.cohort_id)
    and (
      (pr.drill_type = 'recall' and exists (
        select 1
        from jsonb_array_elements(
          case when jsonb_typeof(u.words) = 'array' then u.words else '[]'::jsonb end
        ) as w
        where coalesce(nullif(w->>'id', ''), w->>'word') = pr.item_key
      ))
      or
      (pr.drill_type = 'blank' and exists (
        select 1
        from jsonb_array_elements(
          case when jsonb_typeof(u.blanks) = 'array' then u.blanks else '[]'::jsonb end
        ) as b
        where coalesce(nullif(b->>'id', ''), b->>'sentence') = pr.item_key
      ))
    )
) prog on true
where p.role = 'student';

grant select on cohort_progress to authenticated;

create or replace function record_attempt(
  p_unit_id text,
  p_drill_type text,
  p_item_key text,
  p_answer text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := now();
  v_answer text;
  v_unit units%rowtype;
  v_cohort_id uuid;
  v_role text;
  v_item jsonb;
  v_ok boolean;
  v_prev_history jsonb := '[]'::jsonb;
  v_prev_updated_at timestamptz;
  v_elapsed_ms integer;
  v_retry_ms integer;
  v_required integer;
  v_new_history jsonb;
  v_mastered boolean;
  v_mastered_at timestamptz;
  v_updated_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_drill_type not in ('recall', 'blank') then
    raise exception 'Invalid drill_type.' using errcode = '22023';
  end if;

  v_answer := lower(regexp_replace(btrim(coalesce(p_answer, '')), '\s+', ' ', 'g'));
  if v_answer = '' then
    raise exception 'Answer cannot be empty.' using errcode = '22023';
  end if;

  select * into v_unit from units where id = p_unit_id;
  if not found then
    raise exception 'Unit not found.' using errcode = 'P0002';
  end if;

  select cohort_id, role into v_cohort_id, v_role from profiles where id = v_user_id;
  if not found then
    raise exception 'Profile not found.' using errcode = '42501';
  end if;

  if not (
    v_unit.cohort_id is null
    or v_unit.cohort_id = v_cohort_id
    or v_role = 'teacher'
  ) then
    raise exception 'You do not have access to this unit.' using errcode = '42501';
  end if;

  if p_drill_type = 'recall' then
    select elem into v_item
    from jsonb_array_elements(
      case when jsonb_typeof(v_unit.words) = 'array' then v_unit.words else '[]'::jsonb end
    ) as elem
    where coalesce(nullif(elem->>'id', ''), elem->>'word') = p_item_key
    limit 1;

    if v_item is null then
      raise exception 'Item not found in unit.' using errcode = 'P0002';
    end if;

    v_ok := (
      v_answer = lower(regexp_replace(btrim(coalesce(v_item->>'word', '')), '\s+', ' ', 'g'))
      or exists (
        select 1
        from jsonb_array_elements_text(
          case when jsonb_typeof(v_item->'alt') = 'array' then v_item->'alt' else '[]'::jsonb end
        ) as alt_val
        where btrim(alt_val) <> ''
          and v_answer = lower(regexp_replace(btrim(alt_val), '\s+', ' ', 'g'))
      )
    );
  else
    select elem into v_item
    from jsonb_array_elements(
      case when jsonb_typeof(v_unit.blanks) = 'array' then v_unit.blanks else '[]'::jsonb end
    ) as elem
    where coalesce(nullif(elem->>'id', ''), elem->>'sentence') = p_item_key
    limit 1;

    if v_item is null then
      raise exception 'Item not found in unit.' using errcode = 'P0002';
    end if;

    v_ok := (
      v_answer = lower(regexp_replace(btrim(coalesce(v_item->>'answer', '')), '\s+', ' ', 'g'))
    );
  end if;

  select history, updated_at
  into v_prev_history, v_prev_updated_at
  from progress
  where user_id = v_user_id
    and unit_id = p_unit_id
    and drill_type = p_drill_type
    and item_key = p_item_key
  for update;

  if found and p_drill_type = 'recall' and v_prev_updated_at is not null then
    v_elapsed_ms := floor(extract(epoch from (v_now - v_prev_updated_at)) * 1000)::integer;
    if v_elapsed_ms < 20000 then
      v_retry_ms := greatest(1, 20000 - v_elapsed_ms);
      raise exception 'COOLDOWN_ACTIVE:%:%', v_retry_ms, v_prev_updated_at using errcode = 'P0001';
    end if;
  end if;

  if v_prev_history is null or jsonb_typeof(v_prev_history) <> 'array' then
    v_prev_history := '[]'::jsonb;
  end if;

  v_required := case when p_drill_type = 'blank' then 3 else 5 end;

  select coalesce(jsonb_agg(val order by ord), '[]'::jsonb)
  into v_new_history
  from (
    select val, ord
    from (
      select val, ord
      from jsonb_array_elements(v_prev_history) with ordinality as t(val, ord)
      union all
      select to_jsonb(v_ok), jsonb_array_length(v_prev_history) + 1
    ) combined
    order by ord desc
    limit v_required
  ) tail;

  v_mastered := (
    jsonb_array_length(v_new_history) = v_required
    and not exists (
      select 1
      from jsonb_array_elements(v_new_history) as e(val)
      where e.val <> 'true'::jsonb
    )
  );
  v_mastered_at := case when v_mastered then v_now else null end;

  insert into progress (user_id, unit_id, drill_type, item_key, history, mastered_at, updated_at)
  values (v_user_id, p_unit_id, p_drill_type, p_item_key, v_new_history, v_mastered_at, v_now)
  on conflict (user_id, unit_id, drill_type, item_key)
  do update set
    history = excluded.history,
    mastered_at = excluded.mastered_at,
    updated_at = excluded.updated_at
  returning updated_at, mastered_at into v_updated_at, v_mastered_at;

  return jsonb_build_object(
    'ok', v_ok,
    'history', v_new_history,
    'mastered_at', v_mastered_at,
    'updated_at', v_updated_at,
    'server_now', v_now
  );
end;
$$;

revoke all on function record_attempt(text, text, text, text) from public;
grant execute on function record_attempt(text, text, text, text) to authenticated;
