# Shire — Autumn Dreams

A cinematic screenplay reading and writing website. **Scene 1 — The Park Bench** is already included in full (1,875 words). The reader, writing desk, original hero artwork, fonts, formatting, admin controls, and export features are bundled. This is the standalone Vercel edition of the project.

## Upgrade an existing deployment to Shire
Use your **existing** Supabase project, Vercel deployment, and environment variables. No database reset or new project is needed.
1. Open your existing Supabase project → SQL Editor → New query.
2. Paste all of `supabase/shire-migration.sql` and Run. This adds comments and scene cover tables without modifying the existing manuscript or admin credentials. Safe to run again.
3. Deploy the updated code (or wait for your Git-connected Vercel project's automatic deployment). The overview works before migration, but comments and saved cover uploads need the new tables.
4. Readers see the public scene summary and choose **Read scene**. Guests can submit comments; admins can approve, hide or delete them from **Admin → Manage comments**. Pending comments are not public.
5. In **Admin → Writing desk**, edit the public scene summary independently of private notes, and use **Change photo / Reset cover** to customize each scene. The original cover remains the default; photos are resized by the browser.

## 1. Create the database (Supabase)

1. Open https://supabase.com/dashboard and create a project.
2. Open **SQL Editor** → **New query**.
3. Copy everything from `supabase/schema.sql`, paste it into the SQL editor, and click **Run**. Then run `supabase/shire-migration.sql` as a second query. The schemas create the manuscript, credential, session, rate-limit, comment and cover tables. It restricts direct access to the backend's service role.
4. In the Supabase project's **Settings → API Keys**, copy the project URL and either the **Secret key** (`sb_secret_...`) or legacy **service_role** key. Do not use the anonymous/publishable key, and do not upload the secret to GitHub.

## 2. Deploy to Vercel

1. Extract this ZIP. Upload the contents of the `autumn-dreams-vercel` folder to a new GitHub repository (keep `package.json`, `vercel.json`, `api`, and `public` at the repository root).
2. Visit https://vercel.com/new and import your repository.
3. Choose the **Other** framework preset if Vercel asks. The included `vercel.json` supplies the build command and `public` output directory. Node.js 22 is specified in `package.json`.
4. Add the following **Environment Variables** in Vercel's project settings before deploying. Use your own real values.

| Name | Value |
|---|---|
| `SUPABASE_URL` | Project URL, such as `https://YOUR_PROJECT_REF.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase server-only secret / service_role API key |
| `ADMIN_PASSWORD` | Your new private admin password, minimum 12 characters |

5. Click **Deploy**. If any environment variable is added or changed afterward, redeploy for the change to apply.
6. Visit the deployed site. Scene 1 is visible immediately. Open **Admin** in the top bar (or `https://YOUR-SITE.vercel.app/admin`) and enter your chosen admin password.

**Important:** The Vercel edition is intended to have a public reader page. Only password-authenticated admins can add, edit, delete, import, or manage notes. If you enable Vercel Deployment Protection, it may require visitors to sign in to Vercel before reading.

The admin password and database secret are not stored in this ZIP. At the first successful admin login, the environment password is hashed with a unique salt in Supabase. Later, change it using **Admin → Change password**. Once a password is initialized, changing `ADMIN_PASSWORD` alone will not overwrite the database password. Admin session tokens expire after 12 hours and are revoked on logout or password change.

## 3. Add your next scenes

1. Log in as admin.
2. Click **New scene** in the sidebar.
3. Enter scene title, scene heading and manuscript text. Blank lines separate blocks:
   - Action: plain text
   - Dialogue: `LEO:` followed by the dialogue on the next line
   - Verse: start each line with `> `
   - Inner thought: wrap in square brackets
4. Click **Done writing**. Changes are saved to your Supabase database and become visible to readers when they load or refresh.
5. Use **Admin → Log out** to return to read-only mode.

Scene 1 is seeded in source as a fallback and is not duplicated on each deployment. Once the manuscript is saved, the database is authoritative. Existing scenes and changes persist through redeployments. Private notes remain admin-only. Public summaries are visible to readers.

## Run locally

Install Node.js 22 or later, then open a terminal in the extracted project folder.

```bash
npm run dev
```

Open http://localhost:3000. With no database environment variables the original scene is readable, but all admin writes are disabled. For full functionality copy `.env.example` to `.env.local` and fill in your Supabase and admin values (run both SQL files first). The local server uses the same database as the supplied Supabase project.

```bash
npm run build
npm test
```

No third-party npm packages are required. The Supabase adapter uses HTTPS and the API runs as a Vercel Node.js function. The tests use a mock database and exercise server-side authorization, login, rate limiting, scene persistence, and password rotation. Actual production database connectivity requires your project credentials.

## Project layout

```text
autumn-dreams-vercel/
  public/                 Website, artwork, fonts, and Scene 1
  api/studio.js            Vercel serverless API entry point
  lib/studio.js            Admin authentication and manuscript API
  lib/supabase-store.js    Server-only Supabase Data API adapter
  lib/initial-scenes.js    Full original Scene 1 seed
  supabase/schema.sql     Database schema and secured RPCs
  supabase/shire-migration.sql   Add comments and cover storage
  scripts/                Build checks, local preview, automated tests
  .env.example            Environment variable names (no secrets)
  .gitignore
  vercel.json
  package.json
```

## Troubleshooting

- **Admin not configured / database unavailable:** verify the three Vercel environment variables and run the SQL schema in the same Supabase project; redeploy.
- **Wrong password:** the password stored in Supabase takes priority after your first successful login. If you changed it in the admin panel, use the new password.
- **Forgot admin password:** when you own the database, you can reset admin credentials without deleting scenes. Run `delete from public.studio_admin_sessions; delete from public.studio_admin_credentials; delete from public.studio_login_limits;` in Supabase SQL Editor, set a fresh `ADMIN_PASSWORD` in Vercel, redeploy, then log in. Keep this operation private; it revokes every admin session.
- **Reader doesn't see updates:** refresh; new scenes are fetched from the database on load.
- **Migration from ChatGPT Sites:** this is a fresh independent Vercel deployment. The original Scene 1 is bundled; any later scenes added to the hosted ChatGPT site need to be copied/imported separately. The two databases are not synchronized.

## Official documentation

- https://vercel.com/docs/functions/runtimes/node-js
- https://vercel.com/docs/builds/configure-a-build
- https://supabase.com/docs/guides/getting-started/api-keys
- https://supabase.com/docs/guides/database/connecting-to-postgres/serverless-drivers

Fonts (Cormorant Garamond, Lora, DM Sans) are included with their SIL Open Font licenses in `licenses/`.
