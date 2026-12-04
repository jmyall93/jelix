# Product Accounts in Company HQ

Open **Product Accounts** from the signed-in Owner HQ navigation. Select a product
to view companies from its own storage, edit seat limits, add users, and change
user roles, account state, or passwords. A company must have an initial
administrator. Company IDs are product-specific; JWorks shows its workspace
login code rather than the internal record ID. Headcounts are seat limits, not
billing. A saved product password cannot be retrieved through HQ.

## Deployment

Deploy the named `CompanyHQ` entrypoint in each product before adding that
product’s binding to the Company HQ Worker. Apply and verify any product-specific
D1 migrations first. Service bindings stay inside the Cloudflare account. An
unconfigured product is labeled “not connected”; the page never substitutes local
records or claims a write succeeded unless the product confirmed it. Prefer a test
database or an approved disposable company when validating account changes.

Security tests: `node --test tests/*.test.mjs` verifies the Company HQ auth
boundary, API contracts, status changes, password-field stripping, and handling
of missing connections. Product tests separately exercise their real local D1
schemas and the normal customer sign-in paths.
