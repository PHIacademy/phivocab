# PhiVocab – Code Review & Improvement List

Reviewed: all 24 Project docs (including `lib/supabaseServer.js` and `lib/supabaseBrowser.js`, added in the second pass).
`middleware.js` was added later and is covered in section 7.
Method: reading only. The app was not run, so each item is a finding from the code, not a reproduced failure.

Severity: **P0** fix before real students use it · **P1** bug or classroom blocker · **P2** improvement.

---

## Summary

| # | Sev | Area | Issue |
|---|-----|------|-------|
| 1 | P0 | RLS | Students can set `role='teacher'` or change `cohort_id` on their own profile |
| 2 | P0 | RLS | Cohort-restricted units are visible to every signed-in user |
| 3 | P0 | Auth | Open redirect via `next` in `/auth/callback`; failed code exchange is ignored |
| 4 | P1 | Auth UX | Magic links (PKCE) fail when opened in a different browser or in-app browser |
| 5 | P1 | Units | "New unit" silently overwrites an existing unit with the same id |
| 6 | P1 | Units | Delete reports success even when RLS blocked it, and cascades away all progress |
| 7 | P1 | Drill | A just-mastered recall word can reappear (stale closure) |
| 8 | P1 | Drill | Fill-in-blank feedback disappears after 0.8s; double-click double-records |
| 9 | P1 | Dashboard | "% mastered" is mastered ÷ attempted, not ÷ total items |
| 10 | P1 | Dashboard | Progress query silently truncates at 1,000 rows |
| 11 | P1 | Scripts | `listUsers()` not paginated, emails compared case-sensitively, errors unchecked |
| 12 | P1 | Docs | README provisioning command doesn't run; example CSV is git-ignored |
| 13 | P1 | Units | Units imported without `createdBy` can't be edited; edit page can hang on "Loading…" |
| 14 | P1 | Content | Chinese → English prompts accept one exact answer only; some glosses are wrong |
| 15 | P1 | Data | Progress is keyed to item text, so edits orphan progress and duplicates collide |
| M | P1 | Middleware | No role check (students can open `/dashboard`), `getSession()` used as the gate, `/` not in matcher, `next` ignored (section 7) |
| 16 | P2 | Security | Progress rows are client-writable (mastery can be faked) |
| 17 | P2 | Lib | `supabaseAdmin` and `supabaseBrowser` patterns, stale comments, no env validation |
| 18 | P2 | Everything else | See sections 3–6 |

---

## 1. P0 – Security and data integrity

### 1.1 Privilege escalation through the `profiles` update policy
`schema.sql` has `"a person updates their own profile"` with `using (id = auth.uid())` and no `with check` or column restriction. Any student can run `supabase.from('profiles').update({ role: 'teacher' })` from the browser console. After that `is_teacher()` is true, so they can insert units. They can also change their own `cohort_id`.
Profiles are written only by the service-role provisioning script, so users don't need update rights at all.

```sql
drop policy "a person updates their own profile" on profiles;
```

If you later want users to edit their own name, add a policy that checks `role` and `cohort_id` are unchanged, or grant column-level `UPDATE (full_name)` only.

### 1.2 Cohort-restricted units are visible to everyone
The policy `"everyone signed in reads units"` is `auth.uid() is not null`, so `units.cohort_id` is never enforced. The schema comment says "null = visible to all cohorts". The student unit list at `/drill` shows every unit.

```sql
drop policy "everyone signed in reads units" on units;
create policy "read units for my cohort" on units for select using (
  cohort_id is null
  or cohort_id = (select cohort_id from profiles where id = auth.uid())
  or is_teacher()
);
```

Do 1.1 first. Otherwise a student can become a teacher and read everything anyway.

### 1.3 `/auth/callback` problems
- **Open redirect:** `${origin}${next}` with `next=@evil.com` gives `https://app.vercel.app@evil.com`, which resolves to evil.com.
  ```js
  const rawNext = searchParams.get('next') || '/drill';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/drill';
  ```
