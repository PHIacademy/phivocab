# PhiVocab

Student drill app + teacher dashboard, built on Next.js + Supabase (Postgres, auth).

## 1. Create the Supabase project

1. supabase.com → New project (pick a region near your students, e.g. Singapore)
2. SQL Editor → paste the contents of `supabase/schema.sql` → Run
   *(If upgrading an older v0.1 database, run `supabase/v0.2-migration.sql` instead. `fix-rls-recursion.sql` is already included in `schema.sql`.)*
3. Settings → API → copy the **Project URL**, **anon public key**, and
   **service_role key** (keep the last one secret)
4. Authentication → Providers → make sure **Email** is enabled, and under
   **Email Templates** (Magic Link / Sign In with OTP) include `{{ .Token }}`
   so students receive a 6-digit sign-in code that works across any browser
5. Authentication → URL Configuration → add your app URL
   (e.g. `https://your-app.vercel.app/**`) to Redirect URLs

## 1b. Set up custom SMTP with Gmail (do this before provisioning 30 students)

Supabase's built-in email sender has a low free-tier quota — provisioning a
class of 30 and having everyone request a sign-in code will hit an
**"email rate limit exceeded"** error. Configure Gmail SMTP under **Project
Settings → Authentication → SMTP Settings** (`smtp.gmail.com`, port `587`,
with a Google App Password).

## 2. Local setup

```bash
cp .env.example .env.local
# fill in the three Supabase values (or leave blank to run with built-in demo data)
npm install
npm run dev
```

Visit `http://localhost:3000` — you'll be redirected to `/login`.

## 3. Provision your first teacher + roster

Edit `scripts/roster.example.csv` (or copy it to `scripts/roster.csv`, which
is git-ignored) with real names/emails, then:

```bash
export SUPABASE_URL=https://xxxxxx.supabase.co
export SUPABASE_SERVICE_ROLE_KEY=eyJh.........
node scripts/provision.js scripts/roster.csv
```

Or run via npm:

```bash
SUPABASE_URL=https://xxxxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=eyJh... npm run provision -- scripts/roster.csv
```

## 4. Import or add units

Import a JSON unit from the CLI:

```bash
SUPABASE_URL=https://xxxxxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=eyJh... npm run import-unit -- scripts/units/unit-1.json
```

Or sign in as the teacher → `/dashboard` → **Manage units** → **New unit**.

## How it's organized

- `app/login` — two-step email + OTP code sign-in
- `app/auth/callback` — handles legacy magic-link redirects safely
- `app/drill` — student home + tabbed Cards / Recall (5-in-a-row) / Blank (3-in-a-row) / Structure drills
- `app/dashboard` — teacher roster view with per-student mastery breakdown, split by cohort
- `app/dashboard/units` — list/create/edit/delete/preview units
- `scripts/provision.js` — bulk account creation from a CSV roster
- `scripts/import-unit.js` — CLI unit importer from JSON
- `supabase/schema.sql` — full schema + row-level security policies
