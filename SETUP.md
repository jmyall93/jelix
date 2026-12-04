# REYLEX website and Owner HQ setup

The Worker serves the public site from `public/`. Product listings are maintained
in `public/product-directory.js`. After changing a product destination, run
`node scripts/sync-product-links.mjs` and commit the generated public pages.
Owner HQ reads the same directory; existing optional overrides remain local to
the browser and are not published to the marketing site.

## Before deploying to the live Worker

- Keep the existing D1 binding. Confirm both existing migrations
  (`0001_init.sql` and `0002_login_attempts.sql`) have been applied. This update
  adds no migration and does not change existing records.
- Confirm the intended owner sign-in is configured with `OWNER_EMAIL`,
  `OWNER_PASSWORD_SALT`, `OWNER_PASSWORD_HASH` and `SESSION_SECRET` in
  Cloudflare. Use private, secure setup, and never put credentials in the repo.
- Production no longer permits development-mode sign-in. A development
  bypass is only possible on the local loopback server when explicitly enabled.
- After deployment, confirm public pages load without sign-in; unauthenticated
  HQ requests should go to the sign-in page and private APIs should reject
  anonymous requests. Verify owner access in an authorized session before
  entering any real company data.
- Add the custom domain only once DNS is available and the binding is verified.
  Do not assume the public site’s availability implies the HQ is production-ready.

## Test

From the repository root, run `node --test tests/reylex.test.mjs`.
