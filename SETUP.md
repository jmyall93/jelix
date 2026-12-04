# REYLEX website and Owner HQ setup

The Worker serves the public site from `public/`. Product listings are maintained
in `public/product-directory.js`. After changing a product destination, run
`node scripts/sync-product-links.mjs` and commit the generated public pages.
Owner HQ reads the same directory; existing optional overrides remain local to
the browser and are not published to the marketing site.

## Before deploying to the live Worker

- Keep the existing D1 binding and apply migrations through `0003_owner_account.sql`.
- Existing installations may retain their complete set of legacy owner environment
  credentials. Otherwise provision a one-time invitation for the verified owner in
  the owner account table. Keep the invitation short-lived; only its verifier
  belongs in the database. Do not place it in Git or public support channels.
- The owner sets and saves their own password on the private setup page. Only the
  salted password verifier is stored; the initial invitation is cleared after use.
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