- **Failed exchange is ignored:** `exchangeCodeForSession` returns `{ error }`, which is never read. An expired or reused link silently sends the user to `/drill`. Redirect to `/login?error=link_expired` instead.
- **Service-role use is probably unnecessary now:** the callback uses `supabaseAdmin()` to read the role, citing a race. With the RLS recursion fixed, reading with the user's own client should work and avoids widening what the service key is used for.

### 1.4 Other RLS gaps (lower risk)
- `"teachers create units"` doesn't check `created_by = auth.uid()`, so a teacher can create units attributed to someone else.
- A teacher can assign a unit to any `cohort_id`, not only their own. Use `teaches_cohort(cohort_id)` in the insert and update checks.
- `"a student manages their own progress"` is `for all`, so students can write any `history` and `mastered_at` directly (P2, see 3.7).
- `supabase/fix-rls-recursion.sql` is now redundant, because `schema.sql` already has `security definer`. Say so in the README, or delete it, so nobody runs the two in a confusing order.

---

## 2. P1 – Bugs and blockers

### 2.1 Auth: magic links will fail for some students (PKCE)
`@supabase/ssr` uses PKCE. The code verifier is stored in the browser that requested the link, so opening the email in a different browser, in Gmail or WeChat's in-app browser, or on another device fails with "code verifier not found". For 30 students this will happen on day one.
Fix: switch to the 6-digit email code. Use `signInWithOtp` (same call), add `{{ .Token }}` to the Supabase email template, and show a code field that calls `verifyOtp({ email, token, type: 'email' })`.
Smaller issue: the login error reveals whether an email is registered. That's acceptable for a school, but note it.

### 2.2 Unit builder (`dashboard/units/new/page.js`)
- **Create overwrites:** the builder uses `upsert` even for new units. Reusing a slug such as `unit-1` silently replaces it. Use `insert` when `!editId` and `update` when editing, and show "id already exists".
- **Edit page can hang:** if the unit isn't found or the query errors, `data` is null and `loaded` never becomes true, so the page shows "Loading…" forever.
- **No validation:** it doesn't check that each blank sentence contains `______`, that words are unique, or that there is at least one chunk. The drill only replaces the first `______`.
- **Edit overwrites `created_by`:** saving sets `created_by` to the current user, which is only safe because the update policy already requires ownership.
- **Errors ignored:** the cohorts query and the unit fetch ignore `error`.
- **No unsaved-changes warning.**

### 2.3 Units list (`dashboard/units/page.js`)
- `remove()` ignores the result. If RLS blocks the delete (0 rows), the UI still removes the card and the unit reappears on reload. Check `error` and the affected row count (`.select()` after delete).
- `on delete cascade` on `progress.unit_id` wipes every student's progress for that unit. The confirm text should say so, or offer "Archive" (an `archived` boolean) instead.
- Units imported without `createdBy` are un-editable and un-deletable by every teacher. Either allow all teachers to manage units, or allow update where `created_by is null`.

### 2.4 Drill logic (`UnitDrill.js`, `drill/page.js`)
- **Stale closure in `RecallDeck.check()`:** the 800 ms `setTimeout` uses the `histFor` captured before the new attempt was saved. The word that was just mastered still counts as unmastered, stays in the deck and reappears. Filter out the current word explicitly, or compute from the `newHist` you already have.
- **Blank feedback is too short:** `checkAll` shows results, then after 800 ms clears them and loads the next batch. Students barely see the correct answers. Show results, add a "Next 10" button, and let the student advance when ready.
- **Double submit:** "Check all" has no disabled or in-flight state. A double-click records every attempt twice and can falsely advance the streak.
- **Skipped blanks:** empty answers aren't recorded and are dropped from the round. This is probably intended, but say so in the UI ("N skipped").
- **Save errors ignored:** `recordAttempt` doesn't check the upsert result. A failed save looks like success, and the local state diverges from the server. Check `error`, show a banner, and don't update local state.
- **Hint logic:** blank placeholder hints disappear as soon as the student types, which is fine. But the hint length depends on the streak, which resets on a wrong answer. This is a reasonable design, so just document it.
- **`BlankDrill` effect:** the effect depends on `[blanks]`. If `unit.blanks` were ever null, `blanks = unit.blanks || []` would create a new array every render and loop. The schema has `not null default '[]'`, so it's safe today, but memoize or default outside the render.
- **`RecallDeck` effects:** they don't list all dependencies, and the 500 ms `setInterval` re-renders the component forever even with no cooldown. Only tick while a cooldown is active.
- **Date comparison:** `r.updated_at > latest` compares ISO strings. The client writes `…Z`, Postgres returns `+00:00`, so the ordering can be wrong. Use `new Date(x).getTime()`.

