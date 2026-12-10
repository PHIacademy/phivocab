### Phase 2 — Data Integrity & Server Enforcement
1. **Key `progress.item_key` by stable item IDs** (instead of word/sentence strings) so edits in [app/dashboard/units/new/page.js](file:///d:/PhiVocab/app/dashboard/units/new/page.js) don't orphan student progress.
2. **Server-side dashboard aggregation (`cohort_progress` view/RPC)** so [app/dashboard/page.js](file:///d:/PhiVocab/app/dashboard/page.js) loads cohort mastery percentages in one aggregated query and only fetches item rows for the selected student.
3. **Server-enforced attempt recording (`record_attempt` RPC or Route Handler)** to replace direct client `progress` writes in [app/drill/page.js](file:///d:/PhiVocab/app/drill/page.js#L74-L96) and enforce the 20s Recall cooldown and `mastered_at` server-side.

---

### Phase 3 — Polish & Maintenance
1. **Replace `window.confirm()` dialogs** in [app/dashboard/units/page.js](file:///d:/PhiVocab/app/dashboard/units/page.js#L29-L31) and [app/dashboard/units/new/page.js](file:///d:/PhiVocab/app/dashboard/units/new/page.js#L148) with in-app modal/inline confirmations.
2. **Split `supabaseAdmin()` into `lib/supabaseAdmin.js`** with `import 'server-only'` (install `server-only` in [package.json](file:///d:/PhiVocab/package.json), currently `supabaseAdmin()` is still inside [lib/supabaseServer.js](file:///d:/PhiVocab/lib/supabaseServer.js#L42-L51)).
3. **Schema cleanups ([supabase/schema.sql](file:///d:/PhiVocab/supabase/schema.sql) + migration):** add `units.archived`, add `updated_at` DB triggers on `units` and `progress`, rename `"order"` → `sort_order`, and add `on delete set null` `ALTER TABLE` rules to [supabase/v0.2-migration.sql](file:///d:/PhiVocab/supabase/v0.2-migration.sql).
4. **Upgrade dependencies & cookie API:** move `get`/`set`/`remove` cookie adapters in [middleware.js](file:///d:/PhiVocab/middleware.js#L24-L36), [lib/supabaseServer.js](file:///d:/PhiVocab/lib/supabaseServer.js#L20-L36), and [app/auth/callback/route.js](file:///d:/PhiVocab/app/auth/callback/route.js#L42-L48) to `getAll`/`setAll`, and upgrade `@supabase/ssr` / Next.js.
5. **Optional UI polish:** desktop split layout on Student Home ([app/drill/page.js](file:///d:/PhiVocab/app/drill/page.js)), manual Light / Dark / Auto theme toggle (building on `:root[data-theme='dark']` in [app/globals.css](file:///d:/PhiVocab/app/globals.css#L46-L64)), and `aria-label` on `ReviewBlanks` inputs in [app/UnitDrill.js](file:///d:/PhiVocab/app/UnitDrill.js#L903-L909).

---

### Phase 4 — New Features
1. **Student last login time on Teacher Dashboard student cards ([app/dashboard/page.js](file:///d:/PhiVocab/app/dashboard/page.js#L180-L219)):**
   - Display each student's last login timestamp (e.g., `"Last login: Dec 10, 10:06"` or `"Never signed in"`) on their `.pv-card` button in the cohort roster alongside `% mastered`.
   - **Implementation note:** [supabase/schema.sql](file:///d:/PhiVocab/supabase/schema.sql#L15-L21) (`profiles`) does not currently store login timestamps (`last_sign_in_at` lives in `auth.users`, which isn't readable from [lib/supabaseBrowser.js](file:///d:/PhiVocab/lib/supabaseBrowser.js)), so this will require either:
     - A teacher-gated Postgres RPC (reading `auth.users.last_sign_in_at` via `security definer` checked with `is_teacher() and teaches_cohort(target_cohort)`), or
     - A server Route Handler using `supabaseAdmin()`, or
     - Adding `profiles.last_login_at` updated on login/callback/auth trigger.
2. **Photo-upload unit auto-fill (Version B):** parse reading passage / vocabulary photos into the 4-tab builder schema in [app/dashboard/units/new/page.js](file:///d:/PhiVocab/app/dashboard/units/new/page.js).
3. **Cohort progress CSV export:** export per-cohort student mastery/activity from [app/dashboard/page.js](file:///d:/PhiVocab/app/dashboard/page.js).

Would you like me to save this updated roadmap into the repo (e.g., a `ROADMAP.md` or handover file) or start implementing any phase?