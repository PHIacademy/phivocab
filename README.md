# Vocab Drill Platform

Student drill app + teacher dashboard, built on Next.js (Vercel) + Supabase
(Postgres, auth, storage).

## 1. Create the Supabase project

1. supabase.com → New project (pick a region near your students, e.g. Singapore)
2. SQL Editor → paste the contents of `supabase/schema.sql` → Run
   (**existing project?** run `supabase/migration-001-security-and-integrity.sql`
   instead — see "Upgrading an existing project" below)
3. Settings → API → copy the **Project URL**, **anon public key**, and
   **service_role key** (keep the last one secret)
4. Authentication → Providers → make sure **Email** is enabled
5. **Email template for the sign-in code** (important — see section 1c)
6. Authentication → URL Configuration → add your eventual Vercel URL
   (e.g. `https://your-app.vercel.app/**`) to Redirect URLs once you have it

## 1b. Set up custom SMTP with Gmail (do this before provisioning 30 students)

Supabase's built-in email sender is fine for a quick test, but its free-tier
quota is very low (a handful of emails per hour) — provisioning a class of
30 and having everyone request a sign-in email will trip a
**"email rate limit exceeded"** error. Fixing this means telling Supabase to
send auth emails through your own SMTP provider instead of its shared one.
Gmail works well here and needs no domain of your own — just an existing
Gmail account. Its sending limit is ~500 emails per rolling 24 hours, far
more than 30 students will ever need in a day.

1. **Turn on 2-Step Verification** on the Gmail account you want to send
   from (Google Account → **Security** → **2-Step Verification**) — this is
   required before Google will let you create an App Password.
2. **Create an App Password**: Google Account → **Security** →
   **2-Step Verification** → scroll down to **App passwords** → create one
   (name it something like "Supabase SMTP") → copy the 16-character password
   it shows you (shown once, no spaces needed when you paste it).
3. **Plug it into Supabase**: Supabase dashboard → your project →
   **Project Settings → Authentication** (older dashboards: **Authentication
   → Settings**) → scroll to **SMTP Settings** → toggle **Enable Custom SMTP**
   → fill in:
   - **Sender email**: your Gmail address (e.g. `yourname@gmail.com`)
   - **Sender name**: e.g. `Vocab Drill`
   - **Host**: `smtp.gmail.com`
   - **Port**: `587`
   - **Username**: your full Gmail address
   - **Password**: the 16-character App Password from step 2 (not your
     regular Gmail password)
   → **Save**.
