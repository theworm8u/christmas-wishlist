# Christmas Wishlist
Single-owner, public Christmas gift list. React 19, TypeScript, Vite, Tailwind and Supabase. No sample records or fake backend. Visitors do not need accounts.

## Architecture
GitHub Pages serves static files; Supabase Auth authenticates the owner. PostgreSQL RLS and column privileges protect mutations. Atomic security-definer RPCs claim/release gifts; a conditional UPDATE serializes competing claims. The database stores only a SHA-256 digest of a random 256-bit claim capability in a non-exposed schema. The browser stores the capability, not the wishlist; clearing browser data loses undo access. The owner can reset a claim. Anyone with the public URL can claim and see published items; it is not a private list.
Realtime subscriptions refresh records when changes arrive, with a 30-second polling fallback.

The metadata function authenticates the user explicitly and checks the database owner allowlist, limits requests to 10/minute, permits HTTPS only to exact, trusted retailer hostnames (including every redirect), caps responses at 2 MB and times out after 10 seconds. It parses JSON-LD Product, Open Graph and standard metadata without executing scripts. Arbitrary domains, URL shorteners, blocked pages and client-rendered pages require manual entry. The allowlist deliberately excludes user-controlled domains to reduce DNS rebinding/SSRF exposure; only add trusted fixed retailer domains, never wildcard or arbitrary hosts. This is not a general-purpose web scraper. Metadata and prices are snapshots, not guaranteed live retailer prices. Product images hotlink to retailers and may fail or change; placeholder appears automatically.

## 1. Supabase
1. Create a dedicated project at https://supabase.com/dashboard. Save its database password in your password manager.
2. Open SQL Editor, make a new query, paste and run the entire file `supabase/migrations/202612050001_init.sql` once. Alternatively, use Supabase CLI: `supabase login`, `supabase link --project-ref YOUR_REF`, `supabase db push`. Do not run both methods for the same fresh database.
3. Under Authentication > Users, create an email/password user for yourself (mark email confirmed). Copy its UUID. In SQL Editor execute:
   ```sql
   insert into private.owners(id) values ('YOUR_AUTH_USER_UUID');
   ```
4. Under Authentication settings disable public signups (this is a single-owner app). Keep email/password enabled. Set Site URL to your eventual GitHub Pages URL. No OAuth or magic links are needed.
5. In project settings/API Keys copy Project URL and publishable key (legacy anon key also works). Never use service-role or secret key in the client.
6. Deploy the Edge Function from this folder with Supabase CLI:
   ```bash
   supabase login
   supabase link --project-ref YOUR_REF
   supabase functions deploy product-metadata --no-verify-jwt
   ```
   Gateway JWT verification is disabled intentionally for compatibility with current key types; the function itself verifies the bearer token with Auth getUser and then checks owner authorization. Supabase provides SUPABASE_URL and SUPABASE_ANON_KEY in the runtime.
   Optional: override the exact trusted retailer host list with
   `supabase secrets set METADATA_ALLOWED_HOSTS=www.target.com,www.lego.com`.
   This replaces the defaults, not augments them.

## 2. Local development
Node 22+ and npm. Copy .env.example to .env.local and fill the two public values.
```bash
npm ci
npm run dev
npm test
npm run build
npm run preview
```
Open the printed URL; append #admin to sign in. Add a gift by plain text or URL, review the preview and save. The public page shares the same live database.

## 3. GitHub Pages
1. Create an empty public repository (e.g. christmas-wishlist) on GitHub. GitHub Free supports Pages for public repositories; repository source will be public. Do not put private data or credentials in the source.
2. From the project folder:
   ```bash
   git init -b main
   git add .
   git commit -m "Initial Christmas wishlist"
   git remote add origin https://github.com/YOUR_USERNAME/christmas-wishlist.git
   git push -u origin main
   ```
   If already initialized, omit git init. If using the supplied archive, the source has no .git directory.
3. Settings > Secrets and variables > Actions > Variables: create VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY with the two public values. These are not secrets: browser code necessarily exposes them and RLS is the security boundary. No service-role credentials are needed in GitHub.
4. Settings > Pages > Build and deployment > Source: GitHub Actions.
5. Actions > Deploy wishlist > Run workflow if initial push happened before configuring variables. Inspect the workflow result and Pages deployment URL.
6. Admin: https://YOUR_USERNAME.github.io/christmas-wishlist/#admin
7. Public: https://YOUR_USERNAME.github.io/christmas-wishlist/ (share button copies this URL).
For updates, push to main. Database changes require separate migrations/deployments. Existing records persist because GitHub stores only frontend code.

## 4. Verification
Run npm test for static checks. To exercise real integration operations on a dedicated test project, set TEST_SUPABASE_URL, TEST_SUPABASE_KEY, TEST_OWNER_EMAIL and TEST_OWNER_PASSWORD in your shell, then run npm test. The live test creates a uniquely identified test gift, races two clients, verifies unauthorized inserts/reset, tests wrong and correct claim keys, owner reset, edit and cleanup, and rejects an internal URL and anonymous metadata request. Never run against a project whose data you cannot modify. No credentials are committed.
Manual acceptance checklist:
- Open public page in two browsers; add plain text in admin; both update.
- Paste an allowed product URL; verify fields against retailer; edit preview and save.
- Paste a blocked/unsupported URL; enter manually.
- Edit notes, move items, delete an item; refresh both browsers.
- Claim in one browser; other browser shows claimed; undo only in originating browser.
- Reload, open another device, redeploy; gifts and claims persist.
- Test 320px mobile, tablet, desktop, keyboard navigation and confirmation dialog.
- Verify admin sign-in from deployed /repository/#admin URL.
- Check Supabase logs and quotas.

## Limitations and operations
The browser-held undo capability cannot be recovered across devices, but claim status persists globally. A malicious person who knows the public link can claim all gifts; owner can reset them. For an untrusted audience add a challenge/rate limiter or invitation access; this application is designed for family sharing. External images are loaded by visitors' browsers. No real-time retailer stock information is inferred.
Free-tier limits may change, and inactive Supabase free projects may pause. See https://supabase.com/pricing and https://docs.github.com/en/pages/getting-started-with-github-pages/about-github-pages. Follow Supabase's backup guidance and export your data before schema changes.
References: https://vite.dev/guide/static-deploy.html ; https://supabase.com/docs/guides/functions/auth ; https://supabase.com/docs/guides/realtime/postgres-changes ; https://supabase.com/docs/guides/database/postgres/row-level-security