### 2.5 Dashboard (`dashboard/page.js`)
- **Misleading percentage:** `masteryPct = mastered / rows.length`, where `rows` are only attempted items. 2 of 2 attempted = "100% mastered". Compute against the total words plus blanks of the units visible to that student (fetch the units, or add a view).
- **1,000-row cap:** `supabase.from('progress').select('*').in('user_id', ids)` returns at most 1,000 rows by default. 30 students × ~55 items × several units will exceed it. Truncation is silent. Create a SQL view or RPC that returns one aggregated row per student and unit, and fetch details only for the selected student.
- **Readability:** detail shows the unit id instead of the title, and "Still working on" prints entire blank sentences for blank items. Show the answer word and the unit title.
- **Debug output:** remove the `console.log` calls that print session and profile data.
- **No role guard:** a student who visits `/dashboard` sees an empty page instead of being redirected. Middleware doesn't check roles either (section 7).
- **Stale async results:** quickly switching cohorts can show the previous cohort's response. Guard with an `active` flag like the first effect does.

### 2.6 Scripts (`provision.js`, `import-unit.js`)
- **`auth.admin.listUsers()` is paginated** (default 50). Beyond 50 users, the "already exists" lookup fails and the script throws, contradicting the README ("existing people are skipped"). Page through, or catch the `email_exists` error code.
- **Emails compared case-sensitively** with `u.email === row.email`. Supabase stores lowercase, so `Chan@Example.com` in the CSV never matches. Lowercase and trim the CSV email.
- **Profile upsert errors aren't checked**, so a failed profile write prints a ✓.
- **`createPerson(row, cohortId)`** has an unused second parameter.
- **Cohort names aren't unique** in the schema, yet `maybeSingle()` errors if two rows match. Add `unique (name)`.
- **Teacher in several cohorts:** the teacher's profile `cohort_id` is overwritten by the last row. This is fine for teachers (they use `cohorts.teacher_id`), but worth documenting.
- **`import-unit.js`:** it has the same `listUsers` pagination problem, and the cohort name is matched by exact text.
- **`package.json`:** only `provision` has an npm script. Add `import-unit`.