4. **Test it**: request a sign-in code from `/login` with a real email
   — it should arrive from your Gmail address, and the rate-limit error
   should be gone (custom SMTP uses Gmail's much higher limits, not
   Supabase's).

Once this is set up, re-running `scripts/provision.js` for the full roster
and everyone signing in for the first time won't hit the shared rate limit.

Tip: mail from a personal Gmail address can land in students' spam folders.
Tell students to check spam on their first sign-in, or later switch to a
dedicated sender (Resend, SES, …) with SPF/DKIM set up.

## 1c. Sign-in email: code (+ link fallback)

Students sign in by typing the **sign-in code** from the email. Unlike a
"magic link", a code works in any browser or device — a link only works in
the same browser that requested it, which fails for students who open the
email inside Gmail's, WeChat's or another in-app browser.

**Do this before deploying.** Supabase's default Magic Link template contains
only a link (`<h2>Your sign-in link</h2> … {{ .ConfirmationURL }}`). If you
leave it, students receive no code and can't use the new login page.

1. Supabase → **Authentication → Email Templates → Magic Link**
2. Set the **Subject** to `Your Vocab Drill sign-in code`
3. Replace the **message body** with:

   ```html
   <h2>Your Vocab Drill sign-in code</h2>

   <p>Type this code on the sign-in page. You can use any browser or device:</p>
   <p style="font-size:28px; letter-spacing:6px; font-weight:bold; margin:16px 0;">{{ .Token }}</p>
   <p>The code expires shortly and can only be used once.</p>

   <hr>
   <p style="font-size:13px; color:#666;">
     On the same browser you requested it from? You can also
     <a href="{{ .ConfirmationURL }}">sign in with this link</a>.
   </p>
   <p style="font-size:13px; color:#666;">If you didn't ask for this email, you can ignore it.</p>
   ```

4. **Save**, then test: request a code at `/login` with your own provisioned
   email, check the digits arrive (and check the spam folder), and sign in.

Notes:

- `{{ .Token }}` is the sign-in code checked by the login page — keep it
  exactly as written. `{{ .ConfirmationURL }}` is the fallback link; it goes
  through `/auth/callback` and only works in the browser that requested it.
- The code is shown first because some school/corporate mail filters open
  links automatically and use them up before the student clicks; a code is
  not affected.
- Teachers use this same template (they are existing users). You don't need to
  edit "Confirm signup": provisioned accounts are created already confirmed.
- The code length is a Supabase setting (**Authentication → Providers → Email →
  Email OTP Length**; the default is 6, this project's emails show 8 digits).
  The login page accepts 6–10 digits, so any of these works without a code
  change; the page and email never state a number. The same place lets you
  shorten the expiry (default 1 hour).

## 2. Local setup

```bash
cp .env.example .env.local
# fill in the three Supabase values
npm install
npm run dev
```

Visit `http://localhost:3000` — you'll be redirected to `/login`.

## 3. Provision your first teacher + roster

Copy `scripts/roster.example.csv` to `scripts/roster.csv` (real rosters are
git-ignored, the example is not) and fill in real names/emails, then:

```bash
export SUPABASE_URL=https://xxxxxx.supabase.co
export SUPABASE_SERVICE_ROLE_KEY=eyJh.........
node scripts/provision.js scripts/roster.csv
```

(Each `export` on its own line — a trailing `\` after `export` joins the
lines into one broken command.) Or in one line:
`SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/provision.js scripts/roster.csv`.

This creates Supabase Auth accounts, cohort rows, and profile rows for
everyone in the CSV. The whole file is validated first, so a typo on row 25
stops the run before anything is created. No passwords are set — everyone
signs in with an emailed code. Emails are lower-cased automatically.

To add more students later (new cohort, or more names in an existing one),
just run the script again with an updated CSV — existing people are
reused, not duplicated.

## 4. Add your first unit

Sign in as the teacher → you'll land on `/dashboard` → "Manage units" →
"New unit" → fill in the vocab/blanks/sentence-build fields → Create.

Rules the builder enforces: unique unit id; every word has a Chinese meaning
and no word repeats; every fill-in-the-blank sentence contains **exactly one**
`______`. Words can list extra accepted English answers (comma-separated) for
the Chinese → English drill.

Or import from JSON: `npm run import-unit -- scripts/units/unit-1.json`
(same checks; set `createdBy` to a teacher's email so the unit can be edited
in the dashboard).

> Student progress is stored against the exact text of each word / sentence.
> Editing that text resets progress on that item.

## 5. Deploy to Vercel

```bash
git init && git add -A && git commit -m "phivocab platform"
gh repo create phivocab --private --source=. --push
```

Then at vercel.com → **Add New Project** → import that repo → it
auto-detects Next.js. Before the first deploy, add these three
**Environment Variables** (Project Settings → Environment Variables):

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | from Supabase Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | from Supabase Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | from Supabase Settings → API (secret) |

Deploy. Then go back to Supabase → Authentication → URL Configuration and
add `https://your-app.vercel.app/auth/callback` to the redirect allow-list
(needed for the fallback sign-in link in the email).

## Upgrading an existing project (security fixes)

Run `supabase/migration-001-security-and-integrity.sql` once in the SQL
Editor. It:

- removes the profile-update policy that let a student make themselves a teacher
- makes `units.cohort_id` actually restrict who can see a unit
- limits unit creation to the teacher's own cohorts / ownership
- makes cohort names unique, and lets cohorts/teachers be deleted safely
- adds the `cohort_mastery()` function the dashboard uses

It replaces `supabase/fix-rls-recursion.sql` (that fix is already in
`schema.sql`; the old file can be deleted). The full upgrade order is:

1. Run the migration above.
2. Update the **Magic Link email template** (section 1c) — before deploying.
3. Run `npm install` again (adds the `server-only` package) and redeploy.
4. Test with one teacher and one student account: sign in with a code, confirm
   the student is bounced from `/dashboard` to `/drill`, and check that
   `update profiles set role='teacher'` from a student session now fails.

## How it's organized

- `middleware.js` — refreshes the session, sends signed-out visitors to `/login`, keeps students out of `/dashboard`
- `app/login` — email → sign-in code
- `app/auth/callback` — fallback for the emailed link; routes teachers → `/dashboard`, students → `/drill`
- `app/drill` — student-facing flashcards / recall / fill-in-blank / sentence-build, reading units from Supabase and writing mastery progress to the `progress` table (**5 correct in a row** for Chinese → English, **3 in a row** for fill-in-the-blank)
- `app/dashboard` — teacher roster view with per-student mastery (mastered ÷ all items in the cohort's units), split by cohort
- `app/dashboard/units` — list/create/edit/delete units
- `lib/mastery.js` — the mastery thresholds and shared drill helpers (change them in ONE place)
- `lib/supabaseBrowser.js`, `lib/supabaseServer.js`, `lib/supabaseAdmin.js` — Supabase clients (the admin one is `server-only`)
- `scripts/provision.js` — bulk account creation from a CSV roster
- `scripts/import-unit.js` — import a unit from JSON
- `supabase/schema.sql` — full schema + row-level security policies

## Adding a cohort later

Cohorts are created automatically by the provisioning script from the CSV's
`cohort` column — just include a new cohort name in a CSV and run the
script again.

## What's not built yet (possible fast-follows)

- Photo-upload auto-fill for new units — would reuse the same unit builder
  form as the review/edit step, with an AI call to draft the fields from an
  uploaded exercise photo
- Stable per-item ids so editing a word/sentence doesn't reset progress
- CSV export of a cohort's progress for offline review
- Upgrade to current Next.js / `@supabase/ssr` majors
