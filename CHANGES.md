# PhiVocab fixes — what changed and what you must do

Files in this bundle mirror the repo layout: copy them over your repo.
Unchanged files (`.env.example`, `scripts/units/unit-1.json`, `package-lock.json`)
are not included; `supabase/fix-rls-recursion.sql` can be deleted.

## Do this, in this order

1. **Supabase → SQL Editor:** run `supabase/migration-001-security-and-integrity.sql` once.
   (Check first for duplicate cohort names — the comment at the top has the query.)
2. **Supabase → Authentication → Email Templates → Magic Link:** add `{{ .Token }}` to the body
   (example in README §1c). **Do this before deploying**, otherwise students get an email with
   only the old link and no code to type.
3. `npm install` (adds `server-only`, refreshes `package-lock.json`), then commit and deploy.
4. Optional content pass: `node scripts/patch-unit-1-content.js`, review the diff, then
   `npm run import-unit -- scripts/units/unit-1.json`.

## Review items → status

| Review item | Status |
|---|---|
| 1.1 Students could make themselves teachers | Fixed (policy dropped) — schema + migration |
| 1.2 Cohort-restricted units visible to all | Fixed — schema + migration |
| 1.3 Open redirect / ignored failed exchange in callback | Fixed — `safeNext`, error redirect to `/login?error=…` |
| 1.4 Teacher insert/update/delete rules | Fixed (own cohorts only; unowned units editable by any teacher) |
| 1.4 / 16 Students can write their own progress rows | **Not changed** — only matters if you grade on mastery |
| 2.1 Magic-link PKCE failures | Fixed — 6-digit code login (link kept as fallback) |
| 2.2 Builder overwrites / hangs / no validation | Fixed — insert vs update, load error, validation, unsaved-changes warning |
| 2.3 Delete reported success when blocked | Fixed — checks affected rows; confirm text warns about progress |
| 2.4 Stale closure (mastered word reappears) | Fixed |
| 2.4 Blank feedback vanished after 0.8 s; double submit | Fixed — results stay until "Next"; button locked while saving |
| 2.4 Save errors ignored | Fixed — banner, local state not advanced |
| 2.4 Always-on 500 ms timer; ISO date compare | Fixed |
| 2.5 Misleading % / 1,000-row cap / ids instead of titles | Fixed — `cohort_mastery()` RPC, % of all items, titles + answers |
| 2.6 Scripts: pagination, case, unchecked errors | Fixed — plus whole-file validation before anything is created |
| 2.7 README command, example CSV, outdated text | Fixed |
| 2.7a unit-1 content | Via `scripts/patch-unit-1-content.js` (not applied — I don't have the file on disk) |
| 2.8 Progress keyed to text | **Not changed** — builder now warns; stable ids would be a data migration |
| 3 lib/: server-only, split admin, singleton, env checks | Fixed (`getUser()` in `app/page.js` too) |
| 4 UI: 16 px inputs, keyboard access, `--bad` colour, lazy shuffle, Fisher–Yates, shared constants | Fixed (`lib/mastery.js`) |
| 4 `next/font` | **Not changed** — kept the Google Fonts link (+ preconnect); I couldn't verify `next/font` offline |
| 5 Schema: FK `on delete`, unique cohort name | Fixed |
| 5 Rename `"order"`, `updated_at` triggers, `archived` flag | **Not changed** (breaking / optional) |
| 7 Middleware: role check, `getUser()`, `/` matcher, `next`, cookies on redirect | Fixed |
| Next 14 / `@supabase/ssr` 0.5 upgrade | **Not changed** (cookie handling moved to `getAll/setAll`, supported by 0.5.2) |

## Behaviour changes you may notice

- Chinese → English: a blank answer is no longer recorded as a wrong attempt; part of speech is shown as a cue; words can have extra accepted answers (`alt`).
- Fill-in-blank: after "Check all" the answers stay on screen; press **Next** to continue. Skipped (empty) sentences aren't recorded and return next round.
- Builder: a blank sentence must contain exactly one `______`; word/sentence duplicates are rejected. Existing units with a two-gap sentence (the `neither…nor` one) must be fixed before they can be re-saved — the content script does this.
- Students visiting `/dashboard` are redirected to `/drill`.
- Dashboard shows an error with a hint if the migration hasn't been run (missing `cohort_mastery`).

## What was verified, and what wasn't

Verified: `next build` succeeds with dummy env vars; both SQL files parse as valid PostgreSQL;
`lib/mastery.js` helpers (streaks, Fisher–Yates uniformity, open-redirect rejection) pass tests;
the content patch is idempotent (tested on a synthetic file); `provision.js` / `import-unit.js`
reject bad input before touching the database.

**Not verified:** nothing was run against a real Supabase project, so the RLS policies, the
OTP email flow, middleware redirects and the click-through of the drills are untested. Before
the class uses it, test with one teacher and one student account: sign in with a code, open
`/dashboard` as the student (should bounce to `/drill`), create/edit/delete a unit, and check
the dashboard percentages. Also try the student console check: `update profiles set role='teacher'`
should now fail.