### 2.7 README and repo hygiene
- **The provisioning command can't work:**
  ```
  export SUPABASE_URL=... \
  export SUPABASE_SERVICE_ROLE_KEY=... \
  node scripts/provision.js scripts/roster.example.csv
  ```
  The `\` joins this into one `export` command, so the script never runs. Put each on its own line, or prefix the variables on the `node` line.
- **Missing example file:** `.gitignore` excludes `scripts/roster.example.csv`, but the README tells people to edit it. Commit a dummy `roster.example.csv` and ignore real rosters (`roster*.csv` with a `!roster.example.csv` exception). Names and emails of students are personal data.
- **Out of date:** the README says "5-in-a-row" for everything (blanks use 3), doesn't document `import-unit.js` or `fix-rls-recursion.sql`, and says "students → `/drill`" while the callback also honours `next`.
- **Gmail SMTP:** workable for a class (about 500/day), but consider a dedicated sender such as Resend or SES with SPF/DKIM, because magic-link emails from a personal Gmail may land in spam.
- **Dependency age:** `@supabase/ssr ^0.5.x` uses the deprecated `get/set/remove` cookie API (newer versions use `getAll/setAll`), and Next 14 is behind current releases. Plan an upgrade (`cookies()` becomes async in Next 15).

### 2.7a Content (`scripts/units/unit-1.json`)
- **Single-answer recall:** the Chinese → English drill marks anything but the exact word wrong. Many glosses have several valid English answers: 要求 (request / require / demand), 促進 (promote / boost / encourage), 現場 (on the spot / live), 開始 (begin / start / kick off). Show the part of speech and first letter, or the English definition as a second cue, and consider an optional `alt` list per word.
- **Gloss quality:** `foreign nationals` → "外來民族" should be 外國公民 / 外籍人士. `kick off` → "開始（全世界）" leaks passage context. `expressiveness` → "表現" and `upon` → "緊接著" are ambiguous on their own.
- **`summary` says "31 words"** but the file has 30.
- **`neither...nor` blank** has two gaps (`______ they ______ their parents…`) but only the first is replaced by the display character, and the answer must be typed as one string. Split into two blanks, or accept either order.
- **Inflected answers:** `kicked off`, `residing`, `conveyed` are fine, but the recall list uses base forms. Make that a deliberate choice.

### 2.8 Data model: progress keyed to text
`progress.item_key` is the word (recall) or the whole sentence (blank). Fixing a typo in a unit orphans that item's progress, and duplicate words or sentences collide on the unique key. Give each word and blank a stable `id` (a slug or uuid) when saved, and key progress on that. If you keep text keys, warn in the builder that editing a word or sentence resets progress.

---

## 3. P2 – `lib/` review (new)

1. **`supabaseServer.js` comments are stale:** it refers to `middleware.js` refreshing the cookie, which I can't verify, and to a "teacher dashboard's account-creation route", which doesn't exist in the repo. Update or remove them.
2. **No `server-only` guard:** add `import 'server-only';` (after `npm i server-only`) at the top of `supabaseServer.js`. Then a stray client import of `supabaseAdmin()` fails the build instead of risking the service key in a browser bundle.
3. **`require` inside `supabaseAdmin()`:** use a top-level `import { createClient } from '@supabase/supabase-js'`. It is cleaner and tree-shakeable.
4. **Split admin and cookie clients:** put `supabaseAdmin` in its own file (e.g. `lib/supabaseAdmin.js`) so importing the cookie-based client never pulls in the service-role code path.
5. **`supabaseBrowser()` creates a client on every call.** Pages do `useRef(supabaseBrowser()).current`, which still calls it on every render. `createBrowserClient` is a singleton in recent `@supabase/ssr` versions, but a module-level cached instance makes it explicit and cheap. `SignOutButton` and `login` create another instance each time.
6. **No env validation:** if `NEXT_PUBLIC_SUPABASE_URL`, `..._ANON_KEY` or `SUPABASE_SERVICE_ROLE_KEY` is missing, the failure is an obscure runtime error. Throw a clear message at module load.
7. **`app/page.js` uses `getSession()` on the server.** It reads the cookie without re-validating the JWT. Use `getUser()` for any auth decision made on the server (the Supabase docs recommend this).
8. **Teacher guard is client-side only:** `/dashboard` and `/dashboard/units/*` are client components, and middleware doesn't check roles. Add the check in middleware (section 7).

---

## 4. P2 – UI, accessibility and mobile

- **iOS zoom-on-focus:** the blank-drill, builder and login inputs use 14–15 px text, and iPhones zoom in on anything under 16 px. The recall input is already 16 px, so match it.
- **Keyboard access:** flashcards (`div` with `onClick`) and sentence-build chips (`span` with `onClick`) can't be used with a keyboard. Use `<button>`. Add `aria-live` to the feedback lines and labels to the inputs.
- **Colour only:** correct/wrong feedback relies on colour, and `--bad` is identical to `--accent`, so errors look like normal brand UI. Use a separate error colour and always show a text or icon marker (you mostly do).
- **`StructureDrill`:** `useState(shuffle(...))` runs `shuffle` on every render. Pass a lazy initializer `useState(() => shuffle(...))`. Two chunks with identical text swapped are marked wrong.
- **`FlashcardDeck`:** `idx` isn't clamped if `words` changes while the deck is open.
- **Fonts:** a `<link>` to Google Fonts in `layout.js` blocks rendering. Use `next/font`, which self-hosts and avoids a third-party request.
- **`shuffle`** uses `sort(() => Math.random() - 0.5)`, which is biased. Use Fisher–Yates.
- **Mastery constants (3 and 5)** are duplicated in `drill/page.js`, `preview/page.js` and `UnitDrill.js`. Export them from one module, along with a shared `nextHistory(prev, ok, drillType)` helper so preview and real drill can't drift.

---

## 5. P2 – Schema suggestions

- `on delete set null` for `profiles.cohort_id`; `on delete set null` (or restrict deliberately) for `cohorts.teacher_id` and `units.created_by`.
- `unique (name)` on `cohorts`.
- An `updated_at` trigger on `units` and `progress`, instead of trusting the client clock.
- The column named `"order"` is a reserved word that needs quoting everywhere. Rename it to `sort_order` while the data is small.
- `progress.history` comment says "last up to 5", but blank history is trimmed to 3. Update the comment.
- Optional: an `archived` flag on `units`, and a view `cohort_progress(user_id, unit_id, drill_type, mastered, total)` for the dashboard.

---

## 6. Suggested fix order

1. SQL migration: drop the profile update policy (1.1) and replace the units read policy (1.2). About 10 minutes.
2. Patch `/auth/callback` (1.3).
3. Switch login to the 6-digit code (2.1) before onboarding the class.
4. Builder: insert vs update, validation, error handling (2.2).
5. Units list: check delete result, stronger confirm (2.3).
6. Drill: fix the stale closure, blank-feedback timing and double-submit (2.4).
7. Dashboard: real mastery %, aggregated progress query, titles (2.5).
8. Scripts and README: pagination, lowercase emails, command fix, example CSV (2.6, 2.7).
9. Content pass on unit-1 glosses and the `neither…nor` blank (2.7a).
10. Everything in sections 3–5 as time allows.

## 7. `middleware.js` review (added after upload)

The file refreshes the session and redirects signed-out visitors away from `/drill/*` and `/dashboard/*`. The findings:

1. **No role enforcement (P1).** Any signed-in student can open `/dashboard` and `/dashboard/units/*`, including the unit builder and delete buttons. Only RLS stands in the way, and 1.1 shows RLS can currently be bypassed by self-promotion. After fixing 1.1, the data stays protected, but students still see teacher UI. Look up the role in middleware (one `profiles` select with the user's client) and redirect students to `/drill`. Teachers can keep `/drill` access for previewing.
2. **Uses `getSession()` instead of `getUser()` (P1).** `getSession()` trusts the cookie without validating the JWT with Supabase. For an auth gate, use `getUser()`, which also performs the token refresh.
3. **The `/` route is outside the matcher (P1).** `config.matcher` covers only `/drill` and `/dashboard`. The session is never refreshed on `/`, and `app/page.js` reads it with `getSession()` on the server. A user returning with an expired access token can be bounced to `/login` even though their refresh token is valid. Add `'/'` to the matcher. Also consider `/login`, so signed-in users are sent on to their home page.
4. **`next` is set but never used (P2).** Middleware redirects to `/login?next=/drill/...`, but the login page ignores it and `emailRedirectTo` doesn't carry it, so students always land on the default route. Read `next` on the login page, sanitize it (starts with a single `/`), and append it to `emailRedirectTo`. This also makes the callback's `next` handling (1.3) meaningful.
5. **Redirect drops refreshed cookies (P2).** On the redirect branch a new `NextResponse.redirect` is returned, so any cookies set on `res` during refresh are lost. Copy them across, or build the redirect from `res`.
6. **Same deprecated cookie API (P2).** `get/set/remove` is the old `@supabase/ssr` interface, so it joins the upgrade note in 2.7.
7. **Stale comment resolved.** `supabaseServer.js` says middleware refreshes the session cookie. That's true, but only for the matched routes (see point 3).

Updated fix order: add the middleware role check and `getUser()` change right after step 2 (the callback patch).

## Open questions
None blocking. Everything the Project lists has now been reviewed.
