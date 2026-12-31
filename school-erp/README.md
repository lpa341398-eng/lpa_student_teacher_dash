# School Management ERP

React + Vite + TypeScript + Tailwind on Supabase (Auth, PostgreSQL with RLS, Storage, Edge Functions).

## What you need
A Supabase account, Node.js 20 or newer, and this folder. No SQL or code to write.

## 1. Create the Supabase project
1. Create a project at supabase.com. Pick a region near the school (e.g. Mumbai). Keep the database password.
2. From the project's **Connect** dialog or **Settings → API Keys**, copy:
   - Project URL
   - **Publishable** key (`sb_publishable_...`), or the legacy `anon` key
   - **Secret** key (`sb_secret_...`), or the legacy `service_role` key. Keep this private.

## 2. Database and Edge Functions
In a terminal, inside this folder (`YOUR_REF` is the part of the project URL before `.supabase.co`):

    npm install
    npx supabase login
    npx supabase link --project-ref YOUR_REF
    npx supabase db push
    npx supabase functions deploy

`db push` runs the three migrations. `functions deploy` publishes the four functions using `supabase/config.toml`.

No CLI? Paste `supabase/migrations/0001`, `0002`, `0003` into the SQL Editor, one at a time, in order, on an empty
project. You still need the CLI (or the dashboard function editor) for the functions.

## 3. Create the first admin (once)
macOS / Linux:

    SUPABASE_URL=https://YOUR_REF.supabase.co SUPABASE_SERVICE_ROLE_KEY=your-secret-key \
    ADMIN_EMAIL=you@school.in ADMIN_PASSWORD='a-long-password' ADMIN_NAME="Your Name" npm run create-admin

Windows PowerShell:

    $env:SUPABASE_URL="https://YOUR_REF.supabase.co"; $env:SUPABASE_SERVICE_ROLE_KEY="your-secret-key"
    $env:ADMIN_EMAIL="you@school.in"; $env:ADMIN_PASSWORD="a-long-password"; $env:ADMIN_NAME="Your Name"
    npm run create-admin

The secret key is only used in your terminal. Do not put it in `.env` or your web host.

## 4. Authentication settings (Supabase dashboard → Authentication)
- Turn **off** "Allow new users to sign up". Accounts are created by the admin.
- URL Configuration: set **Site URL** to your app's address and add `https://your-app/reset-password`
  (and `http://localhost:5173/reset-password`) to **Redirect URLs**.
- For "Forgot password" emails in real use, configure your own SMTP; the built-in mailer is heavily rate limited.

## 5. Run locally
    cp .env.example .env     # fill in the URL and publishable key
    npm run dev

## 6. Deploy
- **Vercel** or **Netlify**: import the folder, build command `npm run build`, output `dist`, and set
  `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Page-refresh rewrites are already included.
- After deploying, restrict the functions to your site: `npx supabase secrets set ALLOWED_ORIGIN=https://your-app`
- Serve over HTTPS only.

## 7. First-time school setup (in the app, as admin)
1. **Settings**: school name, address, phone, logo, discount limit, teacher permissions.
2. **Academic Sessions**: create e.g. 2026-2027 and click **Make current**.
3. **Classes & Sections**: add classes, sections, subjects.
4. **Fee Management → Fee Structures**: create each class's structure and add its charges.
5. **Teachers** and **Accountants**: create accounts, set salaries, assign classes.
6. **Students**: admit students. Dues are generated automatically.

More: [architecture and rules](docs/ARCHITECTURE.md) · [testing checklist](docs/TESTING.md)
