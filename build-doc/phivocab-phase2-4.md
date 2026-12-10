### Phase 2 — Data Integrity & Server Enforcement

1. **Key `progress.item_key` by stable item IDs (instead of text)**
   - **Current state:** In [app/drill/page.js](file:///d:/PhiVocab/app/drill/page.js#L58-L96), [app/UnitDrill.js](file:///d:/PhiVocab/app/UnitDrill.js#L80-L81), and [app/dashboard/page.js](file:///d:/PhiVocab/app/dashboard/page.js#L265-L284), `progress.item_key` stores the English word (for `recall`) or full sentence string (for `blank`).
   - **Why change it:** Fixing a typo in a word or blank sentence in [app/dashboard/units/new/page.js](file:///d:/PhiVocab/app/dashboard/units/new/page.js) changes `item_key`, which orphans students' existing mastery/streak rows for that item.
   - **Target:** Give each word and blank a stable `id` (e.g. UUID or immutable item slug) on save/import, migrate existing `progress.item_key` rows, and key `progress` on that `id`.

2. **Server-side dashboard aggregation (`cohort_progress` view / RPC)**
   - **Current state:** [app/dashboard/page.js](file:///d:/PhiVocab/app/dashboard/page.js#L14-L31) downloads **all** `progress` rows for every student in the active cohort in 1,000-row pages (`fetchAllProgressForUsers`) and computes `% mastered` in the browser.
   - **Why change it:** As units and student attempts grow, pulling every student's full `progress` table on cohort load gets slow.
   - **Target:** Query a Postgres view or RPC (e.g., `cohort_progress(user_id, unit_id, drill_type, mastered, total)`) to render the cohort roster percentages in one aggregated query, and fetch per-item `progress` rows only when a teacher clicks a specific student.

3. **Move attempt recording & cooldown enforcement to the server (`record_attempt` RPC or Route Handler)**
   - **Current state:** [supabase/schema.sql](file:///d:/PhiVocab/supabase/schema.sql#L145-L148) gives students `for all` RLS on `progress`, and [app/drill/page.js](file:///d:/PhiVocab/app/drill/page.js#L74-L96) writes `history`, `mastered_at`, and `updated_at` directly from the browser. The 20s Recall cooldown is only enforced in [app/UnitDrill.js](file:///d:/PhiVocab/app/UnitDrill.js#L487-L491).
   - **Why change it:** A student using the browser console can overwrite their own `mastered_at` or bypass the 20s cooldown.
   - **Target:** Replace direct client `progress` writes with a server Route Handler or `security definer` Postgres RPC (`record_attempt`) that validates the answer/cooldown server-side, updates `history` / `mastered_at`, and uses server time (`now()`).

---

### Phase 3 — Polish & Maintenance

1. **Replace `window.confirm()` dialogs with in-app modals**
   - **Current state:** [app/dashboard/units/page.js](file:///d:/PhiVocab/app/dashboard/units/page.js#L29-L31) (unit delete) and [app/dashboard/units/new/page.js](file:///d:/PhiVocab/app/dashboard/units/new/page.js#L148) (unsaved-changes leave prompt) use `window.confirm()`, which can be suppressed or look inconsistent inside embedded/webview panes and mobile browsers.
   - **Target:** Custom inline or modal confirmation dialogs styled with `.pv-card` / `.pv-btn`.

2. **Split `supabaseAdmin` with `server-only`**
   - **Current state:** `supabaseAdmin()` lives inside [lib/supabaseServer.js](file:///d:/PhiVocab/lib/supabaseServer.js#L42-L51) alongside `supabaseServer()`, and `server-only` is not in [package.json](file:///d:/PhiVocab/package.json).
   - **Target:** Install `server-only` and move `supabaseAdmin()` into its own `lib/supabaseAdmin.js` with `import 'server-only';` so any accidental Client Component import fails the build immediately.

3. **Schema cleanups (`supabase/schema.sql` + migration)**
   - **`units.archived` boolean:** Archive units from the teacher list instead of hard-deleting (`on delete cascade` permanently erases all student `progress` for that unit).
   - **`updated_at` DB triggers:** Auto-update `units.updated_at` and `progress.updated_at` in Postgres rather than trusting client `new Date().toISOString()`.
   - **Rename `"order"` → `sort_order`:** Avoid quoting the SQL reserved keyword `order` in queries and schema.
   - **Backfill `on delete set null` constraints into migration SQL:** [supabase/schema.sql](file:///d:/PhiVocab/supabase/schema.sql#L10-L38) already has `on delete set null` on `profiles.cohort_id`, `cohorts.teacher_id`, and `units.created_by`, while [supabase/v0.2-migration.sql](file:///d:/PhiVocab/supabase/v0.2-migration.sql) does not yet include those `ALTER TABLE` rules for older DBs.

4. **Dependency & cookie API upgrade**
   - **Current state:** [package.json](file:///d:/PhiVocab/package.json) uses `next` `14.2.35` and `@supabase/ssr` `^0.5.2`, and [middleware.js](file:///d:/PhiVocab/middleware.js#L24-L36), [lib/supabaseServer.js](file:///d:/PhiVocab/lib/supabaseServer.js#L20-L36), and [app/auth/callback/route.js](file:///d:/PhiVocab/app/auth/callback/route.js#L42-L48) use the deprecated `get` / `set` / `remove` cookie callbacks.
   - **Target:** Migrate cookie adapters to `getAll` / `setAll` and upgrade Next.js / `@supabase/ssr` (accounting for async `cookies()` if moving to Next 15+).

5. **Optional UI polish**
   - Desktop split layout on Student Home ([app/drill/page.js](file:///d:/PhiVocab/app/drill/page.js)) and a manual Light / Dark / Auto theme toggle (the `:root[data-theme='dark']` CSS hook is already in [app/globals.css](file:///d:/PhiVocab/app/globals.css#L46-L64)).
   - *(Minor carryover from review: add `aria-label` to `ReviewBlanks` inputs in [app/UnitDrill.js](file:///d:/PhiVocab/app/UnitDrill.js#L903-L909) and a text-edit warning in the builder if Phase 2 stable item IDs aren't done yet.)*

*(After Phase 3, **Phase 4** in your handover note is new features: photo-upload unit auto-fill and cohort progress CSV export.)*