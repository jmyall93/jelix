# REYLEX ID pilot

This is a **separate Cloudflare Worker application**, with its own D1 database.
It owns sign-in flows, opaque browser sessions and short-lived product launch
codes. It does not store customer passwords, tokens issued by the identity
provider, product customer data, or Owner HQ admin credentials.

The pilot ships **disabled**. Do not enable it until a managed OIDC provider is
selected and a staged end-to-end browser test passes. Register the exact callback
`https://reylex-id.jeffmyall6.workers.dev/identity/callback` with that provider.
Set the canonical HTTPS `OIDC_ISSUER`, client ID and secret in the new Worker;
the secret never belongs in Git or chat. The OAuth client uses a maintained
OpenID Connect library, authorization code + PKCE, state, nonce and signed ID
token validation. The broker exchanges only one-use, 60-second codes using
private service bindings and a product-specific browser verifier.

## Safe activation order

1. Keep the current product sign-ins and Owner HQ login unchanged. Confirm the
   dedicated ID database has migration `0001_identity.sql` on the new Worker.
2. Apply `migrations/0004_identity_access.sql` to **Owner HQ's** database only
   during the pilot rollout. The HQ database stores product access grants and
   explicit links, not REYLEX ID login sessions or credentials.
3. In staging, configure current HQ code with the exact `REYLEX_OIDC_ISSUER`
   and the `REYLEX_ID_HQ_PILOT` flag. Bind `HQ_ACCESS` on the identity Worker
   to service `jelix`, entrypoint `IdentityAccess`. Never bind the identity
   service directly to a production product or HQ database.
4. After provider enrollment, prove the intended person owns their identity
   and link its issuer/subject to the exact native product account in the
   owner-only **REYLEX ID Access** page. Use a single pilot organization.
   Do not match or migrate people by email address without independent proof.
5. Enable the identity pilot and bind each staging product's `REYLEX_ID` to
   service `reylex-id` with the appropriate named entrypoint: `PulseIdentity`,
   `JworksIdentity`, or `TraceIdentity`. Revalidate the actual native account,
   company and state before minting a product session. In JWorks, units with
   multiple memberships require separate tenant-session review.
6. Test the full browser flow for all three products using disposable accounts,
   plus wrong tenant, expired/suspended subscription, callback replay, and
   provider outage. Disable bindings and flags to roll back. Do not cut over
   native, platform-admin or Owner HQ logins.

Plan and seat limits remain on each product and are managed from Owner HQ
**Company Subscriptions**. The pilot access grant can expire or be suspended without
changing native users, native sessions or billing. Suspension stops new central
launches; already-issued pilot product sessions can last up to 30 minutes.

Run `npm test` from this folder for the local broker contract tests. The mock
issuer tests are not a substitute for a real staged OIDC round trip.

## Auth0 Free enrollment

REYLEX ID is the single Auth0 application. Do not create a separate Auth0
application for each product. Use a Regular Web Application, hosted Universal
Login and an Auth0-hosted email/password connection. Disable public signup for
the pilot and enroll a disposable test identity first. Use the tenant's default
hostname; no custom domain or billing is needed for the initial pilot. Register
only the exact callback for the intended rollout environment, use the issuer
string from discovery (including its trailing slash if present), and enter
`OIDC_CLIENT_SECRET` as a Cloudflare secret. Keep Company HQ as the authority
for product access, plan labels and seats.
