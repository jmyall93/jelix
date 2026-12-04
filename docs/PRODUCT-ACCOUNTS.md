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

## Company-first workspace

Open **Company Subscriptions** in Owner HQ. If a customer already has a product
account, use **Start with this company** in the existing accounts section, then
link that customer's other existing product accounts explicitly. Same-name and
same-code accounts in different products are never grouped automatically. To
onboard a new customer, add the HQ company once, then choose Add product for
each application, all from that company's page.

Pilot, Standard, Professional and Enterprise are plan labels, and seats are
enforced by each connected product. This does not start billing or change
feature flags. Local product logins are unchanged, and linking an existing
account does not create users. The advanced product directory remains
available for user administration.

For release, apply `0005_company_workspace.sql` to the existing Company HQ
database before deploying. This only adds the organization directory and
product links. It does not backfill, merge, rename, or change existing product
accounts. If a product creation does not confirm, look for its exact login code
and link it from the pending card. Clear a failed attempt only after the
pending window has elapsed and the product confirms no matching account exists.
